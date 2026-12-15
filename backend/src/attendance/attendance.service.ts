import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttendanceStatus, NotificationType, RequestStatus, RoleCode } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  formatIstDateString,
  getIstDateOnly,
  getMinutesLateIst,
  haversineDistanceMeters,
  parseDateOnly,
} from '../common/utils/timezone.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  CheckInOutDto,
  CreateAttendanceCorrectionDto,
  CreateLeaveRequestDto,
  ReviewRequestDto,
} from './attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getWorkspace(actor: AuthUser) {
    const [today, records, leaves, corrections, departments] = await Promise.all([
      this.getToday(actor.id),
      this.listAttendance(actor, {}),
      this.listLeaveRequests(actor),
      this.listCorrectionRequests(actor),
      this.prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: 'asc' } }),
    ]);
    return { today, records, leaves, corrections, departments };
  }

  async getToday(userId: string) {
    const today = getIstDateOnly();
    const record = await this.prisma.attendance.findUnique({
      where: { userId_attendanceDate: { userId, attendanceDate: today } },
    });
    const settings = await this.prisma.companySetting.findFirst();
    return {
      date: formatIstDateString(),
      record,
      officeGeofence: settings
        ? {
            officeName: settings.officeName,
            latitude: settings.officeLatitude,
            longitude: settings.officeLongitude,
            radiusMeters: settings.officeGeofenceRadius,
            enforceGeofence: settings.enforceGeofence,
          }
        : null,
    };
  }

  async checkIn(user: AuthUser, dto: CheckInOutDto) {
    const today = getIstDateOnly();
    const existing = await this.prisma.attendance.findUnique({
      where: { userId_attendanceDate: { userId: user.id, attendanceDate: today } },
    });
    if (existing?.checkInAt) {
      throw new BadRequestException('Already checked in today');
    }

    const settings = await this.prisma.companySetting.findFirst();
    let withinFence: boolean | null = null;

    if (dto.latitude !== undefined && dto.longitude !== undefined && settings) {
      const dist = haversineDistanceMeters(
        dto.latitude,
        dto.longitude,
        settings.officeLatitude,
        settings.officeLongitude,
      );
      withinFence = dist <= settings.officeGeofenceRadius;
      if (settings.enforceGeofence && !withinFence) {
        throw new BadRequestException(
          `Outside office geofence (${Math.round(dist)}m away; limit ${settings.officeGeofenceRadius}m).`,
        );
      }
    } else if (settings?.enforceGeofence) {
      throw new BadRequestException('GPS verification is required to check in at this workspace');
    }

    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: user.id },
      include: { workSchedule: true },
    });
    const schedule = profile?.workSchedule ?? (await this.prisma.workSchedule.findFirst({ where: { isDefault: true } }));

    const now = new Date();
    const lateMinutes = schedule
      ? getMinutesLateIst(now, schedule.startTime, schedule.graceMinutes)
      : 0;
    const status = lateMinutes > 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;

    const record = await this.prisma.attendance.upsert({
      where: { userId_attendanceDate: { userId: user.id, attendanceDate: today } },
      update: {
        checkInAt: now,
        status,
        lateMinutes,
        checkInLat: dto.latitude ?? null,
        checkInLng: dto.longitude ?? null,
        checkInWithinFence: withinFence,
        notes: dto.notes,
      },
      create: {
        userId: user.id,
        attendanceDate: today,
        checkInAt: now,
        status,
        lateMinutes,
        checkInLat: dto.latitude ?? null,
        checkInLng: dto.longitude ?? null,
        checkInWithinFence: withinFence,
        notes: dto.notes,
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.roleCode,
      action: 'ATTENDANCE_CHECK_IN',
      entityType: 'Attendance',
      entityId: record.id,
      metadata: { status, lateMinutes, withinFence },
    });

    this.realtime.emitCompanyEvent('attendance.updated', { userId: user.id, action: 'check_in', record });
    return record;
  }

  async startBreak(user: AuthUser) {
    const today = getIstDateOnly();
    const record = await this.prisma.attendance.findUnique({
      where: { userId_attendanceDate: { userId: user.id, attendanceDate: today } },
    });
    if (!record || !record.checkInAt) {
      throw new BadRequestException('Must check in before starting a break');
    }
    if (record.checkOutAt) {
      throw new BadRequestException('Already checked out today');
    }
    if (record.currentBreakStart) {
      throw new BadRequestException('Break is already active');
    }
    return this.prisma.attendance.update({
      where: { id: record.id },
      data: { currentBreakStart: new Date() },
    });
  }

  async endBreak(user: AuthUser) {
    const today = getIstDateOnly();
    const record = await this.prisma.attendance.findUnique({
      where: { userId_attendanceDate: { userId: user.id, attendanceDate: today } },
    });
    if (!record || !record.currentBreakStart) {
      throw new BadRequestException('No active break to end');
    }
    const now = new Date();
    const duration = Math.max(1, Math.round((now.getTime() - record.currentBreakStart.getTime()) / 60000));
    const breaks = Array.isArray(record.breaksJson) ? [...(record.breaksJson as any[])] : [];
    breaks.push({
      start: record.currentBreakStart.toISOString(),
      end: now.toISOString(),
      durationMinutes: duration,
    });

    return this.prisma.attendance.update({
      where: { id: record.id },
      data: {
        currentBreakStart: null,
        totalBreakMinutes: record.totalBreakMinutes + duration,
        breaksJson: breaks,
      },
    });
  }

  async checkOut(user: AuthUser, dto: CheckInOutDto) {
    const today = getIstDateOnly();
    const record = await this.prisma.attendance.findUnique({
      where: { userId_attendanceDate: { userId: user.id, attendanceDate: today } },
    });
    if (!record || !record.checkInAt) {
      throw new BadRequestException('No check-in record found for today');
    }
    if (record.checkOutAt) {
      throw new BadRequestException('Already checked out today');
    }

    const now = new Date();
    let totalBreakMinutes = record.totalBreakMinutes;
    const breaks = Array.isArray(record.breaksJson) ? [...(record.breaksJson as any[])] : [];
    if (record.currentBreakStart) {
      const dur = Math.max(1, Math.round((now.getTime() - record.currentBreakStart.getTime()) / 60000));
      totalBreakMinutes += dur;
      breaks.push({
        start: record.currentBreakStart.toISOString(),
        end: now.toISOString(),
        durationMinutes: dur,
      });
    }

    const grossMinutes = Math.max(0, Math.round((now.getTime() - record.checkInAt.getTime()) / 60000));
    const totalWorkMinutes = Math.max(0, grossMinutes - totalBreakMinutes);
    const status = totalWorkMinutes < 240 ? AttendanceStatus.HALF_DAY : record.status;

    const updated = await this.prisma.attendance.update({
      where: { id: record.id },
      data: {
        checkOutAt: now,
        currentBreakStart: null,
        totalBreakMinutes,
        totalWorkMinutes,
        breaksJson: breaks,
        status,
        checkOutLat: dto.latitude ?? null,
        checkOutLng: dto.longitude ?? null,
        notes: dto.notes ?? record.notes,
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.roleCode,
      action: 'ATTENDANCE_CHECK_OUT',
      entityType: 'Attendance',
      entityId: updated.id,
      metadata: { totalWorkMinutes, totalBreakMinutes, status },
    });

    this.realtime.emitCompanyEvent('attendance.updated', { userId: user.id, action: 'check_out', record: updated });
    return updated;
  }

  async listAttendance(
    actor: AuthUser,
    filters: { date?: string; month?: string; userId?: string; departmentId?: string },
  ) {
    const where: any = {};

    if (actor.roleCode === RoleCode.EMPLOYEE) {
      where.userId = actor.id;
    } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      where.user = {
        OR: [
          { id: actor.id },
          { profile: { managerId: actor.id } },
          { profile: { team: { managerId: actor.id } } },
        ],
      };
      if (filters.userId) where.userId = filters.userId;
    } else if (filters.userId) {
      where.userId = filters.userId;
    }

    if (filters.departmentId) {
      where.user = { ...(where.user || {}), profile: { departmentId: filters.departmentId } };
    }

    if (filters.date) {
      where.attendanceDate = parseDateOnly(filters.date);
    } else if (filters.month) {
      const [y, m] = filters.month.split('-').map(Number);
      const start = new Date(Date.UTC(y, m - 1, 1));
      const end = new Date(Date.UTC(y, m, 0));
      where.attendanceDate = { gte: start, lte: end };
    }

    return this.prisma.attendance.findMany({
      where,
      orderBy: [{ attendanceDate: 'desc' }, { checkInAt: 'desc' }],
      take: 500,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                employeeCode: true,
                designation: true,
                employmentType: true,
                department: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
  }

  async getMonthlySummary(userId: string, month: string, actor: AuthUser) {
    if (actor.roleCode === RoleCode.EMPLOYEE && actor.id !== userId) {
      throw new ForbiddenException('Cannot access another employee summary');
    }
    const [y, m] = month.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0));

    const records = await this.prisma.attendance.findMany({
      where: { userId, attendanceDate: { gte: start, lte: end } },
      orderBy: { attendanceDate: 'asc' },
    });

    const presentDays = records.filter((r) => r.status === AttendanceStatus.PRESENT).length;
    const lateDays = records.filter((r) => r.status === AttendanceStatus.LATE).length;
    const halfDays = records.filter((r) => r.status === AttendanceStatus.HALF_DAY).length;
    const leaveDays = records.filter((r) => r.status === AttendanceStatus.ON_LEAVE).length;
    const totalWorkMinutes = records.reduce((s, r) => s + r.totalWorkMinutes, 0);
    const totalBreakMinutes = records.reduce((s, r) => s + r.totalBreakMinutes, 0);

    return {
      month,
      userId,
      presentDays,
      lateDays,
      halfDays,
      leaveDays,
      totalCheckedInDays: presentDays + lateDays + halfDays,
      totalWorkHours: Number((totalWorkMinutes / 60).toFixed(2)),
      totalBreakMinutes,
      records,
    };
  }

  // Leave Requests
  async createLeaveRequest(user: AuthUser, dto: CreateLeaveRequestDto) {
    const req = await this.prisma.leaveRequest.create({
      data: {
        userId: user.id,
        leaveType: dto.leaveType,
        startDate: parseDateOnly(dto.startDate),
        endDate: parseDateOnly(dto.endDate),
        totalDays: dto.totalDays,
        reason: dto.reason,
      },
    });

    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId: user.id } });
    if (profile?.managerId) {
      await this.notifications.notifyUser({
        userId: profile.managerId,
        type: NotificationType.ATTENDANCE_EVENT,
        title: 'New Leave Request',
        message: `${profile.firstName} ${profile.lastName} requested ${dto.totalDays} day(s) of ${dto.leaveType} leave.`,
        data: { leaveRequestId: req.id },
      });
    }
    return req;
  }

  async listLeaveRequests(actor: AuthUser, status?: RequestStatus) {
    const where: any = {};
    if (status) where.status = status;
    if (actor.roleCode === RoleCode.EMPLOYEE) {
      where.userId = actor.id;
    } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      where.user = {
        OR: [{ id: actor.id }, { profile: { managerId: actor.id } }],
      };
    }

    return this.prisma.leaveRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, profile: true } },
        reviewedBy: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
      },
    });
  }

  async reviewLeaveRequest(id: string, dto: ReviewRequestDto, actor: AuthUser) {
    const existing = await this.prisma.leaveRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Leave request not found');
    if (existing.userId === actor.id && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot approve your own leave request');
    }

    const updated = await this.prisma.leaveRequest.update({
      where: { id },
      data: {
        status: dto.status,
        reviewedById: actor.id,
        reviewNotes: dto.reviewNotes,
        reviewedAt: new Date(),
      },
    });

    if (dto.status === RequestStatus.APPROVED) {
      const cur = new Date(existing.startDate);
      while (cur <= existing.endDate) {
        const d = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), cur.getUTCDate()));
        await this.prisma.attendance.upsert({
          where: { userId_attendanceDate: { userId: existing.userId, attendanceDate: d } },
          update: { status: AttendanceStatus.ON_LEAVE },
          create: { userId: existing.userId, attendanceDate: d, status: AttendanceStatus.ON_LEAVE },
        });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }

    await this.notifications.notifyUser({
      userId: existing.userId,
      type: NotificationType.LEAVE_REVIEWED,
      title: `Leave Request ${dto.status}`,
      message: dto.reviewNotes || `Your leave request was ${dto.status.toLowerCase()}.`,
      data: { leaveRequestId: id },
      essential: true,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: `LEAVE_${dto.status}`,
      entityType: 'LeaveRequest',
      entityId: id,
    });

    return updated;
  }

  // Attendance Corrections
  async createCorrectionRequest(user: AuthUser, dto: CreateAttendanceCorrectionDto) {
    const reqDate = parseDateOnly(dto.requestDate);
    const att = await this.prisma.attendance.findUnique({
      where: { userId_attendanceDate: { userId: user.id, attendanceDate: reqDate } },
    });

    return this.prisma.attendanceRequest.create({
      data: {
        userId: user.id,
        attendanceId: att?.id ?? null,
        requestDate: reqDate,
        requestedCheckIn: dto.requestedCheckIn ? new Date(dto.requestedCheckIn) : null,
        requestedCheckOut: dto.requestedCheckOut ? new Date(dto.requestedCheckOut) : null,
        reason: dto.reason,
      },
    });
  }

  async listCorrectionRequests(actor: AuthUser, status?: RequestStatus) {
    const where: any = {};
    if (status) where.status = status;
    if (actor.roleCode === RoleCode.EMPLOYEE) {
      where.userId = actor.id;
    } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      where.user = {
        OR: [{ id: actor.id }, { profile: { managerId: actor.id } }],
      };
    }

    return this.prisma.attendanceRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, profile: true } },
        reviewedBy: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
      },
    });
  }

  async reviewCorrectionRequest(id: string, dto: ReviewRequestDto, actor: AuthUser) {
    const req = await this.prisma.attendanceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Correction request not found');

    const updated = await this.prisma.attendanceRequest.update({
      where: { id },
      data: {
        status: dto.status,
        reviewedById: actor.id,
        reviewNotes: dto.reviewNotes,
        reviewedAt: new Date(),
      },
    });

    if (dto.status === RequestStatus.APPROVED) {
      const existing = await this.prisma.attendance.findUnique({
        where: { userId_attendanceDate: { userId: req.userId, attendanceDate: req.requestDate } },
      });
      const checkIn = req.requestedCheckIn ?? existing?.checkInAt;
      const checkOut = req.requestedCheckOut ?? existing?.checkOutAt;
      const workMins =
        checkIn && checkOut
          ? Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60000) - (existing?.totalBreakMinutes || 0))
          : existing?.totalWorkMinutes || 0;

      await this.prisma.attendance.upsert({
        where: { userId_attendanceDate: { userId: req.userId, attendanceDate: req.requestDate } },
        update: {
          checkInAt: checkIn ?? undefined,
          checkOutAt: checkOut ?? undefined,
          totalWorkMinutes: workMins,
          status: AttendanceStatus.PRESENT,
          notes: `Correction approved: ${req.reason}`,
        },
        create: {
          userId: req.userId,
          attendanceDate: req.requestDate,
          checkInAt: checkIn ?? undefined,
          checkOutAt: checkOut ?? undefined,
          totalWorkMinutes: workMins,
          status: AttendanceStatus.PRESENT,
          notes: `Correction approved: ${req.reason}`,
        },
      });
    }

    await this.notifications.notifyUser({
      userId: req.userId,
      type: NotificationType.ATTENDANCE_CORRECTION_REVIEWED,
      title: `Attendance Correction ${dto.status}`,
      message: dto.reviewNotes || `Your attendance correction for ${req.requestDate.toISOString().slice(0, 10)} was ${dto.status.toLowerCase()}.`,
      essential: true,
    });

    return updated;
  }

  async exportMonthlyCsv(month: string, actor: AuthUser): Promise<string> {
    const records = await this.listAttendance(actor, { month });
    const header = 'EmployeeCode,Name,Department,Date,Status,CheckInUTC,CheckOutUTC,WorkMinutes,BreakMinutes,LateMinutes';
    const rows = records.map((r: any) => {
      const p = r.user?.profile;
      const name = p ? `${p.firstName} ${p.lastName}` : r.user?.email;
      const dept = p?.department?.name || '';
      const dateStr = r.attendanceDate.toISOString().slice(0, 10);
      return [
        p?.employeeCode || '',
        `"${name}"`,
        `"${dept}"`,
        dateStr,
        r.status,
        r.checkInAt ? r.checkInAt.toISOString() : '',
        r.checkOutAt ? r.checkOutAt.toISOString() : '',
        r.totalWorkMinutes,
        r.totalBreakMinutes,
        r.lateMinutes,
      ].join(',');
    });
    return [header, ...rows].join('\n');
  }
}

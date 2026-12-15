import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, ReportStatus, RoleCode } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { formatIstDateString, getIstDateOnly, parseDateOnly } from '../common/utils/timezone.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ReviewDailyReportDto, SaveDailyReportDto } from './reports.dto';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async saveOrSubmit(user: AuthUser, dto: SaveDailyReportDto) {
    const reportDate = dto.reportDate ? parseDateOnly(dto.reportDate) : getIstDateOnly();
    const existing = await this.prisma.dailyReport.findUnique({
      where: { userId_reportDate: { userId: user.id, reportDate } },
    });

    if (existing?.status === ReportStatus.APPROVED) {
      throw new BadRequestException('Approved report cannot be edited');
    }

    const nextStatus = dto.submit ? ReportStatus.SUBMITTED : ReportStatus.DRAFT;

    const report = await this.prisma.dailyReport.upsert({
      where: { userId_reportDate: { userId: user.id, reportDate } },
      update: {
        workCompleted: dto.workCompleted,
        tasksCompletedIds: dto.tasksCompletedIds ?? [],
        customerCalls: dto.customerCalls ?? 0,
        meetingsConducted: dto.meetingsConducted ?? 0,
        leadsGenerated: dto.leadsGenerated ?? 0,
        problemsFaced: dto.problemsFaced,
        tomorrowPlan: dto.tomorrowPlan,
        status: nextStatus,
        submittedAt: dto.submit ? new Date() : existing?.submittedAt,
      },
      create: {
        userId: user.id,
        reportDate,
        workCompleted: dto.workCompleted,
        tasksCompletedIds: dto.tasksCompletedIds ?? [],
        customerCalls: dto.customerCalls ?? 0,
        meetingsConducted: dto.meetingsConducted ?? 0,
        leadsGenerated: dto.leadsGenerated ?? 0,
        problemsFaced: dto.problemsFaced,
        tomorrowPlan: dto.tomorrowPlan,
        status: nextStatus,
        submittedAt: dto.submit ? new Date() : null,
      },
      include: {
        attachments: true,
        approvals: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (dto.submit) {
      const profile = await this.prisma.employeeProfile.findUnique({ where: { userId: user.id } });
      if (profile?.managerId) {
        await this.notifications.notifyUser({
          userId: profile.managerId,
          type: NotificationType.DAILY_REPORT_REVIEWED,
          title: `Daily Report Submitted`,
          message: `${profile.firstName} ${profile.lastName} submitted their daily report for ${formatIstDateString(reportDate)}.`,
          data: { reportId: report.id },
        });
      }
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.roleCode,
        action: 'DAILY_REPORT_SUBMITTED',
        entityType: 'DailyReport',
        entityId: report.id,
      });
    }

    this.realtime.emitCompanyEvent('reports.updated', { action: nextStatus, reportId: report.id, userId: user.id });
    return report;
  }

  async listReports(actor: AuthUser, filters: { date?: string; userId?: string; status?: ReportStatus }) {
    const where: any = { deletedAt: null };
    if (filters.date) where.reportDate = parseDateOnly(filters.date);
    if (filters.status) where.status = filters.status;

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

    return this.prisma.dailyReport.findMany({
      where,
      orderBy: [{ reportDate: 'desc' }, { updatedAt: 'desc' }],
      take: 200,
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
                department: { select: { name: true } },
              },
            },
          },
        },
        attachments: true,
        approvals: {
          orderBy: { createdAt: 'desc' },
          include: {
            reviewer: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
          },
        },
      },
    });
  }

  async reviewReport(id: string, dto: ReviewDailyReportDto, actor: AuthUser) {
    if (dto.decision !== ReportStatus.APPROVED && dto.decision !== ReportStatus.CORRECTION_REQUESTED) {
      throw new BadRequestException('Decision must be APPROVED or CORRECTION_REQUESTED');
    }
    const existing = await this.prisma.dailyReport.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Daily report not found');

    if (existing.userId === actor.id && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot approve your own report');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await tx.dailyReport.update({
        where: { id },
        data: { status: dto.decision },
      });
      await tx.reportApproval.create({
        data: {
          reportId: id,
          reviewerId: actor.id,
          decision: dto.decision,
          feedback: dto.feedback,
        },
      });
      return r;
    });

    await this.notifications.notifyUser({
      userId: existing.userId,
      type: NotificationType.DAILY_REPORT_REVIEWED,
      title: `Daily Report ${dto.decision === ReportStatus.APPROVED ? 'Approved' : 'Correction Requested'}`,
      message: dto.feedback || `Your daily report was marked ${dto.decision.toLowerCase()}.`,
      data: { reportId: id },
      essential: true,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: `DAILY_REPORT_${dto.decision}`,
      entityType: 'DailyReport',
      entityId: id,
    });

    this.realtime.emitCompanyEvent('reports.updated', { action: dto.decision, reportId: id });
    return updated;
  }

  async exportCsv(date: string | undefined, actor: AuthUser): Promise<string> {
    const reports = await this.listReports(actor, { date });
    const header = 'Date,EmployeeCode,EmployeeName,Status,Calls,Meetings,Leads,WorkCompleted,TomorrowPlan';
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    const rows = reports.map((r: any) => {
      const p = r.user?.profile;
      const name = p ? `${p.firstName} ${p.lastName}` : r.user?.email;
      return [
        r.reportDate.toISOString().slice(0, 10),
        p?.employeeCode || '',
        esc(name),
        r.status,
        r.customerCalls,
        r.meetingsConducted,
        r.leadsGenerated,
        esc(r.workCompleted),
        esc(r.tomorrowPlan),
      ].join(',');
    });
    return [header, ...rows].join('\n');
  }
}

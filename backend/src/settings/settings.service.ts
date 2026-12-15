import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { parseDateOnly } from '../common/utils/timezone.util';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getCompanySettings() {
    let settings = await this.prisma.companySetting.findFirst();
    if (!settings) {
      settings = await this.prisma.companySetting.create({ data: {} });
    }
    return settings;
  }

  async updateCompanySettings(dto: any, actor: AuthUser) {
    const existing = await this.getCompanySettings();
    const updated = await this.prisma.companySetting.update({
      where: { id: existing.id },
      data: {
        companyName: dto.companyName ?? existing.companyName,
        productName: dto.productName ?? existing.productName,
        tagline: dto.tagline ?? existing.tagline,
        officeName: dto.officeName ?? existing.officeName,
        officeLatitude: dto.officeLatitude !== undefined ? Number(dto.officeLatitude) : existing.officeLatitude,
        officeLongitude: dto.officeLongitude !== undefined ? Number(dto.officeLongitude) : existing.officeLongitude,
        officeGeofenceRadius:
          dto.officeGeofenceRadius !== undefined ? Number(dto.officeGeofenceRadius) : existing.officeGeofenceRadius,
        enforceGeofence: dto.enforceGeofence !== undefined ? Boolean(dto.enforceGeofence) : existing.enforceGeofence,
        dailyReportCutoff: dto.dailyReportCutoff ?? existing.dailyReportCutoff,
        sessionTimeoutMins:
          dto.sessionTimeoutMins !== undefined ? Number(dto.sessionTimeoutMins) : existing.sessionTimeoutMins,
        allowMfa: dto.allowMfa !== undefined ? Boolean(dto.allowMfa) : existing.allowMfa,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'COMPANY_SETTINGS_UPDATED',
      entityType: 'CompanySetting',
      entityId: updated.id,
      metadata: dto,
    });
    return updated;
  }

  listWorkSchedules() {
    return this.prisma.workSchedule.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async createWorkSchedule(dto: any, actor: AuthUser) {
    const schedule = await this.prisma.workSchedule.create({
      data: {
        name: dto.name,
        startTime: dto.startTime,
        endTime: dto.endTime,
        graceMinutes: dto.graceMinutes ?? 15,
        workingDays: dto.workingDays ?? [1, 2, 3, 4, 5],
        breakMinutes: dto.breakMinutes ?? 60,
        timezone: 'Asia/Kolkata',
        isDefault: Boolean(dto.isDefault),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'WORK_SCHEDULE_CREATED',
      entityType: 'WorkSchedule',
      entityId: schedule.id,
      metadata: { name: schedule.name },
    });
    return schedule;
  }

  listHolidays() {
    return this.prisma.holiday.findMany({ orderBy: { holidayDate: 'asc' } });
  }

  async createHoliday(dto: { name: string; holidayDate: string; isOptional?: boolean; description?: string }, actor: AuthUser) {
    const holiday = await this.prisma.holiday.create({
      data: {
        name: dto.name,
        holidayDate: parseDateOnly(dto.holidayDate),
        isOptional: Boolean(dto.isOptional),
        description: dto.description,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'HOLIDAY_CREATED',
      entityType: 'Holiday',
      entityId: holiday.id,
      metadata: dto,
    });
    return holiday;
  }

  async deleteHoliday(id: string, actor: AuthUser) {
    const existing = await this.prisma.holiday.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Holiday not found');
    await this.prisma.holiday.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'HOLIDAY_DELETED',
      entityType: 'Holiday',
      entityId: id,
    });
    return { deleted: true };
  }
}

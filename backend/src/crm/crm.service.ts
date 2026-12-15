import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LeadStatus, NotificationType, RoleCode } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateLeadActivityDto, CreateLeadDto, UpdateLeadDto } from './crm.dto';

@Injectable()
export class CrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listLeads(actor: AuthUser, filters: { status?: LeadStatus; search?: string; assignedUserId?: string }) {
    const where: any = { deletedAt: null };
    if (filters.status) where.status = filters.status;
    if (filters.search) {
      where.OR = [
        { leadCode: { contains: filters.search, mode: 'insensitive' } },
        { customerName: { contains: filters.search, mode: 'insensitive' } },
        { companyName: { contains: filters.search, mode: 'insensitive' } },
        { contactNumber: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    if (actor.roleCode === RoleCode.EMPLOYEE) {
      where.assignments = { some: { userId: actor.id } };
    } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      where.assignments = {
        some: {
          OR: [{ userId: actor.id }, { user: { profile: { managerId: actor.id } } }],
        },
      };
    }

    if (filters.assignedUserId) {
      where.assignments = { some: { userId: filters.assignedUserId } };
    }

    return this.prisma.lead.findMany({
      where,
      orderBy: [{ nextFollowUpDate: 'asc' }, { updatedAt: 'desc' }],
      include: {
        assignments: {
          include: {
            user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, employeeCode: true } } } },
          },
        },
        _count: { select: { activities: true } },
      },
    });
  }

  async getLead(id: string, actor: AuthUser) {
    const lead = await this.prisma.lead.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, managerId: true } } } },
          },
        },
        activities: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
          },
        },
      },
    });
    if (!lead || lead.deletedAt) throw new NotFoundException('Lead not found');

    if (actor.roleCode === RoleCode.EMPLOYEE && !lead.assignments.some((a) => a.userId === actor.id)) {
      throw new ForbiddenException('Not assigned to this lead');
    }
    return lead;
  }

  async detectDuplicate(contactNumber?: string, email?: string) {
    const or: any[] = [];
    if (contactNumber) {
      const normalized = contactNumber.replace(/\s+/g, '');
      or.push({ contactNumber: { contains: normalized.slice(-8) } });
    }
    if (email) {
      or.push({ email: { equals: email.trim().toLowerCase(), mode: 'insensitive' } });
    }
    if (or.length === 0) return [];
    return this.prisma.lead.findMany({
      where: { deletedAt: null, OR: or },
      select: { id: true, leadCode: true, customerName: true, companyName: true, contactNumber: true, email: true, status: true },
    });
  }

  async createLead(dto: CreateLeadDto, actor: AuthUser) {
    if (!dto.ignoreDuplicate) {
      const duplicates = await this.detectDuplicate(dto.contactNumber, dto.email);
      if (duplicates.length > 0) {
        throw new ConflictException({
          message: 'Potential duplicate lead detected',
          duplicates,
        });
      }
    }

    const assigneeId = dto.assignedUserId || actor.id;
    const count = await this.prisma.lead.count();
    const leadCode = `LD-${String(1001 + count)}`;

    const lead = await this.prisma.lead.create({
      data: {
        leadCode,
        customerName: dto.customerName.trim(),
        companyName: dto.companyName?.trim(),
        contactNumber: dto.contactNumber.trim(),
        email: dto.email?.trim().toLowerCase(),
        location: dto.location,
        industry: dto.industry,
        productInterest: dto.productInterest,
        leadSource: dto.leadSource,
        estimatedDealValue: dto.estimatedDealValue ?? 0,
        nextFollowUpDate: dto.nextFollowUpDate ? new Date(dto.nextFollowUpDate) : null,
        status: dto.status ?? LeadStatus.NEW_LEAD,
        notes: dto.notes,
        createdById: actor.id,
        assignments: {
          create: { userId: assigneeId, isPrimary: true },
        },
        activities: {
          create: {
            userId: actor.id,
            activityType: 'NOTE',
            summary: 'Lead created',
            newStatus: dto.status ?? LeadStatus.NEW_LEAD,
          },
        },
      },
      include: {
        assignments: { include: { user: { select: { id: true, email: true, profile: true } } } },
      },
    });

    if (assigneeId !== actor.id) {
      await this.notifications.notifyUser({
        userId: assigneeId,
        type: NotificationType.LEAD_ASSIGNED,
        title: `New Lead Assigned: ${lead.leadCode}`,
        message: `${lead.customerName}${lead.companyName ? ` (${lead.companyName})` : ''} assigned to you.`,
        data: { leadId: lead.id },
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'LEAD_CREATED',
      entityType: 'Lead',
      entityId: lead.id,
      metadata: { leadCode, assigneeId },
    });

    this.realtime.emitCompanyEvent('crm.updated', { action: 'created', leadId: lead.id });
    return lead;
  }

  async updateLead(id: string, dto: UpdateLeadDto, actor: AuthUser) {
    const existing = await this.getLead(id, actor);
    const updated = await this.prisma.lead.update({
      where: { id },
      data: {
        customerName: dto.customerName ?? existing.customerName,
        companyName: dto.companyName !== undefined ? dto.companyName : existing.companyName,
        contactNumber: dto.contactNumber ?? existing.contactNumber,
        email: dto.email !== undefined ? dto.email : existing.email,
        location: dto.location !== undefined ? dto.location : existing.location,
        industry: dto.industry !== undefined ? dto.industry : existing.industry,
        productInterest: dto.productInterest !== undefined ? dto.productInterest : existing.productInterest,
        leadSource: dto.leadSource !== undefined ? dto.leadSource : existing.leadSource,
        estimatedDealValue: dto.estimatedDealValue !== undefined ? dto.estimatedDealValue : existing.estimatedDealValue,
        nextFollowUpDate:
          dto.nextFollowUpDate !== undefined
            ? dto.nextFollowUpDate
              ? new Date(dto.nextFollowUpDate)
              : null
            : existing.nextFollowUpDate,
        status: dto.status ?? existing.status,
        notes: dto.notes !== undefined ? dto.notes : existing.notes,
      },
    });

    if (dto.status && dto.status !== existing.status) {
      await this.prisma.leadActivity.create({
        data: {
          leadId: id,
          userId: actor.id,
          activityType: 'STATUS_CHANGE',
          summary: `Stage moved from ${existing.status} to ${dto.status}`,
          previousStatus: existing.status,
          newStatus: dto.status,
        },
      });
    }

    if (dto.assignedUserId && !existing.assignments.some((a) => a.userId === dto.assignedUserId)) {
      await this.prisma.leadAssignment.deleteMany({ where: { leadId: id } });
      await this.prisma.leadAssignment.create({
        data: { leadId: id, userId: dto.assignedUserId, isPrimary: true },
      });
      await this.notifications.notifyUser({
        userId: dto.assignedUserId,
        type: NotificationType.LEAD_ASSIGNED,
        title: `Lead Assigned: ${existing.leadCode}`,
        message: `${updated.customerName} was assigned to you.`,
        data: { leadId: id },
      });
    }

    this.realtime.emitCompanyEvent('crm.updated', { action: 'updated', leadId: id });
    return updated;
  }

  async addActivity(id: string, dto: CreateLeadActivityDto, actor: AuthUser) {
    const existing = await this.getLead(id, actor);
    const now = new Date();

    const activity = await this.prisma.$transaction(async (tx) => {
      const act = await tx.leadActivity.create({
        data: {
          leadId: id,
          userId: actor.id,
          activityType: dto.activityType,
          summary: dto.summary,
          details: dto.details,
          outcome: dto.outcome,
          scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
          previousStatus: dto.newStatus ? existing.status : null,
          newStatus: dto.newStatus ?? null,
        },
        include: {
          user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
        },
      });

      await tx.lead.update({
        where: { id },
        data: {
          lastInteractionAt: now,
          ...(dto.nextFollowUpDate ? { nextFollowUpDate: new Date(dto.nextFollowUpDate) } : {}),
          ...(dto.newStatus ? { status: dto.newStatus } : {}),
        },
      });

      return act;
    });

    this.realtime.emitCompanyEvent('crm.updated', { action: 'activity', leadId: id });
    return activity;
  }

  async getAnalytics(actor: AuthUser) {
    const leads = await this.listLeads(actor, {});
    const stages = Object.values(LeadStatus);
    const pipeline = stages.map((stage) => {
      const subset = leads.filter((l) => l.status === stage);
      return {
        stage,
        count: subset.length,
        totalValue: subset.reduce((s, l) => s + (l.estimatedDealValue || 0), 0),
      };
    });

    const wonCount = leads.filter((l) => l.status === LeadStatus.WON).length;
    const lostCount = leads.filter((l) => l.status === LeadStatus.LOST).length;
    const activeCount = leads.filter((l) => l.status !== LeadStatus.WON && l.status !== LeadStatus.LOST).length;
    const totalPipelineValue = leads
      .filter((l) => l.status !== LeadStatus.LOST)
      .reduce((s, l) => s + (l.estimatedDealValue || 0), 0);
    const wonValue = leads
      .filter((l) => l.status === LeadStatus.WON)
      .reduce((s, l) => s + (l.estimatedDealValue || 0), 0);
    const closedCount = wonCount + lostCount;
    const conversionRate = closedCount > 0 ? Number(((wonCount / closedCount) * 100).toFixed(1)) : 0;

    const now = new Date();
    const dueFollowUps = leads.filter(
      (l) =>
        l.nextFollowUpDate &&
        l.status !== LeadStatus.WON &&
        l.status !== LeadStatus.LOST &&
        l.nextFollowUpDate <= new Date(now.getTime() + 48 * 3600 * 1000),
    );

    return {
      totalLeads: leads.length,
      activeCount,
      wonCount,
      lostCount,
      conversionRate,
      totalPipelineValue,
      wonValue,
      pipeline,
      dueFollowUps,
    };
  }
}

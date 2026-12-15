import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationPriority, NotificationType, RoleCode, TaskPriority, TaskStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateTaskCommentDto, CreateTaskDto, ReviewTaskDto, UpdateTaskProgressDto } from './tasks.dto';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async syncOverdueTasks() {
    const now = new Date();
    const overdue = await this.prisma.task.findMany({
      where: {
        deletedAt: null,
        deadline: { lt: now },
        status: { in: [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS, TaskStatus.CHANGES_REQUESTED] },
      },
      include: { assignments: true },
    });

    if (overdue.length > 0) {
      await this.prisma.task.updateMany({
        where: { id: { in: overdue.map((t) => t.id) } },
        data: { status: TaskStatus.OVERDUE },
      });
    }
    return overdue.length;
  }

  async listTasks(actor: AuthUser, filters: { status?: TaskStatus; priority?: TaskPriority; assigneeId?: string; search?: string }) {
    await this.syncOverdueTasks();

    const where: any = { deletedAt: null };
    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;
    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { code: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    if (actor.roleCode === RoleCode.EMPLOYEE) {
      where.assignments = { some: { userId: actor.id } };
    } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      where.OR = [
        { createdById: actor.id },
        { assignments: { some: { userId: actor.id } } },
        { assignments: { some: { user: { profile: { managerId: actor.id } } } } },
      ];
    }

    if (filters.assigneeId) {
      where.assignments = { some: { userId: filters.assigneeId } };
    }

    return this.prisma.task.findMany({
      where,
      orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
      include: {
        createdBy: {
          select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, designation: true } } },
        },
        assignments: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                profile: { select: { firstName: true, lastName: true, employeeCode: true, photoUrl: true } },
              },
            },
          },
        },
        attachments: true,
        _count: { select: { comments: true, updates: true } },
      },
    });
  }

  async getTask(id: string, actor: AuthUser) {
    await this.syncOverdueTasks();
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: {
        createdBy: {
          select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, designation: true } } },
        },
        assignments: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                profile: { select: { firstName: true, lastName: true, employeeCode: true, managerId: true, photoUrl: true } },
              },
            },
          },
        },
        updates: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
          },
        },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: {
            user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, photoUrl: true } } } },
          },
        },
        attachments: true,
      },
    });

    if (!task || task.deletedAt) throw new NotFoundException('Task not found');

    if (actor.roleCode === RoleCode.EMPLOYEE) {
      const assigned = task.assignments.some((a) => a.userId === actor.id);
      if (!assigned) throw new ForbiddenException('Not assigned to this task');
    }

    return task;
  }

  async createTask(dto: CreateTaskDto, actor: AuthUser) {
    if (!dto.assigneeIds || dto.assigneeIds.length === 0) {
      throw new BadRequestException('At least one assignee is required');
    }

    // Team managers can only assign to their team or self
    if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      const assignees = await this.prisma.employeeProfile.findMany({
        where: { userId: { in: dto.assigneeIds } },
      });
      for (const a of assignees) {
        if (a.userId !== actor.id && a.managerId !== actor.id) {
          throw new ForbiddenException('Managers can only assign tasks to their own team members');
        }
      }
    }

    const count = await this.prisma.task.count();
    const code = `TSK-${String(1001 + count)}`;

    const task = await this.prisma.task.create({
      data: {
        code,
        title: dto.title.trim(),
        instructions: dto.instructions.trim(),
        priority: dto.priority ?? TaskPriority.MEDIUM,
        status: TaskStatus.ASSIGNED,
        progress: 0,
        deadline: new Date(dto.deadline),
        createdById: actor.id,
        departmentId: dto.departmentId ?? actor.departmentId ?? null,
        assignments: {
          create: dto.assigneeIds.map((userId, idx) => ({ userId, isPrimary: idx === 0 })),
        },
        updates: {
          create: {
            userId: actor.id,
            newStatus: TaskStatus.ASSIGNED,
            progress: 0,
            note: 'Task created and assigned',
          },
        },
      },
      include: {
        assignments: {
          include: { user: { select: { id: true, email: true, profile: true } } },
        },
      },
    });

    await this.notifications.notifyMany(dto.assigneeIds, {
      type: NotificationType.TASK_ASSIGNED,
      priority: dto.priority === TaskPriority.URGENT ? NotificationPriority.URGENT : NotificationPriority.NORMAL,
      title: `New Task: ${task.title}`,
      message: `${actor.firstName || actor.email} assigned ${task.code} (Priority: ${task.priority}).`,
      data: { taskId: task.id, code: task.code },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'TASK_CREATED',
      entityType: 'Task',
      entityId: task.id,
      metadata: { code, assigneeIds: dto.assigneeIds },
    });

    this.realtime.emitCompanyEvent('tasks.updated', { action: 'created', taskId: task.id });
    return task;
  }

  async updateProgress(id: string, dto: UpdateTaskProgressDto, actor: AuthUser) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: { assignments: true },
    });
    if (!task || task.deletedAt) throw new NotFoundException('Task not found');

    const isAssignee = task.assignments.some((a) => a.userId === actor.id);
    if (actor.roleCode === RoleCode.EMPLOYEE && !isAssignee) {
      throw new ForbiddenException('You can only update tasks assigned to you');
    }

    let nextStatus = dto.status ?? task.status;
    if (!dto.status) {
      if (dto.progress >= 100) {
        nextStatus = TaskStatus.SUBMITTED;
      } else if (dto.progress > 0 && (task.status === TaskStatus.NEW || task.status === TaskStatus.ASSIGNED || task.status === TaskStatus.CHANGES_REQUESTED)) {
        nextStatus = TaskStatus.IN_PROGRESS;
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const t = await tx.task.update({
        where: { id },
        data: {
          progress: dto.progress,
          status: nextStatus,
          submittedAt: nextStatus === TaskStatus.SUBMITTED ? new Date() : task.submittedAt,
        },
      });
      await tx.taskUpdate.create({
        data: {
          taskId: id,
          userId: actor.id,
          previousStatus: task.status,
          newStatus: nextStatus,
          progress: dto.progress,
          note: dto.note,
        },
      });
      return t;
    });

    if (nextStatus === TaskStatus.SUBMITTED) {
      await this.notifications.notifyUser({
        userId: task.createdById,
        type: NotificationType.TASK_ASSIGNED,
        title: `Task Submitted: ${task.code}`,
        message: `${actor.firstName || actor.email} submitted "${task.title}" for review.`,
        data: { taskId: task.id },
      });
    }

    this.realtime.emitCompanyEvent('tasks.updated', { action: 'progress', taskId: id, status: nextStatus });
    return updated;
  }

  async submitTask(id: string, note: string | undefined, actor: AuthUser) {
    return this.updateProgress(
      id,
      { progress: 100, status: TaskStatus.SUBMITTED, note: note || 'Submitted for approval' },
      actor,
    );
  }

  async reviewTask(id: string, dto: ReviewTaskDto, actor: AuthUser) {
    if (dto.decision !== TaskStatus.APPROVED && dto.decision !== TaskStatus.CHANGES_REQUESTED) {
      throw new BadRequestException('Decision must be APPROVED or CHANGES_REQUESTED');
    }

    const task = await this.prisma.task.findUnique({
      where: { id },
      include: { assignments: true },
    });
    if (!task || task.deletedAt) throw new NotFoundException('Task not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const t = await tx.task.update({
        where: { id },
        data: {
          status: dto.decision,
          approvedAt: dto.decision === TaskStatus.APPROVED ? new Date() : null,
          progress: dto.decision === TaskStatus.APPROVED ? 100 : Math.min(task.progress, 80),
          qualityRating: dto.qualityRating ?? (dto.decision === TaskStatus.APPROVED ? 4 : null),
          reviewNotes: dto.reviewNotes,
        },
      });

      await tx.taskUpdate.create({
        data: {
          taskId: id,
          userId: actor.id,
          previousStatus: task.status,
          newStatus: dto.decision,
          progress: t.progress,
          note: dto.reviewNotes || `Task ${dto.decision}`,
        },
      });
      return t;
    });

    const assigneeIds = task.assignments.map((a) => a.userId);
    await this.notifications.notifyMany(assigneeIds, {
      type: dto.decision === TaskStatus.APPROVED ? NotificationType.TASK_APPROVED : NotificationType.TASK_CORRECTION,
      title: `Task ${dto.decision === TaskStatus.APPROVED ? 'Approved' : 'Changes Requested'}: ${task.code}`,
      message: dto.reviewNotes || `Manager reviewed "${task.title}".`,
      data: { taskId: task.id },
      essential: true,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: `TASK_${dto.decision}`,
      entityType: 'Task',
      entityId: id,
      metadata: { qualityRating: dto.qualityRating, reviewNotes: dto.reviewNotes },
    });

    this.realtime.emitCompanyEvent('tasks.updated', { action: 'reviewed', taskId: id, status: dto.decision });
    return updated;
  }

  async addComment(id: string, dto: CreateTaskCommentDto, actor: AuthUser) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: { assignments: true },
    });
    if (!task || task.deletedAt) throw new NotFoundException('Task not found');

    if (actor.roleCode === RoleCode.EMPLOYEE && !task.assignments.some((a) => a.userId === actor.id)) {
      throw new ForbiddenException('Not assigned to this task');
    }

    const comment = await this.prisma.taskComment.create({
      data: {
        taskId: id,
        userId: actor.id,
        content: dto.content.trim(),
      },
      include: {
        user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true, photoUrl: true } } } },
      },
    });

    this.realtime.emitCompanyEvent('tasks.comment', { taskId: id, comment });
    return comment;
  }
}

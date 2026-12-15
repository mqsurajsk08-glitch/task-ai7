import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AttendanceStatus,
  EmploymentType,
  LeadStatus,
  ReportStatus,
  RoleCode,
  TaskPriority,
  TaskStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  formatIstDateString,
  formatIstDisplay,
  getIstDateOnly,
  getIstPeriodKeys,
} from '../common/utils/timezone.util';
import { PerformanceService } from '../performance/performance.service';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from '../tasks/tasks.service';
import { AiChatDto, ConfirmAiActionDto } from './ai.dto';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly performanceService: PerformanceService,
    private readonly tasksService: TasksService,
    private readonly audit: AuditService,
  ) {}

  listConversations(userId: string) {
    return this.prisma.aiConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 25,
    });
  }

  listActionLogs(actor: AuthUser) {
    const where =
      actor.roleCode === RoleCode.SUPER_ADMIN || actor.roleCode === RoleCode.HR_ADMIN
        ? {}
        : { userId: actor.id };
    return this.prisma.aiActionLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
      },
    });
  }

  async chat(actor: AuthUser, dto: AiChatDto) {
    const query = dto.message.trim();
    const lower = query.toLowerCase();
    const todayIst = getIstDateOnly();
    const todayStr = formatIstDateString();
    const freshness = `${formatIstDisplay()} IST`;
    const keys = getIstPeriodKeys();

    let conversation = dto.conversationId
      ? await this.prisma.aiConversation.findFirst({ where: { id: dto.conversationId, userId: actor.id } })
      : null;

    if (!conversation) {
      conversation = await this.prisma.aiConversation.create({
        data: {
          userId: actor.id,
          title: query.slice(0, 60),
          messages: [],
        },
      });
    }

    const toolsInvoked: string[] = [];
    let intent = 'GENERAL_ASSISTANT';
    let reportingPeriod = `Today (${todayStr} IST)`;
    let answer = '';
    let structuredData: Record<string, any> = {};
    let requiresConfirm = false;
    let actionPayload: Record<string, any> | null = null;

    // Permission check helper for company-wide queries
    const isCompanyWide = actor.roleCode === RoleCode.SUPER_ADMIN || actor.roleCode === RoleCode.HR_ADMIN;
    const isManagerOrAbove = isCompanyWide || actor.roleCode === RoleCode.TEAM_MANAGER;

    // Detect unauthorized company-wide ask from EMPLOYEE
    const asksCompanyWide =
      lower.includes('company report') ||
      lower.includes('who is absent') ||
      lower.includes('compare employee') ||
      lower.includes('all employees') ||
      lower.includes('sales team') ||
      lower.includes('which intern') ||
      lower.includes('team\'s pending') ||
      lower.includes('team summary');

    if (actor.roleCode === RoleCode.EMPLOYEE && asksCompanyWide) {
      intent = 'PERMISSION_DENIED';
      toolsInvoked.push('rbac.checkScope');
      answer =
        'Access Denied by TASK RBAC Policy: Your Employee/Intern role only permits querying your own personal tasks, attendance, performance, daily reports, and assigned leads. Company-wide and team-wide operational analytics require Team Manager, HR Admin, or Super Admin authorization.';
    } else if (lower.includes('draft task') || lower.includes('create task') || lower.startsWith('assign task')) {
      if (!isManagerOrAbove) {
        intent = 'PERMISSION_DENIED';
        answer = 'Only Team Managers, HR Admins, or Founders can create and assign tasks.';
      } else {
        intent = 'DRAFT_TASK';
        toolsInvoked.push('employees.listTeamScope');
        const teamUsers = await this.prisma.user.findMany({
          where: {
            isActive: true,
            deletedAt: null,
            ...(actor.roleCode === RoleCode.TEAM_MANAGER ? { profile: { managerId: actor.id } } : {}),
          },
          include: { profile: true },
          take: 10,
        });
        const target = teamUsers.find((u) =>
          lower.includes((u.profile?.firstName || '').toLowerCase()),
        ) || teamUsers[0];

        const titleMatch = query.replace(/^(draft|create|assign)\s+task\s*(to\s+\w+)?[:\s-]*/i, '').trim() || 'Follow-up Operational Deliverable';
        const deadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

        requiresConfirm = true;
        actionPayload = {
          type: 'CREATE_TASK',
          title: titleMatch.slice(0, 120),
          instructions: `Drafted via TASK AI from request: "${query}". Please verify instructions and deadline before confirming.`,
          priority: lower.includes('urgent') ? TaskPriority.URGENT : lower.includes('high') ? TaskPriority.HIGH : TaskPriority.MEDIUM,
          deadline,
          assigneeIds: target ? [target.id] : [actor.id],
          assigneeName: target?.profile ? `${target.profile.firstName} ${target.profile.lastName}` : actor.email,
        };
        structuredData = { draftTask: actionPayload };
        answer = `I have drafted a task for confirmation:\n- **Title:** ${actionPayload.title}\n- **Assignee:** ${actionPayload.assigneeName}\n- **Priority:** ${actionPayload.priority}\n- **Deadline:** ${formatIstDisplay(new Date(deadline))} IST\n\nPlease confirm below to create and assign this task in the database.`;
      }
    } else if (lower.includes('absent') || (lower.includes('attendance') && isCompanyWide)) {
      intent = 'COMPANY_ABSENCE_REPORT';
      toolsInvoked.push('attendance.queryCompanyToday');
      const [allUsers, todayAtt] = await Promise.all([
        this.prisma.user.findMany({
          where: {
            isActive: true,
            deletedAt: null,
            ...(actor.roleCode === RoleCode.TEAM_MANAGER ? { profile: { managerId: actor.id } } : {}),
          },
          include: { profile: { include: { department: true } } },
        }),
        this.prisma.attendance.findMany({ where: { attendanceDate: todayIst } }),
      ]);
      const attMap = new Map(todayAtt.map((a) => [a.userId, a]));
      const absent = allUsers.filter((u) => {
        const rec = attMap.get(u.id);
        return !rec || rec.status === AttendanceStatus.ABSENT;
      });
      const onLeave = allUsers.filter((u) => attMap.get(u.id)?.status === AttendanceStatus.ON_LEAVE);
      const late = allUsers.filter((u) => attMap.get(u.id)?.status === AttendanceStatus.LATE);

      structuredData = {
        totalChecked: allUsers.length,
        absent: absent.map((u) => ({
          name: u.profile ? `${u.profile.firstName} ${u.profile.lastName}` : u.email,
          code: u.profile?.employeeCode,
          department: u.profile?.department?.name,
        })),
        onLeaveCount: onLeave.length,
        lateCount: late.length,
      };
      answer =
        absent.length === 0
          ? `All ${allUsers.length} active staff members in your scope have checked in or are on approved leave today (${todayStr}).`
          : `**Absence Report (${todayStr} IST):** ${absent.length} of ${allUsers.length} staff have not checked in yet (${onLeave.length} on approved leave, ${late.length} late):\n` +
            absent
              .map((u) => `- ${u.profile?.firstName} ${u.profile?.lastName} (${u.profile?.employeeCode || u.email}) — ${u.profile?.department?.name || 'Unassigned'}`)
              .join('\n');
    } else if (lower.includes('intern') && lower.includes('report')) {
      intent = 'MISSING_INTERN_REPORTS';
      toolsInvoked.push('reports.queryMissingInterns');
      const interns = await this.prisma.user.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          profile: {
            employmentType: EmploymentType.INTERN,
            ...(actor.roleCode === RoleCode.TEAM_MANAGER ? { managerId: actor.id } : {}),
          },
        },
        include: { profile: true },
      });
      const submittedToday = await this.prisma.dailyReport.findMany({
        where: {
          reportDate: todayIst,
          status: { in: [ReportStatus.SUBMITTED, ReportStatus.APPROVED] },
          userId: { in: interns.map((i) => i.id) },
        },
      });
      const doneSet = new Set(submittedToday.map((r) => r.userId));
      const missing = interns.filter((i) => !doneSet.has(i.id));
      structuredData = {
        totalInterns: interns.length,
        missingReports: missing.map((m) => ({
          name: m.profile ? `${m.profile.firstName} ${m.profile.lastName}` : m.email,
          code: m.profile?.employeeCode,
        })),
      };
      answer =
        interns.length === 0
          ? 'There are no interns assigned under your scope.'
          : missing.length === 0
            ? `All ${interns.length} intern(s) in your scope have submitted their daily report for ${todayStr}.`
            : `**Missing Intern Daily Reports (${todayStr} IST):** ${missing.length} of ${interns.length} intern(s) have not submitted yet:\n` +
              missing.map((m) => `- ${m.profile?.firstName} ${m.profile?.lastName} (${m.profile?.employeeCode})`).join('\n');
    } else if (lower.includes('overdue') || lower.includes('immediate attention')) {
      intent = 'OVERDUE_AND_URGENT_TASKS';
      toolsInvoked.push('tasks.queryOverdueAndUrgent');
      await this.tasksService.syncOverdueTasks();
      const where: any = {
        deletedAt: null,
        OR: [{ status: TaskStatus.OVERDUE }, { priority: TaskPriority.URGENT, status: { not: TaskStatus.APPROVED } }],
      };
      if (actor.roleCode === RoleCode.EMPLOYEE) {
        where.assignments = { some: { userId: actor.id } };
      } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
        where.AND = [
          {
            OR: [
              { createdById: actor.id },
              { assignments: { some: { user: { profile: { managerId: actor.id } } } } },
            ],
          },
        ];
      }
      const tasks = await this.prisma.task.findMany({
        where,
        include: { assignments: { include: { user: { include: { profile: true } } } } },
        orderBy: { deadline: 'asc' },
      });
      structuredData = { count: tasks.length, tasks: tasks.map((t) => ({ code: t.code, title: t.title, status: t.status, priority: t.priority, deadline: t.deadline })) };
      answer =
        tasks.length === 0
          ? 'No overdue or urgent attention tasks found in your authorized scope.'
          : `**Tasks Requiring Immediate Attention (${tasks.length}):**\n` +
            tasks
              .map(
                (t) =>
                  `- **${t.code}** — ${t.title} [${t.status} | ${t.priority}] (Assignees: ${t.assignments.map((a) => a.user.profile?.firstName || a.user.email).join(', ')})`,
              )
              .join('\n');
    } else if (lower.includes('company report') || lower.includes('weekly management report') || lower.includes('team summary')) {
      intent = lower.includes('weekly') ? 'WEEKLY_MANAGEMENT_REPORT' : 'COMPANY_OR_TEAM_REPORT';
      reportingPeriod = lower.includes('weekly') ? `Current Week (${keys.weekly})` : `Today (${todayStr} IST)`;
      toolsInvoked.push('analytics.aggregateSnapshot');
      const scopeUsers = await this.prisma.user.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          ...(actor.roleCode === RoleCode.TEAM_MANAGER
            ? { OR: [{ id: actor.id }, { profile: { managerId: actor.id } }] }
            : {}),
        },
        include: { profile: true },
      });
      const userIds = scopeUsers.map((u) => u.id);
      const [attToday, tasksAll, reportsToday, leadsAll] = await Promise.all([
        this.prisma.attendance.findMany({ where: { attendanceDate: todayIst, userId: { in: userIds } } }),
        this.prisma.task.findMany({
          where: { deletedAt: null, assignments: { some: { userId: { in: userIds } } } },
        }),
        this.prisma.dailyReport.findMany({
          where: { reportDate: todayIst, userId: { in: userIds }, status: { in: [ReportStatus.SUBMITTED, ReportStatus.APPROVED] } },
        }),
        this.prisma.lead.findMany({
          where: {
            deletedAt: null,
            ...(isCompanyWide ? {} : { assignments: { some: { userId: { in: userIds } } } }),
          },
        }),
      ]);
      const present = attToday.filter((a) => a.status !== AttendanceStatus.ABSENT && a.status !== AttendanceStatus.ON_LEAVE).length;
      const overdue = tasksAll.filter((t) => t.status === TaskStatus.OVERDUE).length;
      const approved = tasksAll.filter((t) => t.status === TaskStatus.APPROVED).length;
      const activeLeads = leadsAll.filter((l) => l.status !== LeadStatus.WON && l.status !== LeadStatus.LOST).length;
      const wonLeads = leadsAll.filter((l) => l.status === LeadStatus.WON).length;

      structuredData = {
        headcount: scopeUsers.length,
        presentToday: present,
        reportsSubmittedToday: reportsToday.length,
        totalTasks: tasksAll.length,
        approvedTasks: approved,
        overdueTasks: overdue,
        activeLeads,
        wonLeads,
      };
      answer = `**${isCompanyWide ? 'AI7 Company' : 'Team'} Management Report (${reportingPeriod}):**\n- **Active Headcount:** ${scopeUsers.length} (${present} checked in today)\n- **Daily Reports Submitted Today:** ${reportsToday.length}/${scopeUsers.length}\n- **Tasks:** ${tasksAll.length} total (${approved} approved, ${overdue} overdue)\n- **Sales CRM:** ${activeLeads} active leads, ${wonLeads} won deals`;
    } else if (lower.includes('compare') && lower.includes('performance')) {
      intent = 'PERFORMANCE_COMPARISON';
      reportingPeriod = `Month (${keys.monthly})`;
      toolsInvoked.push('performance.getTeamComparison');
      const teamPerf = await this.performanceService.getTeamPerformance(actor, keys.monthly);
      structuredData = { averageScore: teamPerf.averageCompanyOrTeamScore, ranking: teamPerf.employees.slice(0, 10) };
      answer =
        `**Performance Comparison (${keys.monthly}) — Average Score: ${teamPerf.averageCompanyOrTeamScore}/100:**\n` +
        teamPerf.employees
          .slice(0, 8)
          .map(
            (e, idx) =>
              `${idx + 1}. ${e.user.profile?.firstName} ${e.user.profile?.lastName} (${e.user.profile?.designation}) — **${e.score.totalScore}/100** (Tasks: ${e.score.taskCompletionRate}%, Attendance: ${e.score.attendancePercentage}%)`,
          )
          .join('\n');
    } else if (lower.includes('lead') || lower.includes('sales') || lower.includes('follow-up') || lower.includes('follow up') || lower.includes('customer')) {
      intent = 'SALES_CRM_QUERY';
      reportingPeriod = lower.includes('week') ? `Last 7 Days (${keys.weekly})` : `Active Pipeline (${todayStr})`;
      toolsInvoked.push('crm.queryLeads');
      const weekAgo = new Date(Date.now() - 7 * 86400000);
      const where: any = { deletedAt: null };
      if (actor.roleCode === RoleCode.EMPLOYEE) {
        where.assignments = { some: { userId: actor.id } };
      } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
        where.assignments = { some: { OR: [{ userId: actor.id }, { user: { profile: { managerId: actor.id } } }] } };
      }
      const leads = await this.prisma.lead.findMany({
        where,
        include: { assignments: { include: { user: { include: { profile: true } } } } },
        orderBy: { nextFollowUpDate: 'asc' },
      });
      const createdThisWeek = leads.filter((l) => l.createdAt >= weekAgo);
      const needFollowUp = leads.filter(
        (l) => l.status !== LeadStatus.WON && l.status !== LeadStatus.LOST && l.nextFollowUpDate && l.nextFollowUpDate <= new Date(Date.now() + 3 * 86400000),
      );
      const won = leads.filter((l) => l.status === LeadStatus.WON);
      const wonVal = won.reduce((s, l) => s + (l.estimatedDealValue || 0), 0);

      structuredData = {
        totalLeads: leads.length,
        generatedThisWeek: createdThisWeek.length,
        needFollowUpCount: needFollowUp.length,
        wonCount: won.length,
        wonValue: wonVal,
      };
      answer = `**Sales CRM Intelligence (${reportingPeriod}):**\n- **Total Accessible Leads:** ${leads.length} (${createdThisWeek.length} generated in last 7 days)\n- **Won Deals:** ${won.length} (₹${wonVal.toLocaleString('en-IN')})\n- **Leads Needing Follow-Up (next 72h):** ${needFollowUp.length}\n${needFollowUp
        .slice(0, 5)
        .map((l) => `  - ${l.leadCode}: ${l.customerName} (${l.companyName || 'Individual'}) — Stage: ${l.status}`)
        .join('\n')}`;
    } else if (lower.includes('performance') || lower.includes('score')) {
      intent = 'PERSONAL_PERFORMANCE';
      reportingPeriod = `Month (${keys.monthly})`;
      toolsInvoked.push('performance.getPersonalScores');
      const perf = await this.performanceService.getMyPerformance(actor.id);
      structuredData = perf;
      answer = `**Your Performance Summary (${keys.monthly}):**\n- **Monthly Score:** ${perf.monthly.totalScore}/100\n- **Weekly Score:** ${perf.weekly.totalScore}/100\n- **Daily Score:** ${perf.daily.totalScore}/100\n- **Attendance:** ${perf.monthly.attendancePercentage}%\n- **Task Completion Rate:** ${perf.monthly.taskCompletionRate}%`;
    } else if (lower.includes('summarize') || lower.includes('daily work') || lower.includes('work plan')) {
      intent = lower.includes('plan') ? 'PREPARE_WORK_PLAN' : 'WORK_SUMMARY';
      reportingPeriod = lower.includes('week') ? `Week (${keys.weekly})` : `Today (${todayStr} IST)`;
      toolsInvoked.push('tasks.myTasks', 'reports.myReports');
      const [tasks, reports] = await Promise.all([
        this.prisma.task.findMany({
          where: { deletedAt: null, assignments: { some: { userId: actor.id } } },
          orderBy: [{ priority: 'desc' }, { deadline: 'asc' }],
        }),
        this.prisma.dailyReport.findMany({
          where: { userId: actor.id, deletedAt: null },
          orderBy: { reportDate: 'desc' },
          take: 5,
        }),
      ]);
      const openTasks = tasks.filter((t) => t.status !== TaskStatus.APPROVED);
      structuredData = { openTasksCount: openTasks.length, recentReportsCount: reports.length };
      if (lower.includes('plan')) {
        answer =
          openTasks.length === 0
            ? 'You have no pending tasks. Consider reviewing upcoming customer follow-ups or submitting your daily report.'
            : `**Recommended Work Plan (${todayStr} IST):**\n` +
              openTasks
                .slice(0, 5)
                .map((t, i) => `${i + 1}. **[${t.priority}] ${t.code}: ${t.title}** (${t.progress}% done, status: ${t.status})`)
                .join('\n');
      } else {
        answer = `**Work Summary (${reportingPeriod}):**\n- **Open Assigned Tasks:** ${openTasks.length}\n- **Approved Tasks:** ${tasks.length - openTasks.length}\n- **Recent Daily Reports Logged:** ${reports.length}\n${reports[0] ? `- **Latest Report (${reports[0].reportDate.toISOString().slice(0, 10)}):** ${reports[0].workCompleted}` : ''}`;
      }
    } else {
      // Default: pending tasks & upcoming deadlines in caller's authorized scope
      intent = 'PENDING_TASKS_AND_DEADLINES';
      toolsInvoked.push('tasks.listScoped');
      const where: any = {
        deletedAt: null,
        status: { in: [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS, TaskStatus.CHANGES_REQUESTED, TaskStatus.OVERDUE] },
      };
      if (actor.roleCode === RoleCode.EMPLOYEE) {
        where.assignments = { some: { userId: actor.id } };
      } else if (actor.roleCode === RoleCode.TEAM_MANAGER && (lower.includes('team') || lower.includes('my team'))) {
        where.assignments = { some: { user: { profile: { managerId: actor.id } } } };
      } else if (!lower.includes('all')) {
        where.assignments = { some: { userId: actor.id } };
      }
      const pending = await this.prisma.task.findMany({
        where,
        orderBy: { deadline: 'asc' },
        take: 10,
      });
      structuredData = { pendingCount: pending.length, tasks: pending };
      answer =
        pending.length === 0
          ? `You have 0 pending tasks as of ${freshness}.`
          : `**Pending Tasks & Upcoming Deadlines (${pending.length}):**\n` +
            pending
              .map(
                (t) =>
                  `- **${t.code}** — ${t.title} [${t.priority} | ${t.status} | ${t.progress}%] — Due: ${formatIstDisplay(t.deadline)} IST`,
              )
              .join('\n');
    }

    // Optional external LLM synthesis grounded ONLY on structuredData if LLM_API_KEY is configured
    if (process.env.LLM_API_KEY && intent !== 'PERMISSION_DENIED' && !requiresConfirm) {
      try {
        const llmText = await this.callExternalLlm(query, actor.roleCode, reportingPeriod, freshness, structuredData);
        if (llmText) answer = llmText;
      } catch (err) {
        this.logger.warn(`External LLM fallback used: ${(err as Error).message}`);
      }
    }

    const actionLog = await this.prisma.aiActionLog.create({
      data: {
        userId: actor.id,
        conversationId: conversation.id,
        query,
        intent,
        toolsInvoked,
        requiresConfirm,
        confirmed: false,
        actionPayload: actionPayload ?? undefined,
        responseSummary: answer.slice(0, 500),
      },
    });

    const existingMessages = Array.isArray(conversation.messages) ? [...(conversation.messages as any[])] : [];
    existingMessages.push(
      { role: 'user', content: query, timestamp: new Date().toISOString() },
      {
        role: 'assistant',
        content: answer,
        intent,
        reportingPeriod,
        dataFreshness: freshness,
        toolsInvoked,
        requiresConfirm,
        actionLogId: requiresConfirm ? actionLog.id : undefined,
        pendingAction: actionPayload,
        timestamp: new Date().toISOString(),
      },
    );

    await this.prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { messages: existingMessages },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: `AI_QUERY_${intent}`,
      entityType: 'AiActionLog',
      entityId: actionLog.id,
      metadata: { toolsInvoked, requiresConfirm },
    });

    return {
      conversationId: conversation.id,
      actionLogId: actionLog.id,
      intent,
      reportingPeriod,
      dataFreshness: freshness,
      toolsInvoked,
      requiresConfirm,
      pendingAction: actionPayload,
      answer,
      data: structuredData,
    };
  }

  async confirmAction(actor: AuthUser, dto: ConfirmAiActionDto) {
    const log = await this.prisma.aiActionLog.findUnique({ where: { id: dto.actionLogId } });
    if (!log || log.userId !== actor.id) {
      throw new NotFoundException('AI pending action not found');
    }
    if (!log.requiresConfirm || log.confirmed) {
      throw new ForbiddenException('Action does not require confirmation or was already processed');
    }

    if (!dto.confirm) {
      await this.prisma.aiActionLog.update({
        where: { id: log.id },
        data: { confirmed: false, responseSummary: 'Cancelled by user' },
      });
      return { executed: false, message: 'Action cancelled.' };
    }

    const payload = log.actionPayload as any;
    let result: any = null;
    if (payload?.type === 'CREATE_TASK') {
      result = await this.tasksService.createTask(
        {
          title: payload.title,
          instructions: payload.instructions,
          priority: payload.priority,
          deadline: payload.deadline,
          assigneeIds: payload.assigneeIds,
        },
        actor,
      );
    }

    await this.prisma.aiActionLog.update({
      where: { id: log.id },
      data: { confirmed: true, responseSummary: `Confirmed & executed ${payload?.type}` },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'AI_ACTION_CONFIRMED',
      entityType: 'AiActionLog',
      entityId: log.id,
      metadata: { payload },
    });

    return { executed: true, result };
  }

  private async callExternalLlm(
    query: string,
    roleCode: RoleCode,
    reportingPeriod: string,
    freshness: string,
    data: Record<string, any>,
  ): Promise<string | null> {
    const baseUrl = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
    const model = process.env.LLM_MODEL || 'gpt-4o-mini';
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content:
              'You are TASK AI for AI7 – Control Intelligence Company. Answer ONLY using the factual JSON provided. Never invent numbers. Always state the reporting period and data freshness.',
          },
          {
            role: 'user',
            content: `Role: ${roleCode}\nReporting Period: ${reportingPeriod}\nFreshness: ${freshness}\nQuestion: ${query}\nFactual Data: ${JSON.stringify(data)}`,
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    return json?.choices?.[0]?.message?.content || null;
  }
}

import { Injectable } from '@nestjs/common';
import {
  AttendanceStatus,
  EmploymentType,
  LeadStatus,
  ReportStatus,
  RoleCode,
  TaskStatus,
} from '@prisma/client';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { getDailyDepartmentQuote } from '../common/utils/department-quotes.util';
import {
  formatIstDateString,
  formatIstDisplay,
  getIstDateOnly,
  getIstPeriodKeys,
} from '../common/utils/timezone.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  private overviewCache = new Map<string, { data: any; expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async getOverview(actor: AuthUser, forceRefresh = false) {
    const cacheKey = `${actor.roleCode}:${actor.id}`;
    if (!forceRefresh) {
      const cached = this.overviewCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data;
      }
    }
    const todayIst = getIstDateOnly();
    const keys = getIstPeriodKeys();
    const weekStart = new Date(todayIst.getTime() - 6 * 86400000);
    const todayStr = todayIst.toISOString().slice(0, 10);

    // Execute in 1 single PostgreSQL roundtrip for sub-second cross-region performance
    const isManager = actor.roleCode === RoleCode.TEAM_MANAGER;
    const isEmployee = actor.roleCode === RoleCode.EMPLOYEE;

    const rawRows = await this.prisma.$queryRaw<Array<{ payload: any }>>`
      WITH scoped_users AS (
        SELECT u.id, u.email, ep."employmentType", ep."firstName", ep."lastName", ep."employeeCode"
        FROM "users" u
        LEFT JOIN "employee_profiles" ep ON ep."userId" = u.id
        LEFT JOIN "teams" tm ON tm.id = ep."teamId"
        WHERE u."isActive" = true AND u."deletedAt" IS NULL
          AND (
            ${!isManager && !isEmployee}::boolean
            OR (${isEmployee}::boolean AND u.id = ${actor.id})
            OR (${isManager}::boolean AND (u.id = ${actor.id} OR ep."managerId" = ${actor.id} OR tm."managerId" = ${actor.id}))
          )
      ),
      att_7d AS (
        SELECT a."userId", a."attendanceDate", a.status::text AS status, a."totalWorkMinutes",
               a."checkInAt", a."checkOutAt", a."currentBreakStart"
        FROM "attendance" a
        INNER JOIN scoped_users su ON su.id = a."userId"
        WHERE a."attendanceDate" >= ${weekStart}::date AND a."attendanceDate" <= ${todayIst}::date
      ),
      scoped_tasks AS (
        SELECT DISTINCT t.id, t.status::text AS status
        FROM "tasks" t
        LEFT JOIN "task_assignments" ta ON ta."taskId" = t.id
        LEFT JOIN scoped_users su ON su.id = ta."userId"
        WHERE t."deletedAt" IS NULL
          AND (
            ${!isManager && !isEmployee}::boolean
            OR (${isEmployee}::boolean AND ta."userId" = ${actor.id})
            OR (${isManager}::boolean AND (t."createdById" = ${actor.id} OR su.id IS NOT NULL))
          )
      ),
      scoped_leads AS (
        SELECT DISTINCT l.id, l.status::text AS status, l."estimatedDealValue"
        FROM "leads" l
        LEFT JOIN "lead_assignments" la ON la."leadId" = l.id
        LEFT JOIN scoped_users su ON su.id = la."userId"
        WHERE l."deletedAt" IS NULL
          AND (
            ${!isManager && !isEmployee}::boolean
            OR (${isEmployee}::boolean AND la."userId" = ${actor.id})
            OR (${isManager}::boolean AND su.id IS NOT NULL)
          )
      ),
      perf_scores AS (
        SELECT ps."userId", ps."totalScore", ps."taskCompletionRate", ps."attendancePercentage",
               su.email, su."firstName", su."lastName", su."employeeCode"
        FROM "performance_scores" ps
        INNER JOIN scoped_users su ON su.id = ps."userId"
        WHERE ps."periodType" = 'MONTHLY' AND ps."periodKey" = ${keys.monthly}
        ORDER BY ps."totalScore" DESC
        LIMIT 15
      ),
      reports_7d AS (
        SELECT r."reportDate", r.status::text AS status
        FROM "daily_reports" r
        INNER JOIN scoped_users su ON su.id = r."userId"
        WHERE r."deletedAt" IS NULL
          AND r."reportDate" >= ${weekStart}::date AND r."reportDate" <= ${todayIst}::date
      )
      SELECT json_build_object(
        'users', COALESCE((SELECT json_agg(su) FROM scoped_users su), '[]'::json),
        'att', COALESCE((SELECT json_agg(a) FROM att_7d a), '[]'::json),
        'tasks', COALESCE((SELECT json_agg(t) FROM scoped_tasks t), '[]'::json),
        'leads', COALESCE((SELECT json_agg(l) FROM scoped_leads l), '[]'::json),
        'scores', COALESCE((SELECT json_agg(p) FROM perf_scores p), '[]'::json),
        'reports', COALESCE((SELECT json_agg(r) FROM reports_7d r), '[]'::json),
        'unread', (SELECT count(*)::int FROM "notifications" n WHERE n."userId" = ${actor.id} AND n."isRead" = false),
        'myDept', (
          SELECT json_build_object('code', d.code, 'name', d.name)
          FROM "employee_profiles" ep
          INNER JOIN "departments" d ON d.id = ep."departmentId"
          WHERE ep."userId" = ${actor.id}
          LIMIT 1
        )
      ) AS payload
    `;

    const payload = rawRows[0]?.payload || {};
    const users: any[] = payload.users || [];
    const recentAttendance: any[] = payload.att || [];
    const tasks: any[] = payload.tasks || [];
    const leads: any[] = payload.leads || [];
    const monthlyScores: any[] = payload.scores || [];
    const recentReports: any[] = payload.reports || [];
    const unreadNotificationsCount: number = payload.unread || 0;
    const myDept = payload.myDept || null;
    const dateIstStr = formatIstDateString();
    const dailyQuote = getDailyDepartmentQuote(myDept?.code, myDept?.name, dateIstStr);

    const todayAttendance = recentAttendance.filter(
      (a) => String(a.attendanceDate).slice(0, 10) === todayStr,
    );
    const myTodayAttendance = todayAttendance.find((a) => a.userId === actor.id) || null;

    const totalEmployees = users.filter((u) => u.employmentType !== EmploymentType.INTERN).length;
    const totalInterns = users.filter((u) => u.employmentType === EmploymentType.INTERN).length;

    const presentEmployees = todayAttendance.filter(
      (a) =>
        a.status === AttendanceStatus.PRESENT ||
        a.status === AttendanceStatus.LATE ||
        a.status === AttendanceStatus.HALF_DAY,
    ).length;
    const lateArrivals = todayAttendance.filter((a) => a.status === AttendanceStatus.LATE).length;
    const onLeaveToday = todayAttendance.filter((a) => a.status === AttendanceStatus.ON_LEAVE).length;
    const absentEmployees = Math.max(0, users.length - presentEmployees - onLeaveToday);

    const activeTasks = tasks.filter((t) =>
      [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS, TaskStatus.CHANGES_REQUESTED].includes(t.status as any),
    ).length;
    const completedTasks = tasks.filter((t) => t.status === TaskStatus.APPROVED).length;
    const pendingTasks = tasks.filter((t) =>
      [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.SUBMITTED].includes(t.status as any),
    ).length;
    const overdueTasks = tasks.filter((t) => t.status === TaskStatus.OVERDUE).length;

    const activeSalesLeads = leads.filter(
      (l) => l.status !== LeadStatus.WON && l.status !== LeadStatus.LOST,
    ).length;
    const convertedLeads = leads.filter((l) => l.status === LeadStatus.WON).length;

    const teamPerformance =
      monthlyScores.length > 0
        ? Number((monthlyScores.reduce((s, m) => s + Number(m.totalScore || 0), 0) / monthlyScores.length).toFixed(1))
        : 0;

    const attendanceTrends: Array<{ date: string; present: number; late: number; absent: number }> = [];
    const monthlyProductivity: Array<{ date: string; workHours: number; reportsSubmitted: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(todayIst.getTime() - i * 86400000);
      const dateStr = d.toISOString().slice(0, 10);
      const dayAtt = recentAttendance.filter((a) => String(a.attendanceDate).slice(0, 10) === dateStr);
      const present = dayAtt.filter((a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.HALF_DAY).length;
      const late = dayAtt.filter((a) => a.status === AttendanceStatus.LATE).length;
      attendanceTrends.push({
        date: dateStr,
        present: present + late,
        late,
        absent: Math.max(0, users.length - (present + late)),
      });

      const dayReports = recentReports.filter(
        (r) =>
          String(r.reportDate).slice(0, 10) === dateStr &&
          (r.status === ReportStatus.SUBMITTED || r.status === ReportStatus.APPROVED),
      ).length;
      const workHours = Number(
        (dayAtt.reduce((s, a) => s + Number(a.totalWorkMinutes || 0), 0) / 60).toFixed(1),
      );
      monthlyProductivity.push({ date: dateStr, workHours, reportsSubmitted: dayReports });
    }

    const taskCompletionTrends = Object.values(TaskStatus).map((status) => ({
      status,
      count: tasks.filter((t) => t.status === status).length,
    }));

    const salesLeadPipeline = Object.values(LeadStatus).map((stage) => {
      const subset = leads.filter((l) => l.status === stage);
      return {
        stage,
        count: subset.length,
        value: subset.reduce((s, l) => s + Number(l.estimatedDealValue || 0), 0),
      };
    });

    const employeePerformance = monthlyScores.slice(0, 10).map((s) => ({
      userId: s.userId,
      name: s.firstName ? `${s.firstName} ${s.lastName}` : s.email,
      employeeCode: s.employeeCode || '',
      score: Number(s.totalScore || 0),
      taskCompletionRate: Number(s.taskCompletionRate || 0),
      attendancePercentage: Number(s.attendancePercentage || 0),
    }));

    const result = {
      dateIst: dateIstStr,
      generatedAtIst: formatIstDisplay(),
      unreadNotificationsCount,
      dailyQuote,
      myTodayAttendance,
      kpis: {
        totalEmployees,
        totalInterns,
        totalHeadcount: users.length,
        presentEmployees,
        absentEmployees,
        lateArrivals,
        onLeaveToday,
        activeTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        activeSalesLeads,
        convertedLeads,
        teamPerformance,
      },
      charts: {
        attendanceTrends,
        taskCompletionTrends,
        employeePerformance,
        salesLeadPipeline,
        monthlyProductivity,
      },
    };
    this.overviewCache.set(cacheKey, { data: result, expiresAt: Date.now() + 30_000 });
    return result;
  }

  async getMobileHome(actor: AuthUser) {
    const todayIst = getIstDateOnly();
    const now = new Date();

    const [user, todayAttendance, myTasks, todayReport, upcomingFollowUps, unreadNotifications] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: actor.id },
          include: { role: true, profile: { include: { department: true } } },
        }),
        this.prisma.attendance.findUnique({
          where: { userId_attendanceDate: { userId: actor.id, attendanceDate: todayIst } },
        }),
        this.prisma.task.findMany({
          where: { deletedAt: null, assignments: { some: { userId: actor.id } } },
          orderBy: { deadline: 'asc' },
          include: {
            createdBy: { select: { id: true, profile: { select: { firstName: true, lastName: true } } } },
          },
        }),
        this.prisma.dailyReport.findUnique({
          where: { userId_reportDate: { userId: actor.id, reportDate: todayIst } },
        }),
        this.prisma.lead.findMany({
          where: {
            deletedAt: null,
            assignments: { some: { userId: actor.id } },
            status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
            nextFollowUpDate: { lte: new Date(now.getTime() + 7 * 86400000) },
          },
          orderBy: { nextFollowUpDate: 'asc' },
          take: 5,
        }),
        this.prisma.notification.count({ where: { userId: actor.id, isRead: false } }),
      ]);

    const pendingTasks = myTasks.filter((t) =>
      [TaskStatus.NEW, TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS, TaskStatus.CHANGES_REQUESTED, TaskStatus.OVERDUE].includes(t.status as any),
    );
    const completedTasks = myTasks.filter((t) => t.status === TaskStatus.APPROVED || t.status === TaskStatus.SUBMITTED);

    const todayDateIst = formatIstDateString();
    const dailyQuote = getDailyDepartmentQuote(
      user?.profile?.department?.code,
      user?.profile?.department?.name,
      todayDateIst,
    );

    return {
      todayIst: todayDateIst,
      todayDisplayIst: formatIstDisplay(),
      dailyQuote,
      employee: {
        id: user?.id,
        name: user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : user?.email,
        designation: user?.profile?.designation,
        departmentName: user?.profile?.department?.name || null,
        departmentCode: user?.profile?.department?.code || null,
        photoUrl: user?.profile?.photoUrl,
        roleCode: user?.role.code,
      },
      attendance: {
        status: todayAttendance?.status || 'NOT_CHECKED_IN',
        checkInAt: todayAttendance?.checkInAt || null,
        checkOutAt: todayAttendance?.checkOutAt || null,
        onBreak: Boolean(todayAttendance?.currentBreakStart),
      },
      tasksSummary: {
        total: myTasks.length,
        pendingCount: pendingTasks.length,
        completedCount: completedTasks.length,
        todaysTasks: pendingTasks.slice(0, 5),
      },
      dailyReportReminder: {
        submittedToday: todayReport?.status === ReportStatus.SUBMITTED || todayReport?.status === ReportStatus.APPROVED,
        status: todayReport?.status || 'NOT_STARTED',
      },
      upcomingFollowUps,
      unreadNotificationsCount: unreadNotifications,
    };
  }
}

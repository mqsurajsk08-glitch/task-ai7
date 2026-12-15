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

    // Scope filter for TEAM_MANAGER vs SUPER_ADMIN/HR_ADMIN
    const employeeWhere: any = { isActive: true, deletedAt: null };
    const taskWhere: any = { deletedAt: null };
    const leadWhere: any = { deletedAt: null };

    if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      employeeWhere.OR = [
        { id: actor.id },
        { profile: { managerId: actor.id } },
        { profile: { team: { managerId: actor.id } } },
      ];
      taskWhere.OR = [
        { createdById: actor.id },
        { assignments: { some: { userId: actor.id } } },
        { assignments: { some: { user: { profile: { managerId: actor.id } } } } },
      ];
      leadWhere.assignments = {
        some: { OR: [{ userId: actor.id }, { user: { profile: { managerId: actor.id } } }] },
      };
    } else if (actor.roleCode === RoleCode.EMPLOYEE) {
      employeeWhere.id = actor.id;
      taskWhere.assignments = { some: { userId: actor.id } };
      leadWhere.assignments = { some: { userId: actor.id } };
    }

    const [users, recentAttendance, tasks, leads, monthlyScores, recentReports, unreadNotificationsCount] =
      await Promise.all([
        this.prisma.user.findMany({
          where: employeeWhere,
          select: {
            id: true,
            email: true,
            profile: { select: { employmentType: true, firstName: true, lastName: true, employeeCode: true } },
          },
        }),
        this.prisma.attendance.findMany({
          where: {
            attendanceDate: { gte: new Date(todayIst.getTime() - 6 * 86400000), lte: todayIst },
            user: employeeWhere,
          },
          select: {
            userId: true,
            attendanceDate: true,
            status: true,
            totalWorkMinutes: true,
            checkInAt: true,
            checkOutAt: true,
            currentBreakStart: true,
          },
        }),
        this.prisma.task.findMany({
          where: taskWhere,
          select: { status: true },
        }),
        this.prisma.lead.findMany({
          where: leadWhere,
          select: { status: true, estimatedDealValue: true },
        }),
        this.prisma.performanceScore.findMany({
          where: {
            periodType: 'MONTHLY',
            periodKey: keys.monthly,
            user: employeeWhere,
          },
          select: {
            userId: true,
            totalScore: true,
            taskCompletionRate: true,
            attendancePercentage: true,
            user: {
              select: {
                id: true,
                email: true,
                profile: { select: { firstName: true, lastName: true, employeeCode: true } },
              },
            },
          },
          orderBy: { totalScore: 'desc' },
          take: 15,
        }),
        this.prisma.dailyReport.findMany({
          where: {
            deletedAt: null,
            reportDate: { gte: new Date(todayIst.getTime() - 6 * 86400000), lte: todayIst },
            user: employeeWhere,
          },
          select: { reportDate: true, status: true },
        }),
        this.prisma.notification.count({
          where: { userId: actor.id, isRead: false },
        }),
      ]);

    const todayStr = todayIst.toISOString().slice(0, 10);
    const todayAttendance = recentAttendance.filter(
      (a) => a.attendanceDate.toISOString().slice(0, 10) === todayStr,
    );
    const myTodayAttendance = todayAttendance.find((a) => a.userId === actor.id) || null;

    const totalEmployees = users.filter((u) => u.profile?.employmentType !== EmploymentType.INTERN).length;
    const totalInterns = users.filter((u) => u.profile?.employmentType === EmploymentType.INTERN).length;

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
        ? Number((monthlyScores.reduce((s, m) => s + m.totalScore, 0) / monthlyScores.length).toFixed(1))
        : 0;

    // 7-day attendance and productivity trend
    const attendanceTrends: Array<{ date: string; present: number; late: number; absent: number }> = [];
    const monthlyProductivity: Array<{ date: string; workHours: number; reportsSubmitted: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(todayIst.getTime() - i * 86400000);
      const dateStr = d.toISOString().slice(0, 10);
      const dayAtt = recentAttendance.filter((a) => a.attendanceDate.toISOString().slice(0, 10) === dateStr);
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
          r.reportDate.toISOString().slice(0, 10) === dateStr &&
          (r.status === ReportStatus.SUBMITTED || r.status === ReportStatus.APPROVED),
      ).length;
      const workHours = Number(
        (dayAtt.reduce((s, a) => s + a.totalWorkMinutes, 0) / 60).toFixed(1),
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
        value: subset.reduce((s, l) => s + (l.estimatedDealValue || 0), 0),
      };
    });

    const employeePerformance = monthlyScores.slice(0, 10).map((s) => ({
      userId: s.userId,
      name: s.user.profile ? `${s.user.profile.firstName} ${s.user.profile.lastName}` : s.user.email,
      employeeCode: s.user.profile?.employeeCode || '',
      score: s.totalScore,
      taskCompletionRate: s.taskCompletionRate,
      attendancePercentage: s.attendancePercentage,
    }));

    const result = {
      dateIst: formatIstDateString(),
      generatedAtIst: formatIstDisplay(),
      unreadNotificationsCount,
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

    return {
      todayIst: formatIstDateString(),
      todayDisplayIst: formatIstDisplay(),
      employee: {
        id: user?.id,
        name: user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : user?.email,
        designation: user?.profile?.designation,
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

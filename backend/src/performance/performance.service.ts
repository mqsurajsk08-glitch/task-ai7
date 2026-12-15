import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AttendanceStatus, LeadStatus, ReportStatus, RoleCode, TaskStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { getIstPeriodKeys } from '../common/utils/timezone.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePerformanceReviewDto, UpsertPerformanceConfigDto } from './performance.dto';

@Injectable()
export class PerformanceService {
  private teamPerfCache = new Map<string, { data: any; expiresAt: number }>();
  private myPerfCache = new Map<string, { data: any; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listConfigurations() {
    return this.prisma.performanceConfiguration.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async upsertConfiguration(dto: UpsertPerformanceConfigDto, actor: AuthUser) {
    const sum =
      dto.taskCompletionWeight +
      dto.attendanceWeight +
      dto.dailyReportingWeight +
      dto.productivityTargetsWeight +
      dto.managerEvaluationWeight +
      dto.businessContributionWeight;
    if (sum !== 100) {
      throw new BadRequestException(`Scoring weights must total 100% (currently ${sum}%)`);
    }

    const config = await this.prisma.performanceConfiguration.upsert({
      where: { name: dto.name },
      update: {
        roleCode: dto.roleCode ?? null,
        employmentType: dto.employmentType ?? null,
        taskCompletionWeight: dto.taskCompletionWeight,
        attendanceWeight: dto.attendanceWeight,
        dailyReportingWeight: dto.dailyReportingWeight,
        productivityTargetsWeight: dto.productivityTargetsWeight,
        managerEvaluationWeight: dto.managerEvaluationWeight,
        businessContributionWeight: dto.businessContributionWeight,
        isDefault: Boolean(dto.isDefault),
      },
      create: {
        name: dto.name,
        roleCode: dto.roleCode ?? null,
        employmentType: dto.employmentType ?? null,
        taskCompletionWeight: dto.taskCompletionWeight,
        attendanceWeight: dto.attendanceWeight,
        dailyReportingWeight: dto.dailyReportingWeight,
        productivityTargetsWeight: dto.productivityTargetsWeight,
        managerEvaluationWeight: dto.managerEvaluationWeight,
        businessContributionWeight: dto.businessContributionWeight,
        isDefault: Boolean(dto.isDefault),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'PERFORMANCE_CONFIG_SAVED',
      entityType: 'PerformanceConfiguration',
      entityId: config.id,
      metadata: dto,
    });
    return config;
  }

  private async resolveConfigForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, profile: true },
    });
    const configs = await this.prisma.performanceConfiguration.findMany();
    return (
      configs.find((c) => c.employmentType && c.employmentType === user?.profile?.employmentType) ||
      configs.find((c) => c.roleCode && c.roleCode === user?.role.code) ||
      configs.find((c) => c.isDefault) || {
        taskCompletionWeight: 30,
        attendanceWeight: 15,
        dailyReportingWeight: 10,
        productivityTargetsWeight: 20,
        managerEvaluationWeight: 15,
        businessContributionWeight: 10,
      }
    );
  }

  private getPeriodRange(periodType: 'DAILY' | 'WEEKLY' | 'MONTHLY', periodKey: string): { start: Date; end: Date; expectedWorkDays: number } {
    const now = new Date();
    if (periodType === 'DAILY') {
      const [y, m, d] = periodKey.split('-').map(Number);
      const start = new Date(Date.UTC(y, m - 1, d));
      const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
      return { start, end, expectedWorkDays: 1 };
    }
    if (periodType === 'WEEKLY') {
      const end = new Date(now);
      const start = new Date(now.getTime() - 6 * 86400000);
      return { start, end, expectedWorkDays: 5 };
    }
    const [y, m] = periodKey.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
    return { start, end, expectedWorkDays: 22 };
  }

  async calculateUserScore(userId: string, periodType: 'DAILY' | 'WEEKLY' | 'MONTHLY', periodKey: string) {
    const { start, end, expectedWorkDays } = this.getPeriodRange(periodType, periodKey);
    const config = await this.resolveConfigForUser(userId);
    const monthKey = periodKey.slice(0, 7);

    const [assignments, attendance, reports, review, wonLeads] = await Promise.all([
      this.prisma.taskAssignment.findMany({
        where: { userId, task: { deletedAt: null } },
        include: { task: true },
      }),
      this.prisma.attendance.findMany({
        where: { userId, attendanceDate: { gte: start, lte: end } },
      }),
      this.prisma.dailyReport.findMany({
        where: {
          userId,
          deletedAt: null,
          reportDate: { gte: start, lte: end },
          status: { in: [ReportStatus.SUBMITTED, ReportStatus.APPROVED] },
        },
      }),
      this.prisma.performanceReview.findUnique({
        where: { userId_periodKey: { userId, periodKey: monthKey } },
      }),
      this.prisma.lead.count({
        where: {
          deletedAt: null,
          status: LeadStatus.WON,
          assignments: { some: { userId } },
          updatedAt: { gte: start, lte: end },
        },
      }),
    ]);

    // 1. Task completion and quality (0..100)
    const tasks = assignments.map((a) => a.task);
    let taskCompletionRate = 0;
    let taskScore = 70; // baseline if no tasks assigned in window
    if (tasks.length > 0) {
      const approved = tasks.filter((t) => t.status === TaskStatus.APPROVED).length;
      const submitted = tasks.filter((t) => t.status === TaskStatus.SUBMITTED).length;
      const overdue = tasks.filter((t) => t.status === TaskStatus.OVERDUE).length;
      const avgProgress = tasks.reduce((s, t) => s + t.progress, 0) / tasks.length;
      const rated = tasks.filter((t) => t.qualityRating != null);
      const avgQuality = rated.length > 0 ? (rated.reduce((s, t) => s + (t.qualityRating || 0), 0) / rated.length) * 20 : 80;
      taskCompletionRate = Number((((approved + submitted) / tasks.length) * 100).toFixed(1));
      taskScore = Math.max(0, Math.min(100, avgProgress * 0.5 + avgQuality * 0.5 - overdue * 10));
    }

    // 2. Attendance (0..100)
    const presentCount = attendance.filter(
      (a) => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE || a.status === AttendanceStatus.HALF_DAY,
    ).length;
    const lateCount = attendance.filter((a) => a.status === AttendanceStatus.LATE).length;
    const denominator = Math.max(1, Math.min(expectedWorkDays, attendance.length || 1));
    const attendancePercentage = attendance.length > 0 ? Math.min(100, (presentCount / denominator) * 100) : 0;
    const attendanceScore = Math.max(0, Math.min(100, attendancePercentage - lateCount * 5));

    // 3. Daily reporting (0..100)
    const reportDenominator = Math.max(1, presentCount || 1);
    const dailyReportingScore = Math.min(100, (reports.length / reportDenominator) * 100);

    // 4. Productivity & targets (0..100)
    const totalWorkHours = attendance.reduce((s, a) => s + a.totalWorkMinutes, 0) / 60;
    const avgDailyHours = presentCount > 0 ? totalWorkHours / presentCount : 0;
    const hourScore = Math.min(100, (avgDailyHours / 8) * 100);
    const productivityTargetsScore = review?.targetProgress ?? Math.round((taskScore * 0.6 + hourScore * 0.4) * 10) / 10;

    // 5. Manager evaluation (0..100)
    const managerEvaluationScore = review?.managerRating ?? 75;

    // 6. Business contribution (0..100)
    const businessContributionScore = review?.businessContributionScore ?? Math.min(100, 60 + wonLeads * 20);

    const totalScore = Number(
      (
        (taskScore * config.taskCompletionWeight +
          attendanceScore * config.attendanceWeight +
          dailyReportingScore * config.dailyReportingWeight +
          productivityTargetsScore * config.productivityTargetsWeight +
          managerEvaluationScore * config.managerEvaluationWeight +
          businessContributionScore * config.businessContributionWeight) /
        100
      ).toFixed(2),
    );

    return this.prisma.performanceScore.upsert({
      where: { userId_periodType_periodKey: { userId, periodType, periodKey } },
      update: {
        taskCompletionScore: Number(taskScore.toFixed(2)),
        attendanceScore: Number(attendanceScore.toFixed(2)),
        dailyReportingScore: Number(dailyReportingScore.toFixed(2)),
        productivityTargetsScore: Number(productivityTargetsScore.toFixed(2)),
        managerEvaluationScore: Number(managerEvaluationScore.toFixed(2)),
        businessContributionScore: Number(businessContributionScore.toFixed(2)),
        totalScore,
        attendancePercentage: Number(attendancePercentage.toFixed(1)),
        taskCompletionRate,
        calculatedAt: new Date(),
      },
      create: {
        userId,
        periodType,
        periodKey,
        taskCompletionScore: Number(taskScore.toFixed(2)),
        attendanceScore: Number(attendanceScore.toFixed(2)),
        dailyReportingScore: Number(dailyReportingScore.toFixed(2)),
        productivityTargetsScore: Number(productivityTargetsScore.toFixed(2)),
        managerEvaluationScore: Number(managerEvaluationScore.toFixed(2)),
        businessContributionScore: Number(businessContributionScore.toFixed(2)),
        totalScore,
        attendancePercentage: Number(attendancePercentage.toFixed(1)),
        taskCompletionRate,
      },
    });
  }

  async getMyPerformance(userId: string) {
    const cached = this.myPerfCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const keys = getIstPeriodKeys();
    const [daily, weekly, monthly, latestReview, config] = await Promise.all([
      this.calculateUserScore(userId, 'DAILY', keys.daily),
      this.calculateUserScore(userId, 'WEEKLY', keys.weekly),
      this.calculateUserScore(userId, 'MONTHLY', keys.monthly),
      this.prisma.performanceReview.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          reviewer: { select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } },
        },
      }),
      this.resolveConfigForUser(userId),
    ]);

    const res = {
      periodKeys: keys,
      daily,
      weekly,
      monthly,
      latestReview,
      weights: config,
    };
    this.myPerfCache.set(userId, { data: res, expiresAt: Date.now() + 60_000 });
    return res;
  }

  async getTeamPerformance(actor: AuthUser, month?: string) {
    const keys = getIstPeriodKeys();
    const periodKey = month || keys.monthly;
    const cacheKey = `${actor.roleCode}:${actor.id}:${periodKey}`;
    const cached = this.teamPerfCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const userWhere: any = { isActive: true, deletedAt: null };
    if (actor.roleCode === RoleCode.EMPLOYEE) {
      userWhere.id = actor.id;
    } else if (actor.roleCode === RoleCode.TEAM_MANAGER) {
      userWhere.OR = [
        { id: actor.id },
        { profile: { managerId: actor.id } },
        { profile: { team: { managerId: actor.id } } },
      ];
    }

    const users = await this.prisma.user.findMany({
      where: userWhere,
      include: {
        role: true,
        profile: { include: { department: true } },
      },
    });

    const userIds = users.map((u) => u.id);
    const [existingScores, existingReviews] = await Promise.all([
      this.prisma.performanceScore.findMany({
        where: { userId: { in: userIds }, periodType: 'MONTHLY', periodKey },
      }),
      this.prisma.performanceReview.findMany({
        where: { userId: { in: userIds }, periodKey },
      }),
    ]);

    const scoreMap = new Map(existingScores.map((s) => [s.userId, s]));
    const reviewMap = new Map(existingReviews.map((r) => [r.userId, r]));

    const results = await Promise.all(
      users.map(async (u) => {
        const score = scoreMap.get(u.id) ?? (await this.calculateUserScore(u.id, 'MONTHLY', periodKey));
        const review = reviewMap.get(u.id) || null;
        return {
          user: {
            id: u.id,
            email: u.email,
            roleCode: u.role.code,
            profile: u.profile,
          },
          score,
          review,
        };
      }),
    );

    results.sort((a, b) => b.score.totalScore - a.score.totalScore);
    const avgScore =
      results.length > 0
        ? Number((results.reduce((s, r) => s + r.score.totalScore, 0) / results.length).toFixed(2))
        : 0;

    const result = { periodKey, averageCompanyOrTeamScore: avgScore, employees: results };
    this.teamPerfCache.set(cacheKey, { data: result, expiresAt: Date.now() + 60_000 });
    return result;
  }

  async submitReview(dto: CreatePerformanceReviewDto, actor: AuthUser) {
    this.teamPerfCache.clear();
    this.myPerfCache.delete(dto.userId);
    if (dto.userId === actor.id && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot evaluate yourself');
    }

    const review = await this.prisma.performanceReview.upsert({
      where: { userId_periodKey: { userId: dto.userId, periodKey: dto.periodKey } },
      update: {
        reviewerId: actor.id,
        managerRating: dto.managerRating,
        businessContributionScore: dto.businessContributionScore ?? 75,
        targetProgress: dto.targetProgress ?? 75,
        qualityFeedback: dto.qualityFeedback,
        managerComments: dto.managerComments,
      },
      create: {
        userId: dto.userId,
        reviewerId: actor.id,
        periodKey: dto.periodKey,
        managerRating: dto.managerRating,
        businessContributionScore: dto.businessContributionScore ?? 75,
        targetProgress: dto.targetProgress ?? 75,
        qualityFeedback: dto.qualityFeedback,
        managerComments: dto.managerComments,
      },
    });

    await this.calculateUserScore(dto.userId, 'MONTHLY', dto.periodKey);

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleCode,
      action: 'PERFORMANCE_REVIEW_SUBMITTED',
      entityType: 'PerformanceReview',
      entityId: review.id,
      metadata: { targetUserId: dto.userId, periodKey: dto.periodKey, rating: dto.managerRating },
    });

    return review;
  }
}

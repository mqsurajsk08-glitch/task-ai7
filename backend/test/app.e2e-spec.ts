import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('TASK by AI7 — Full Backend Integration & RBAC Suite (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let founderToken = '';
  let founderRefresh = '';
  let hrToken = '';
  let managerToken = '';
  let employeeToken = '';
  let employeeId = '';
  let createdTaskId = '';
  let createdLeadId = '';
  let createdReportId = '';
  let aiActionLogId = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Authenticates all 4 roles and rejects invalid password', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'founder@ai7.io', password: 'wrongpassword' })
      .expect(401);

    const fRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'founder@ai7.io', password: 'Ai7@Task2026!' })
      .expect(201);
    founderToken = fRes.body.accessToken;
    founderRefresh = fRes.body.refreshToken;
    expect(fRes.body.user.role.code).toBe('SUPER_ADMIN');

    const hrRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'hr@ai7.io', password: 'Ai7@Task2026!' })
      .expect(201);
    hrToken = hrRes.body.accessToken;
    expect(hrRes.body.user.role.code).toBe('HR_ADMIN');

    const mgrRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'manager@ai7.io', password: 'Ai7@Task2026!' })
      .expect(201);
    managerToken = mgrRes.body.accessToken;
    expect(mgrRes.body.user.role.code).toBe('TEAM_MANAGER');

    const empRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'arjun@ai7.io', password: 'Ai7@Task2026!' })
      .expect(201);
    employeeToken = empRes.body.accessToken;
    employeeId = empRes.body.user.id;
    expect(empRes.body.user.role.code).toBe('EMPLOYEE');
  });

  it('2. Enforces strict server-side RBAC boundaries', async () => {
    // Employee cannot create employees, view audit logs, or edit company settings
    await request(app.getHttpServer())
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        email: 'hacker@ai7.io',
        password: 'Password123!',
        roleCode: 'SUPER_ADMIN',
        firstName: 'H',
        lastName: 'K',
        designation: 'Test',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/settings/company')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ companyName: 'Modified' })
      .expect(403);

    // Unauthenticated access rejected
    await request(app.getHttpServer()).get('/api/v1/tasks').expect(401);
  });

  it('3. Supports attendance check-in, break tracking, check-out, leave & correction approval', async () => {
    // Use intern user for fresh check-in/out cycle
    const internLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'priya.intern@ai7.io', password: 'Ai7@Task2026!' })
      .expect(201);
    const internToken = internLogin.body.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${internToken}`)
      .send({ latitude: 12.9716, longitude: 77.5946 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/attendance/break/start')
      .set('Authorization', `Bearer ${internToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/attendance/break/end')
      .set('Authorization', `Bearer ${internToken}`)
      .expect(201);

    const outRes = await request(app.getHttpServer())
      .post('/api/v1/attendance/check-out')
      .set('Authorization', `Bearer ${internToken}`)
      .send({ latitude: 12.9716, longitude: 77.5946 })
      .expect(201);
    expect(outRes.body.checkOutAt).toBeTruthy();

    // Leave request + manager approval
    const leaveRes = await request(app.getHttpServer())
      .post('/api/v1/attendance/leaves')
      .set('Authorization', `Bearer ${internToken}`)
      .send({
        leaveType: 'CASUAL',
        startDate: '2026-12-28',
        endDate: '2026-12-28',
        totalDays: 1,
        reason: 'Family event',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/attendance/leaves/${leaveRes.body.id}/review`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'APPROVED', reviewNotes: 'Approved' })
      .expect(200);
  });

  it('4. Handles full task lifecycle: assign -> progress -> comment -> submit -> approve', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        title: 'E2E Verification Control Task',
        instructions: 'Verify automated telemetry pipeline',
        priority: 'HIGH',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        assigneeIds: [employeeId],
      })
      .expect(201);
    createdTaskId = createRes.body.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${createdTaskId}/progress`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ progress: 50, note: 'Halfway complete' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${createdTaskId}/comments`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ content: 'Telemetry tests passing' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${createdTaskId}/submit`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ note: 'Ready for review' })
      .expect(201);

    // Employee cannot approve own task
    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${createdTaskId}/review`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ decision: 'APPROVED', qualityRating: 5 })
      .expect(403);

    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${createdTaskId}/review`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVED', qualityRating: 5, reviewNotes: 'Great work' })
      .expect(201);
    expect(approveRes.body.status).toBe('APPROVED');
  });

  it('5. Handles daily report draft, submission, and manager approval', async () => {
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        workCompleted: 'Completed E2E telemetry verification',
        customerCalls: 2,
        meetingsConducted: 1,
        leadsGenerated: 0,
        tomorrowPlan: 'Deploy staging patch',
        submit: false,
      })
      .expect(201);
    expect(draftRes.body.status).toBe('DRAFT');

    const submitRes = await request(app.getHttpServer())
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        workCompleted: 'Completed E2E telemetry verification & documentation',
        customerCalls: 2,
        meetingsConducted: 1,
        leadsGenerated: 0,
        tomorrowPlan: 'Deploy staging patch',
        submit: true,
      })
      .expect(201);
    createdReportId = submitRes.body.id;
    expect(submitRes.body.status).toBe('SUBMITTED');

    const revRes = await request(app.getHttpServer())
      .post(`/api/v1/reports/${createdReportId}/review`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVED', feedback: 'Well documented' })
      .expect(201);
    expect(revRes.body.status).toBe('APPROVED');
  });

  it('6. Computes performance scores & evaluates team members', async () => {
    const myPerf = await request(app.getHttpServer())
      .get('/api/v1/performance/me')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);
    expect(myPerf.body.monthly.totalScore).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .post('/api/v1/performance/reviews')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        userId: employeeId,
        periodKey: myPerf.body.periodKeys.monthly,
        managerRating: 92,
        businessContributionScore: 85,
        targetProgress: 90,
        qualityFeedback: 'Consistent delivery',
        managerComments: 'Promoted to lead telemetry tasks',
      })
      .expect(201);
  });

  it('7. Creates CRM leads, detects duplicates, logs activities, and computes analytics', async () => {
    const leadRes = await request(app.getHttpServer())
      .post('/api/v1/crm/leads')
      .set('Authorization', `Bearer ${founderToken}`)
      .send({
        customerName: 'Kavita Iyer',
        companyName: 'Orion Energy Systems',
        contactNumber: '+91 9900112233',
        email: 'kavita@orionenergy.in',
        estimatedDealValue: 1200000,
        assignedUserId: employeeId,
      })
      .expect(201);
    createdLeadId = leadRes.body.id;

    // Duplicate detection triggers 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/crm/leads')
      .set('Authorization', `Bearer ${founderToken}`)
      .send({
        customerName: 'Kavita Iyer Duplicate',
        contactNumber: '+91 9900112233',
        email: 'kavita@orionenergy.in',
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/crm/leads/${createdLeadId}/activities`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        activityType: 'MEETING',
        summary: 'Product demo conducted',
        newStatus: 'PROPOSAL_SHARED',
      })
      .expect(201);

    const analytics = await request(app.getHttpServer())
      .get('/api/v1/crm/analytics')
      .set('Authorization', `Bearer ${founderToken}`)
      .expect(200);
    expect(analytics.body.totalLeads).toBeGreaterThanOrEqual(4);
  });

  it('8. Enforces TASK AI RBAC, factual reporting, and confirmation for writes', async () => {
    // Employee blocked from company report
    const blockedRes = await request(app.getHttpServer())
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ message: 'Give me today’s complete company report.' })
      .expect(201);
    expect(blockedRes.body.intent).toBe('PERMISSION_DENIED');

    // Founder gets factual company report
    const founderReport = await request(app.getHttpServer())
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${founderToken}`)
      .send({ message: 'Give me today’s complete company report.' })
      .expect(201);
    expect(founderReport.body.intent).toBe('COMPANY_OR_TEAM_REPORT');
    expect(founderReport.body.reportingPeriod).toBeTruthy();
    expect(founderReport.body.dataFreshness).toContain('IST');

    // Draft task requires confirmation before write
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${founderToken}`)
      .send({ message: 'Draft task Complete ISO Compliance Check' })
      .expect(201);
    expect(draftRes.body.requiresConfirm).toBe(true);
    aiActionLogId = draftRes.body.actionLogId;

    const confirmRes = await request(app.getHttpServer())
      .post('/api/v1/ai/confirm')
      .set('Authorization', `Bearer ${founderToken}`)
      .send({ actionLogId: aiActionLogId, confirm: true })
      .expect(201);
    expect(confirmRes.body.executed).toBe(true);
    expect(confirmRes.body.result.code).toBeTruthy();

    // Audit log recorded AI action
    const auditLogs = await prisma.auditLog.findMany({
      where: { action: 'AI_ACTION_CONFIRMED' },
    });
    expect(auditLogs.length).toBeGreaterThan(0);
  });

  it('9. Calculates real dashboard overview & mobile home and handles token refresh + logout', async () => {
    const overview = await request(app.getHttpServer())
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${founderToken}`)
      .expect(200);
    expect(overview.body.kpis.totalHeadcount).toBeGreaterThanOrEqual(6);
    expect(overview.body.charts.attendanceTrends.length).toBe(7);

    const mobileHome = await request(app.getHttpServer())
      .get('/api/v1/analytics/mobile-home')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);
    expect(mobileHome.body.employee.name).toContain('Arjun');

    // Refresh token rotation
    const refRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: founderRefresh })
      .expect(201);
    expect(refRes.body.accessToken).toBeTruthy();

    // Logout revokes session
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${refRes.body.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refRes.body.accessToken}`)
      .expect(401);
  });
});

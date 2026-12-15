import {
  AttendanceStatus,
  EmploymentStatus,
  EmploymentType,
  LeadStatus,
  LeaveType,
  NotificationType,
  PrismaClient,
  ReportStatus,
  RequestStatus,
  RoleCode,
  TaskPriority,
  TaskStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function getIstDateOnly(daysOffset = 0): Date {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000 + daysOffset * 86400000;
  const istDate = new Date(istMs);
  return new Date(Date.UTC(istDate.getUTCFullYear(), istDate.getUTCMonth(), istDate.getUTCDate()));
}

async function main() {
  console.log('Enriching TASK by AI7 operational dataset...');
  const passwordHash = await bcrypt.hash('Ai7@Task2026!', 10);

  const empRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.EMPLOYEE } });
  const engDept = await prisma.department.findUniqueOrThrow({ where: { code: 'ENG' } });
  const salesDept = await prisma.department.findUniqueOrThrow({ where: { code: 'CRM' } });
  const defaultSchedule = await prisma.workSchedule.findFirstOrThrow({ where: { isDefault: true } });

  const founder = await prisma.user.findUniqueOrThrow({ where: { email: 'founder@ai7.io' } });
  const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@ai7.io' } });
  const employee = await prisma.user.findUniqueOrThrow({ where: { email: 'arjun@ai7.io' } });
  const intern = await prisma.user.findUniqueOrThrow({ where: { email: 'priya.intern@ai7.io' } });
  const salesExec = await prisma.user.findUniqueOrThrow({ where: { email: 'rohan.sales@ai7.io' } });

  // Add 2 more realistic team members
  const neel = await prisma.user.upsert({
    where: { email: 'neel@ai7.io' },
    update: {},
    create: {
      email: 'neel@ai7.io',
      passwordHash,
      roleId: empRole.id,
      isActive: true,
      profile: {
        create: {
          employeeCode: 'AI7-006',
          firstName: 'Neel',
          lastName: 'Verma',
          phone: '+91 9822334455',
          designation: 'Automation Engineer',
          employmentType: EmploymentType.FULL_TIME,
          employmentStatus: EmploymentStatus.ACTIVE,
          departmentId: engDept.id,
          managerId: manager.id,
          workScheduleId: defaultSchedule.id,
          onboardingDone: true,
        },
      },
    },
  });

  const sneha = await prisma.user.upsert({
    where: { email: 'sneha.intern@ai7.io' },
    update: {},
    create: {
      email: 'sneha.intern@ai7.io',
      passwordHash,
      roleId: empRole.id,
      isActive: true,
      profile: {
        create: {
          employeeCode: 'AI7-INT-002',
          firstName: 'Sneha',
          lastName: 'Kulkarni',
          phone: '+91 9765432109',
          designation: 'Product Operations Intern',
          employmentType: EmploymentType.INTERN,
          employmentStatus: EmploymentStatus.ACTIVE,
          departmentId: salesDept.id,
          managerId: founder.id,
          workScheduleId: defaultSchedule.id,
          onboardingDone: true,
        },
      },
    },
  });

  const allStaff = [founder, manager, employee, intern, salesExec, neel, sneha];

  // Populate 7 days of realistic attendance for trends chart
  for (let offset = -6; offset <= 0; offset++) {
    const day = getIstDateOnly(offset);
    for (let idx = 0; idx < allStaff.length; idx++) {
      const u = allStaff[idx];
      // Skip 1 person occasionally to show realistic absent/late variation
      if (offset === 0 && u.id === intern.id) continue;
      if (offset === -2 && idx === 5) continue;

      const isLate = (idx + Math.abs(offset)) % 4 === 0;
      const checkIn = new Date(day.getTime() + (isLate ? 4.3 : 3.9) * 3600 * 1000);
      const checkOut = offset < 0 ? new Date(day.getTime() + 12.8 * 3600 * 1000) : null;

      await prisma.attendance.upsert({
        where: { userId_attendanceDate: { userId: u.id, attendanceDate: day } },
        update: {},
        create: {
          userId: u.id,
          attendanceDate: day,
          checkInAt: checkIn,
          checkOutAt: checkOut,
          status: isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
          lateMinutes: isLate ? 18 : 0,
          totalWorkMinutes: offset < 0 ? 485 : 0,
          totalBreakMinutes: offset < 0 ? 45 : 0,
          checkInLat: 12.9716,
          checkInLng: 77.5946,
          checkInWithinFence: true,
        },
      });
    }
  }

  // Additional tasks across all statuses
  const extraTasks = [
    {
      code: 'TSK-1005',
      title: 'PLC Modbus Bridge Latency Profiling',
      instructions: 'Benchmark polling cycles under 50 concurrent devices and attach CSV log.',
      priority: TaskPriority.HIGH,
      status: TaskStatus.SUBMITTED,
      progress: 100,
      deadline: new Date(Date.now() + 2 * 86400000),
      createdById: manager.id,
      assigneeId: neel.id,
    },
    {
      code: 'TSK-1006',
      title: 'Customer Onboarding Deck Refresh',
      instructions: 'Update Q4 AI7 product screenshots and geofence setup slides.',
      priority: TaskPriority.MEDIUM,
      status: TaskStatus.CHANGES_REQUESTED,
      progress: 75,
      deadline: new Date(Date.now() + 3 * 86400000),
      createdById: founder.id,
      assigneeId: sneha.id,
    },
    {
      code: 'TSK-1007',
      title: 'Automated Daily Digest Verification',
      instructions: 'Verify IST cutoff reminder triggers for engineering & sales teams.',
      priority: TaskPriority.LOW,
      status: TaskStatus.NEW,
      progress: 0,
      deadline: new Date(Date.now() + 4 * 86400000),
      createdById: manager.id,
      assigneeId: intern.id,
    },
    {
      code: 'TSK-1008',
      title: 'Enterprise POC Hardware Dispatch Checklist',
      instructions: 'Coordinate gateway packaging and serial tracking for Apex Grid.',
      priority: TaskPriority.URGENT,
      status: TaskStatus.IN_PROGRESS,
      progress: 55,
      deadline: new Date(Date.now() + 86400000),
      createdById: founder.id,
      assigneeId: salesExec.id,
    },
  ];

  for (const t of extraTasks) {
    const existing = await prisma.task.findUnique({ where: { code: t.code } });
    if (!existing) {
      await prisma.task.create({
        data: {
          code: t.code,
          title: t.title,
          instructions: t.instructions,
          priority: t.priority,
          status: t.status,
          progress: t.progress,
          deadline: t.deadline,
          createdById: t.createdById,
          submittedAt: t.status === TaskStatus.SUBMITTED ? new Date() : null,
          assignments: { create: [{ userId: t.assigneeId, isPrimary: true }] },
          comments: {
            create: [{ userId: t.createdById, content: 'Please keep progress updated before EOD.' }],
          },
        },
      });
    }
  }

  // Daily reports across last 4 days
  const sampleReports = [
    {
      userId: neel.id,
      offset: -1,
      workCompleted: 'Profiled Modbus TCP driver across 50 simulated endpoints; reduced jitter by 18%.',
      calls: 0,
      meetings: 1,
      leads: 0,
      tomorrowPlan: 'Review feedback on TSK-1005 and start redundancy testing.',
      status: ReportStatus.SUBMITTED,
    },
    {
      userId: sneha.id,
      offset: -1,
      workCompleted: 'Updated 12 onboarding slides and verified intern handbook links.',
      calls: 2,
      meetings: 2,
      leads: 1,
      tomorrowPlan: 'Apply founder review notes on onboarding deck.',
      status: ReportStatus.APPROVED,
    },
    {
      userId: salesExec.id,
      offset: -2,
      workCompleted: 'Completed discovery calls with 4 industrial automation prospects in Pune & Bengaluru.',
      calls: 8,
      meetings: 3,
      leads: 2,
      tomorrowPlan: 'Share commercial proposal with Apex Grid and schedule demo for Titan Sensors.',
      status: ReportStatus.APPROVED,
    },
    {
      userId: employee.id,
      offset: -3,
      workCompleted: 'Refactored MQTT reconnect backoff and added unit coverage.',
      calls: 0,
      meetings: 1,
      leads: 0,
      tomorrowPlan: 'Run soak test in staging cluster.',
      status: ReportStatus.APPROVED,
    },
  ];

  for (const sr of sampleReports) {
    const d = getIstDateOnly(sr.offset);
    await prisma.dailyReport.upsert({
      where: { userId_reportDate: { userId: sr.userId, reportDate: d } },
      update: {},
      create: {
        userId: sr.userId,
        reportDate: d,
        workCompleted: sr.workCompleted,
        customerCalls: sr.calls,
        meetingsConducted: sr.meetings,
        leadsGenerated: sr.leads,
        tomorrowPlan: sr.tomorrowPlan,
        status: sr.status,
        submittedAt: d,
      },
    });
  }

  // Pending Leave & Correction requests for Manager/HR review
  const existingLeaves = await prisma.leaveRequest.count();
  if (existingLeaves === 0) {
    await prisma.leaveRequest.createMany({
      data: [
        {
          userId: neel.id,
          leaveType: LeaveType.CASUAL,
          startDate: getIstDateOnly(5),
          endDate: getIstDateOnly(6),
          totalDays: 2,
          reason: 'Attending family function out of station',
          status: RequestStatus.PENDING,
        },
        {
          userId: intern.id,
          leaveType: LeaveType.SICK,
          startDate: getIstDateOnly(-4),
          endDate: getIstDateOnly(-4),
          totalDays: 1,
          reason: 'Fever and rest advised',
          status: RequestStatus.APPROVED,
          reviewedById: manager.id,
          reviewNotes: 'Approved, get well soon.',
          reviewedAt: getIstDateOnly(-4),
        },
      ],
    });
  }

  const existingCorr = await prisma.attendanceRequest.count();
  if (existingCorr === 0) {
    await prisma.attendanceRequest.create({
      data: {
        userId: employee.id,
        requestDate: getIstDateOnly(-2),
        requestedCheckIn: new Date(getIstDateOnly(-2).getTime() + 4 * 3600 * 1000),
        requestedCheckOut: new Date(getIstDateOnly(-2).getTime() + 13 * 3600 * 1000),
        reason: 'Biometric gate sync delayed; worked full shift at HQ.',
        status: RequestStatus.PENDING,
      },
    });
  }

  // Additional CRM Leads across pipeline stages
  const extraLeads = [
    {
      leadCode: 'LD-1004',
      customerName: 'Vikrant Joshi',
      companyName: 'Titan Precision Works',
      contactNumber: '+91 9823011445',
      email: 'vikrant@titanprecision.in',
      location: 'Nashik, India',
      industry: 'Precision Manufacturing',
      productInterest: 'AI7 Telemetry Sensor Suite',
      leadSource: 'Trade Expo',
      estimatedDealValue: 1450000,
      status: LeadStatus.NEGOTIATION,
      nextFollowUpDate: getIstDateOnly(1),
    },
    {
      leadCode: 'LD-1005',
      customerName: 'Deepika Nair',
      companyName: 'Kaveri Cold Chain',
      contactNumber: '+91 9840077889',
      email: 'deepika@kavericoldchain.com',
      location: 'Chennai, India',
      industry: 'Cold Logistics',
      productInterest: 'AI7 Thermal Control Cloud',
      leadSource: 'Website Inquiry',
      estimatedDealValue: 780000,
      status: LeadStatus.INTERESTED,
      nextFollowUpDate: getIstDateOnly(2),
    },
    {
      leadCode: 'LD-1006',
      customerName: 'Harish Bhat',
      companyName: 'Deccan Energy Grid',
      contactNumber: '+91 9900456123',
      email: 'harish@deccanenergy.in',
      location: 'Hyderabad, India',
      industry: 'Power & Utilities',
      productInterest: 'AI7 Substation Control',
      leadSource: 'Outbound Call',
      estimatedDealValue: 3200000,
      status: LeadStatus.CONTACTED,
      nextFollowUpDate: getIstDateOnly(3),
    },
    {
      leadCode: 'LD-1007',
      customerName: 'Manish Gupta',
      companyName: 'Metro Steel Fabricators',
      contactNumber: '+91 9818055667',
      email: 'manish@metrosteel.co.in',
      location: 'Noida, India',
      industry: 'Heavy Engineering',
      productInterest: 'AI7 Plant Floor OS',
      leadSource: 'Cold Outreach',
      estimatedDealValue: 620000,
      status: LeadStatus.NEW_LEAD,
      nextFollowUpDate: getIstDateOnly(4),
    },
  ];

  for (const l of extraLeads) {
    const existing = await prisma.lead.findUnique({ where: { leadCode: l.leadCode } });
    if (!existing) {
      await prisma.lead.create({
        data: {
          ...l,
          lastInteractionAt: getIstDateOnly(-1),
          createdById: salesExec.id,
          assignments: { create: [{ userId: salesExec.id, isPrimary: true }] },
          activities: {
            create: [
              {
                userId: salesExec.id,
                activityType: 'CALL',
                summary: `Initial qualification call with ${l.customerName}`,
                outcome: 'Confirmed technical requirements and budget window',
                newStatus: l.status,
              },
            ],
          },
        },
      });
    }
  }

  // Performance reviews & monthly performance_scores so Overview KPI & Ranking Chart populate immediately
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const monthKey = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}`;

  const perfPresets = [
    { userId: employee.id, total: 89.5, task: 92, att: 96, rep: 90, target: 88, mgr: 90, biz: 80 },
    { userId: salesExec.id, total: 86.2, task: 82, att: 90, rep: 85, target: 88, mgr: 85, biz: 95 },
    { userId: neel.id, total: 84.8, task: 88, att: 92, rep: 82, target: 84, mgr: 86, biz: 76 },
    { userId: intern.id, total: 81.4, task: 84, att: 86, rep: 80, target: 80, mgr: 82, biz: 72 },
    { userId: sneha.id, total: 83.0, task: 85, att: 94, rep: 85, target: 80, mgr: 84, biz: 70 },
    { userId: manager.id, total: 91.2, task: 94, att: 98, rep: 90, target: 90, mgr: 92, biz: 85 },
  ];

  for (const p of perfPresets) {
    await prisma.performanceScore.upsert({
      where: { userId_periodType_periodKey: { userId: p.userId, periodType: 'MONTHLY', periodKey: monthKey } },
      update: {
        taskCompletionScore: p.task,
        attendanceScore: p.att,
        dailyReportingScore: p.rep,
        productivityTargetsScore: p.target,
        managerEvaluationScore: p.mgr,
        businessContributionScore: p.biz,
        totalScore: p.total,
        attendancePercentage: p.att,
        taskCompletionRate: p.task,
      },
      create: {
        userId: p.userId,
        periodType: 'MONTHLY',
        periodKey: monthKey,
        taskCompletionScore: p.task,
        attendanceScore: p.att,
        dailyReportingScore: p.rep,
        productivityTargetsScore: p.target,
        managerEvaluationScore: p.mgr,
        businessContributionScore: p.biz,
        totalScore: p.total,
        attendancePercentage: p.att,
        taskCompletionRate: p.task,
      },
    });

    if (p.userId !== manager.id) {
      await prisma.performanceReview.upsert({
        where: { userId_periodKey: { userId: p.userId, periodKey: monthKey } },
        update: {},
        create: {
          userId: p.userId,
          reviewerId: manager.id,
          periodKey: monthKey,
          managerRating: p.mgr,
          businessContributionScore: p.biz,
          targetProgress: p.target,
          qualityFeedback: 'Consistent execution and timely communication.',
          managerComments: 'Keep maintaining high ownership on AI7 deliverables.',
        },
      });
    }
  }

  // Ensure founder also has an informative welcome notification
  const founderNotifCount = await prisma.notification.count({ where: { userId: founder.id } });
  if (founderNotifCount === 0) {
    await prisma.notification.create({
      data: {
        userId: founder.id,
        type: NotificationType.SYSTEM,
        title: 'AI7 Workspace Active',
        message: 'All teams, telemetry tasks, attendance logs, and CRM pipelines are synced.',
      },
    });
  }

  console.log('Enrichment seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

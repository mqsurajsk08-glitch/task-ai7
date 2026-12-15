import {
  PrismaClient,
  RoleCode,
  EmploymentType,
  EmploymentStatus,
  TaskPriority,
  TaskStatus,
  AttendanceStatus,
  ReportStatus,
  LeadStatus,
  NotificationType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PERMISSIONS: Array<{ key: string; module: string; description: string }> = [
  { key: 'employees.read', module: 'employees', description: 'View employee profiles' },
  { key: 'employees.create', module: 'employees', description: 'Create employee accounts' },
  { key: 'employees.update', module: 'employees', description: 'Update employee profiles & schedules' },
  { key: 'employees.deactivate', module: 'employees', description: 'Activate or deactivate employees' },
  { key: 'departments.manage', module: 'departments', description: 'Create and manage departments and teams' },
  { key: 'roles.manage', module: 'roles', description: 'Manage roles and permission assignments' },
  { key: 'attendance.self', module: 'attendance', description: 'Check in, check out, breaks, own requests' },
  { key: 'attendance.read_team', module: 'attendance', description: 'View team attendance' },
  { key: 'attendance.read_all', module: 'attendance', description: 'View company-wide attendance' },
  { key: 'attendance.approve', module: 'attendance', description: 'Approve leaves and attendance corrections' },
  { key: 'attendance.export', module: 'attendance', description: 'Export attendance reports' },
  { key: 'tasks.read_self', module: 'tasks', description: 'View assigned tasks' },
  { key: 'tasks.read_team', module: 'tasks', description: 'View team tasks' },
  { key: 'tasks.read_all', module: 'tasks', description: 'View all company tasks' },
  { key: 'tasks.create', module: 'tasks', description: 'Create and assign tasks' },
  { key: 'tasks.update_progress', module: 'tasks', description: 'Update progress and submit tasks' },
  { key: 'tasks.approve', module: 'tasks', description: 'Approve or request corrections on tasks' },
  { key: 'reports.self', module: 'reports', description: 'Create and submit own daily reports' },
  { key: 'reports.read_team', module: 'reports', description: 'View team daily reports' },
  { key: 'reports.read_all', module: 'reports', description: 'View all daily reports' },
  { key: 'reports.approve', module: 'reports', description: 'Approve or request report corrections' },
  { key: 'performance.self', module: 'performance', description: 'View personal performance' },
  { key: 'performance.team', module: 'performance', description: 'View and evaluate team performance' },
  { key: 'performance.all', module: 'performance', description: 'View company performance & configure weights' },
  { key: 'crm.self', module: 'crm', description: 'Manage assigned sales leads' },
  { key: 'crm.team', module: 'crm', description: 'View and manage team sales leads' },
  { key: 'crm.all', module: 'crm', description: 'View all sales leads and analytics' },
  { key: 'ai.use', module: 'ai', description: 'Use TASK AI assistant within role scope' },
  { key: 'settings.manage', module: 'settings', description: 'Configure company settings & holidays' },
  { key: 'audit.read', module: 'audit', description: 'View audit logs' },
];

const ROLE_PERMISSION_MAP: Record<RoleCode, string[]> = {
  SUPER_ADMIN: PERMISSIONS.map((p) => p.key),
  HR_ADMIN: [
    'employees.read',
    'employees.create',
    'employees.update',
    'employees.deactivate',
    'departments.manage',
    'attendance.self',
    'attendance.read_all',
    'attendance.approve',
    'attendance.export',
    'tasks.read_self',
    'tasks.update_progress',
    'reports.self',
    'reports.read_all',
    'performance.self',
    'performance.all',
    'ai.use',
  ],
  TEAM_MANAGER: [
    'employees.read',
    'attendance.self',
    'attendance.read_team',
    'attendance.approve',
    'tasks.read_self',
    'tasks.read_team',
    'tasks.create',
    'tasks.update_progress',
    'tasks.approve',
    'reports.self',
    'reports.read_team',
    'reports.approve',
    'performance.self',
    'performance.team',
    'crm.self',
    'crm.team',
    'ai.use',
  ],
  EMPLOYEE: [
    'attendance.self',
    'tasks.read_self',
    'tasks.update_progress',
    'reports.self',
    'performance.self',
    'crm.self',
    'ai.use',
  ],
};

function getIstDateOnly(daysOffset = 0): Date {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000 + daysOffset * 86400000;
  const istDate = new Date(istMs);
  return new Date(Date.UTC(istDate.getUTCFullYear(), istDate.getUTCMonth(), istDate.getUTCDate()));
}

async function main() {
  console.log('Seeding TASK by AI7 database...');

  // 1. Permissions & Roles
  const permRecords = new Map<string, string>();
  for (const perm of PERMISSIONS) {
    const upserted = await prisma.permission.upsert({
      where: { key: perm.key },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
    permRecords.set(perm.key, upserted.id);
  }

  const roleMeta: Record<RoleCode, { name: string; description: string }> = {
    SUPER_ADMIN: {
      name: 'Super Admin / Founder',
      description: 'Complete AI7 company access and configuration control',
    },
    HR_ADMIN: {
      name: 'HR / Administrator',
      description: 'Employee onboarding, attendance, leaves, and HR reporting',
    },
    TEAM_MANAGER: {
      name: 'Team Manager',
      description: 'Manage assigned team members, tasks, daily reports, and leads',
    },
    EMPLOYEE: {
      name: 'Employee / Intern',
      description: 'Personal workspace for attendance, tasks, daily reports, and assigned leads',
    },
  };

  const roleIds = new Map<RoleCode, string>();
  for (const code of Object.keys(roleMeta) as RoleCode[]) {
    const role = await prisma.role.upsert({
      where: { code },
      update: { name: roleMeta[code].name, description: roleMeta[code].description },
      create: { code, name: roleMeta[code].name, description: roleMeta[code].description, isSystem: true },
    });
    roleIds.set(code, role.id);

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const keys = ROLE_PERMISSION_MAP[code];
    await prisma.rolePermission.createMany({
      data: keys.map((k) => ({ roleId: role.id, permissionId: permRecords.get(k)! })),
      skipDuplicates: true,
    });
  }

  // 2. Company Settings & Work Schedule
  const existingSettings = await prisma.companySetting.findFirst();
  if (!existingSettings) {
    await prisma.companySetting.create({
      data: {
        companyName: 'AI7 – Control Intelligence Company',
        productName: 'TASK',
        tagline: 'One Team. One Workspace. Complete Control.',
        timezone: 'Asia/Kolkata',
        officeName: 'AI7 Control Intelligence HQ, Bengaluru',
        officeLatitude: 12.9716,
        officeLongitude: 77.5946,
        officeGeofenceRadius: 300,
        enforceGeofence: false,
        dailyReportCutoff: '19:30',
        sessionTimeoutMins: 10080,
        allowMfa: true,
      },
    });
  }

  const defaultSchedule = await prisma.workSchedule.upsert({
    where: { name: 'Standard AI7 Shift (IST)' },
    update: {},
    create: {
      name: 'Standard AI7 Shift (IST)',
      startTime: '09:30',
      endTime: '18:30',
      graceMinutes: 15,
      workingDays: [1, 2, 3, 4, 5],
      breakMinutes: 60,
      timezone: 'Asia/Kolkata',
      isDefault: true,
    },
  });

  // 3. Performance Configurations
  await prisma.performanceConfiguration.upsert({
    where: { name: 'Default Company Scoring' },
    update: {},
    create: {
      name: 'Default Company Scoring',
      taskCompletionWeight: 30,
      attendanceWeight: 15,
      dailyReportingWeight: 10,
      productivityTargetsWeight: 20,
      managerEvaluationWeight: 15,
      businessContributionWeight: 10,
      isDefault: true,
    },
  });

  await prisma.performanceConfiguration.upsert({
    where: { name: 'Intern Scoring Model' },
    update: {},
    create: {
      name: 'Intern Scoring Model',
      employmentType: EmploymentType.INTERN,
      taskCompletionWeight: 35,
      attendanceWeight: 20,
      dailyReportingWeight: 15,
      productivityTargetsWeight: 15,
      managerEvaluationWeight: 15,
      businessContributionWeight: 0,
      isDefault: false,
    },
  });

  // 4. Departments
  const engDept = await prisma.department.upsert({
    where: { code: 'ENG' },
    update: {},
    create: { name: 'Control Intelligence Engineering', code: 'ENG', description: 'Core AI7 systems and platform engineering' },
  });
  const hrDept = await prisma.department.upsert({
    where: { code: 'OPS' },
    update: {},
    create: { name: 'People & Operations', code: 'OPS', description: 'HR, talent onboarding, and operations' },
  });
  const salesDept = await prisma.department.upsert({
    where: { code: 'CRM' },
    update: {},
    create: { name: 'Enterprise Sales & Growth', code: 'CRM', description: 'B2B enterprise AI7 solutions' },
  });

  // 5. Users & Employee Profiles
  const passwordHash = await bcrypt.hash('Ai7@Task2026!', 10);

  async function upsertEmployee(input: {
    email: string;
    role: RoleCode;
    code: string;
    firstName: string;
    lastName: string;
    designation: string;
    departmentId: string;
    employmentType: EmploymentType;
    managerId?: string;
    phone?: string;
  }) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) return existing;
    return prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        roleId: roleIds.get(input.role)!,
        isActive: true,
        profile: {
          create: {
            employeeCode: input.code,
            firstName: input.firstName,
            lastName: input.lastName,
            phone: input.phone || '+91 9876543210',
            designation: input.designation,
            employmentType: input.employmentType,
            employmentStatus: EmploymentStatus.ACTIVE,
            departmentId: input.departmentId,
            managerId: input.managerId,
            workScheduleId: defaultSchedule.id,
            onboardingDone: true,
          },
        },
      },
    });
  }

  const founder = await upsertEmployee({
    email: 'founder@ai7.io',
    role: RoleCode.SUPER_ADMIN,
    code: 'AI7-001',
    firstName: 'Vikram',
    lastName: 'Rao',
    designation: 'Founder & CEO',
    departmentId: engDept.id,
    employmentType: EmploymentType.FULL_TIME,
  });

  const hrAdmin = await upsertEmployee({
    email: 'hr@ai7.io',
    role: RoleCode.HR_ADMIN,
    code: 'AI7-002',
    firstName: 'Meera',
    lastName: 'Nair',
    designation: 'Head of People & Operations',
    departmentId: hrDept.id,
    employmentType: EmploymentType.FULL_TIME,
    managerId: founder.id,
  });

  const manager = await upsertEmployee({
    email: 'manager@ai7.io',
    role: RoleCode.TEAM_MANAGER,
    code: 'AI7-003',
    firstName: 'Karthik',
    lastName: 'Subramanian',
    designation: 'Engineering Team Lead',
    departmentId: engDept.id,
    employmentType: EmploymentType.FULL_TIME,
    managerId: founder.id,
  });

  const employee = await upsertEmployee({
    email: 'arjun@ai7.io',
    role: RoleCode.EMPLOYEE,
    code: 'AI7-004',
    firstName: 'Arjun',
    lastName: 'Mehta',
    designation: 'Systems Engineer',
    departmentId: engDept.id,
    employmentType: EmploymentType.FULL_TIME,
    managerId: manager.id,
  });

  const intern = await upsertEmployee({
    email: 'priya.intern@ai7.io',
    role: RoleCode.EMPLOYEE,
    code: 'AI7-INT-001',
    firstName: 'Priya',
    lastName: 'Sharma',
    designation: 'Control Systems Intern',
    departmentId: engDept.id,
    employmentType: EmploymentType.INTERN,
    managerId: manager.id,
  });

  const salesExec = await upsertEmployee({
    email: 'rohan.sales@ai7.io',
    role: RoleCode.EMPLOYEE,
    code: 'AI7-005',
    firstName: 'Rohan',
    lastName: 'Deshmukh',
    designation: 'Enterprise Account Executive',
    departmentId: salesDept.id,
    employmentType: EmploymentType.FULL_TIME,
    managerId: founder.id,
  });

  // 6. Teams
  const coreTeam = await prisma.team.upsert({
    where: { departmentId_name: { departmentId: engDept.id, name: 'Control Core Pod' } },
    update: {},
    create: {
      name: 'Control Core Pod',
      departmentId: engDept.id,
      managerId: manager.id,
      description: 'Core telemetry, robotics, and automation platform pod',
    },
  });

  await prisma.employeeProfile.updateMany({
    where: { userId: { in: [employee.id, intern.id] }, teamId: null },
    data: { teamId: coreTeam.id },
  });

  // 7. Seed realistic sample operational data if none exists yet
  const existingTasksCount = await prisma.task.count();
  if (existingTasksCount === 0) {
    const todayIst = getIstDateOnly(0);
    const yesterdayIst = getIstDateOnly(-1);
    const tomorrow = new Date(Date.now() + 86400000);
    const nextWeek = new Date(Date.now() + 5 * 86400000);
    const pastDue = new Date(Date.now() - 2 * 86400000);

    // Attendance
    for (const u of [founder, hrAdmin, manager, employee, salesExec]) {
      await prisma.attendance.upsert({
        where: { userId_attendanceDate: { userId: u.id, attendanceDate: todayIst } },
        update: {},
        create: {
          userId: u.id,
          attendanceDate: todayIst,
          checkInAt: new Date(Date.now() - 3 * 3600 * 1000),
          status: u.id === salesExec.id ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
          lateMinutes: u.id === salesExec.id ? 22 : 0,
          checkInLat: 12.9716,
          checkInLng: 77.5946,
          checkInWithinFence: true,
        },
      });
    }

    await prisma.attendance.upsert({
      where: { userId_attendanceDate: { userId: intern.id, attendanceDate: yesterdayIst } },
      update: {},
      create: {
        userId: intern.id,
        attendanceDate: yesterdayIst,
        checkInAt: new Date(Date.now() - 27 * 3600 * 1000),
        checkOutAt: new Date(Date.now() - 18 * 3600 * 1000),
        status: AttendanceStatus.PRESENT,
        totalWorkMinutes: 480,
        totalBreakMinutes: 45,
        checkInWithinFence: true,
      },
    });

    // Tasks
    const t1 = await prisma.task.create({
      data: {
        code: 'TSK-1001',
        title: 'Deploy Edge Telemetry Gateway v2.4',
        instructions: 'Complete integration tests for MQTT heartbeat payloads and verify failover behavior.',
        priority: TaskPriority.HIGH,
        status: TaskStatus.IN_PROGRESS,
        progress: 65,
        deadline: tomorrow,
        createdById: manager.id,
        departmentId: engDept.id,
        assignments: { create: [{ userId: employee.id, isPrimary: true }] },
        updates: {
          create: [{ userId: employee.id, newStatus: TaskStatus.IN_PROGRESS, progress: 65, note: 'Heartbeat queue verified.' }],
        },
      },
    });

    await prisma.task.create({
      data: {
        code: 'TSK-1002',
        title: 'Prepare Sensor Calibration Benchmark Deck',
        instructions: 'Compile latency metrics from lab bench test runs into PDF summary.',
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.ASSIGNED,
        progress: 20,
        deadline: nextWeek,
        createdById: manager.id,
        departmentId: engDept.id,
        assignments: { create: [{ userId: intern.id, isPrimary: true }] },
      },
    });

    await prisma.task.create({
      data: {
        code: 'TSK-1003',
        title: 'Finalize Q4 Enterprise SLA Addendum',
        instructions: 'Review legal redlines and share final SLA document with client.',
        priority: TaskPriority.URGENT,
        status: TaskStatus.OVERDUE,
        progress: 40,
        deadline: pastDue,
        createdById: founder.id,
        departmentId: salesDept.id,
        assignments: { create: [{ userId: salesExec.id, isPrimary: true }] },
      },
    });

    await prisma.task.create({
      data: {
        code: 'TSK-1004',
        title: 'Audit Onboarding Checklist Automation',
        instructions: 'Ensure all new intern profiles auto-receive security policy acknowledgment.',
        priority: TaskPriority.LOW,
        status: TaskStatus.APPROVED,
        progress: 100,
        deadline: yesterdayIst,
        submittedAt: yesterdayIst,
        approvedAt: todayIst,
        qualityRating: 5,
        reviewNotes: 'Clean execution and thorough verification.',
        createdById: founder.id,
        departmentId: hrDept.id,
        assignments: { create: [{ userId: hrAdmin.id, isPrimary: true }] },
      },
    });

    // Daily Reports
    await prisma.dailyReport.create({
      data: {
        userId: employee.id,
        reportDate: yesterdayIst,
        workCompleted: 'Implemented telemetry retry buffer and validated reconnect flow.',
        tasksCompletedIds: [t1.id],
        customerCalls: 1,
        meetingsConducted: 2,
        leadsGenerated: 0,
        problemsFaced: 'Staging broker certificate expired briefly; renewed.',
        tomorrowPlan: 'Finish load testing and submit Edge Telemetry Gateway v2.4.',
        status: ReportStatus.APPROVED,
        submittedAt: yesterdayIst,
        approvals: {
          create: {
            reviewerId: manager.id,
            decision: ReportStatus.APPROVED,
            feedback: 'Solid progress on the retry buffer.',
          },
        },
      },
    });

    // Sales Leads
    const l1 = await prisma.lead.create({
      data: {
        leadCode: 'LD-1001',
        customerName: 'Ananya Deshpande',
        companyName: 'Apex Grid Automation Pvt Ltd',
        contactNumber: '+91 9820011223',
        email: 'ananya@apexgrid.in',
        location: 'Pune, India',
        industry: 'Industrial Automation',
        productInterest: 'AI7 Control Core Suite',
        leadSource: 'Inbound Enterprise Demo',
        estimatedDealValue: 1850000,
        lastInteractionAt: yesterdayIst,
        nextFollowUpDate: tomorrow,
        status: LeadStatus.PROPOSAL_SHARED,
        notes: 'Technical POC approved by plant head. Commercial proposal sent.',
        createdById: salesExec.id,
        assignments: { create: [{ userId: salesExec.id, isPrimary: true }] },
        activities: {
          create: [
            {
              userId: salesExec.id,
              activityType: 'MEETING',
              summary: 'Architecture walkthrough with plant engineering team',
              outcome: 'Requested formal pricing proposal for 3 facilities',
              newStatus: LeadStatus.PROPOSAL_SHARED,
            },
          ],
        },
      },
    });

    await prisma.lead.create({
      data: {
        leadCode: 'LD-1002',
        customerName: 'Siddharth Kulkarni',
        companyName: 'Bharat Robotics Labs',
        contactNumber: '+91 9845099887',
        email: 'siddharth@bharatrobotics.co',
        location: 'Bengaluru, India',
        industry: 'Robotics & Manufacturing',
        productInterest: 'AI7 Edge Telemetry',
        leadSource: 'Partner Referral',
        estimatedDealValue: 950000,
        lastInteractionAt: todayIst,
        nextFollowUpDate: nextWeek,
        status: LeadStatus.MEETING_SCHEDULED,
        createdById: salesExec.id,
        assignments: { create: [{ userId: salesExec.id, isPrimary: true }] },
      },
    });

    await prisma.lead.create({
      data: {
        leadCode: 'LD-1003',
        customerName: 'Neha Kapoor',
        companyName: 'Zenith Logistics Tech',
        contactNumber: '+91 9811122334',
        email: 'neha@zenithlog.com',
        location: 'Gurugram, India',
        industry: 'Supply Chain',
        productInterest: 'AI7 Fleet Control Intelligence',
        leadSource: 'Outbound LinkedIn',
        estimatedDealValue: 2400000,
        lastInteractionAt: yesterdayIst,
        nextFollowUpDate: todayIst,
        status: LeadStatus.WON,
        createdById: salesExec.id,
        assignments: { create: [{ userId: salesExec.id, isPrimary: true }] },
      },
    });

    // Notifications
    await prisma.notification.createMany({
      data: [
        {
          userId: employee.id,
          type: NotificationType.TASK_ASSIGNED,
          title: 'Task Assigned: Deploy Edge Telemetry Gateway v2.4',
          message: 'Karthik Subramanian assigned you TSK-1001 with HIGH priority.',
          data: { taskId: t1.id },
        },
        {
          userId: intern.id,
          type: NotificationType.DAILY_REPORT_REMINDER,
          title: 'Daily Report Reminder',
          message: 'Please submit your daily report before 19:30 IST.',
        },
        {
          userId: salesExec.id,
          type: NotificationType.LEAD_FOLLOWUP,
          title: 'Upcoming Follow-up: Apex Grid Automation',
          message: `Follow up with Ananya Deshpande (${l1.leadCode}) tomorrow.`,
          data: { leadId: l1.id },
        },
      ],
    });

    // Holidays
    await prisma.holiday.upsert({
      where: { holidayDate: new Date(Date.UTC(2026, 11, 25)) },
      update: {},
      create: {
        name: 'Christmas Day',
        holidayDate: new Date(Date.UTC(2026, 11, 25)),
        isOptional: false,
        description: 'Company-wide holiday',
      },
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

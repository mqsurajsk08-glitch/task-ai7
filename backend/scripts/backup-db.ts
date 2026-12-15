import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

async function backup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(__dirname, '..', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const snapshot = {
    exportedAtUtc: new Date().toISOString(),
    roles: await prisma.role.findMany(),
    permissions: await prisma.permission.findMany(),
    departments: await prisma.department.findMany(),
    teams: await prisma.team.findMany(),
    workSchedules: await prisma.workSchedule.findMany(),
    companySettings: await prisma.companySetting.findMany(),
    holidays: await prisma.holiday.findMany(),
    users: await prisma.user.findMany({ include: { profile: true } }),
    attendance: await prisma.attendance.findMany(),
    leaveRequests: await prisma.leaveRequest.findMany(),
    attendanceRequests: await prisma.attendanceRequest.findMany(),
    tasks: await prisma.task.findMany({ include: { assignments: true, comments: true, updates: true } }),
    dailyReports: await prisma.dailyReport.findMany({ include: { approvals: true } }),
    performanceConfigurations: await prisma.performanceConfiguration.findMany(),
    performanceScores: await prisma.performanceScore.findMany(),
    performanceReviews: await prisma.performanceReview.findMany(),
    leads: await prisma.lead.findMany({ include: { assignments: true, activities: true } }),
    notifications: await prisma.notification.findMany(),
    auditLogs: await prisma.auditLog.findMany(),
  };

  const outFile = path.join(backupDir, `task-ai7-backup-${timestamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2));
  console.log(`Backup written to ${outFile}`);
}

backup()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

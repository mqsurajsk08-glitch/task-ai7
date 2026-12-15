# TASK by AI7 — Administrator & Founder Guide

**Company:** AI7 – Control Intelligence Company  
**Product:** TASK (*One Team. One Workspace. Complete Control.*)

## 1. Roles & Permissions
TASK enforces role-based access control on the NestJS API server:
- **Super Admin / Founder (`SUPER_ADMIN`)**: Full company access, department/role creation, company & geofence settings, TASK AI company reports, and immutable audit logs.
- **HR / Administrator (`HR_ADMIN`)**: Create & manage employee/intern accounts, onboarding status, work schedules, attendance & leave approvals, and HR CSV exports.
- **Team Manager (`TEAM_MANAGER`)**: Manage assigned team members, create & assign tasks, approve tasks & daily reports, evaluate performance, and manage team Sales CRM leads.
- **Employee / Intern (`EMPLOYEE`)**: Personal dashboard, check-in/out, breaks, task progress & submissions, daily reports, assigned sales leads, and personal TASK AI assistant.

## 2. Initial Seeded Accounts
After running `npx prisma db seed`, the following accounts are available (default password: `Ai7@Task2026!`):
- Founder: `founder@ai7.io`
- HR Admin: `hr@ai7.io`
- Team Manager: `manager@ai7.io`
- Employee: `arjun@ai7.io`
- Intern: `priya.intern@ai7.io`
- Sales Executive: `rohan.sales@ai7.io`

> **Security Note:** Change default passwords immediately and enable TOTP MFA under **Settings → Two-Factor Authentication** in production.

## 3. Attendance & Geofence Configuration
Navigate to **Settings** (Super Admin only) to configure:
- `officeLatitude`, `officeLongitude`, `officeGeofenceRadius` (in meters)
- `enforceGeofence`: When enabled, mobile check-ins outside the office radius are rejected. No continuous background location tracking is ever performed.
- All timestamps are stored in UTC in PostgreSQL and displayed in **Asia/Kolkata (IST)**.

## 4. Performance Scoring Weights
Default model (`performance_configurations`):
- Task completion & quality: **30%**
- Attendance: **15%**
- Daily reporting: **10%**
- Productivity & targets: **20%**
- Manager evaluation: **15%**
- Business contribution: **10%**

Separate models can be configured per role or employment type (e.g., `Intern Scoring Model`).

## 5. Backups & Disaster Recovery
### Automated PostgreSQL Backup (`pg_dump`)
```bash
pg_dump -Fc -U task_user -h localhost -p 5432 task_ai7 > backup-$(date +%F).dump
```
### Restore Procedure
```bash
pg_restore -c -U task_user -h localhost -p 5432 -d task_ai7 backup-YYYY-MM-DD.dump
```
### JSON Operational Snapshot
Run `npx ts-node scripts/backup-db.ts` inside `backend/` to generate a portable JSON backup in `backend/backups/`.

## 6. Third-Party Environment Variables
- **S3 Storage**: Set `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. Leave `STORAGE_DRIVER=local` to use local disk storage.
- **Firebase Cloud Messaging**: Set `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`.
- **External LLM (TASK AI)**: Set `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`. If unset, TASK AI uses the built-in RBAC-grounded database query engine.

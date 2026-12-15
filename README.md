# TASK by AI7 — Internal Operating System

**One Team. One Workspace. Complete Control.**

TASK by AI7 is a full-stack internal employee, intern, attendance, task, daily reporting, performance, Sales CRM, and AI management platform built for **AI7 – Control Intelligence Company**.

## Architecture

- **Backend (`backend/`)**: NestJS (Node.js + TypeScript) modular monolith with PostgreSQL + Prisma ORM, JWT + optional TOTP MFA, Server-side RBAC, Socket.IO real-time sync, Swagger/OpenAPI (`/api/docs`), S3-compatible attachment storage (with local disk fallback), FCM push dispatch, and TASK AI assistant.
- **Web Admin Dashboard (`web/`)**: Next.js (App Router), React, TypeScript, Tailwind CSS — desktop-first founder/HR/manager operations center with live charts, light/dark themes, and real-time updates.
- **Mobile Application (`mobile/`)**: Flutter (Dart) targeting Android and iOS with 5-tab navigation (Home, Tasks, Attendance, Performance, Profile) plus Leads, Daily Reports, and TASK AI.

## Quick Start

### 1. Environment Configuration
Copy `.env.example` to `.env` in root and `backend/.env` and `web/.env.local`.

### 2. Start PostgreSQL & Services (Docker)
```bash
docker compose up -d postgres minio
```
*(Or run local embedded PostgreSQL for development & tests via `npm run db:embedded` inside `backend/`.)*

### 3. Backend Setup
```bash
cd backend
npm install
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```
API docs available at `http://localhost:4000/api/docs`.

### 4. Web Dashboard Setup
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:3000`.

### 5. Mobile App Setup (Flutter)
```bash
cd mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000/api/v1
```

## Documentation
- [Admin Documentation](docs/ADMIN_GUIDE.md)
- [Employee & Intern User Guide](docs/EMPLOYEE_GUIDE.md)

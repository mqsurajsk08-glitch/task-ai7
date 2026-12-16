'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bell,
  Bot,
  Briefcase,
  Building2,
  CalendarClock,
  CheckSquare,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { useAuth } from '@/lib/auth-context';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/employees', label: 'Employees', icon: Users, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'] },
  { href: '/dashboard/departments', label: 'Departments', icon: Building2, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'] },
  { href: '/dashboard/attendance', label: 'Attendance', icon: CalendarClock, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/tasks', label: 'Tasks', icon: CheckSquare, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/reports', label: 'Daily Reports', icon: FileText, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/performance', label: 'Performance', icon: Activity, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/crm', label: 'Sales CRM', icon: Briefcase, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/ai', label: 'TASK AI', icon: Bot, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/notifications', label: 'Notifications', icon: Bell, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER', 'EMPLOYEE'] },
  { href: '/dashboard/audit', label: 'Audit Logs', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, darkMode, toggleDarkMode, logout, socket } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(() => readCache<number>('unread_count') ?? 0);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    // Prefetch primary navigation routes in background for 0ms transitions
    const routesToPrefetch = [
      '/dashboard',
      '/dashboard/tasks',
      '/dashboard/attendance',
      '/dashboard/crm',
      '/dashboard/reports',
      '/dashboard/ai',
    ];
    routesToPrefetch.forEach((r) => router.prefetch(r));
    const cachedUnread = readCache<number>('unread_count');
    if (cachedUnread !== null) setUnreadCount(cachedUnread);
  }, [user, router]);

  useEffect(() => {
    if (!socket) return;
    const handler = () => setUnreadCount((c) => c + 1);
    socket.on('notification.new', handler);
    return () => {
      socket.off('notification.new', handler);
    };
  }, [socket]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-navy-950">
        <div className="w-full max-w-sm space-y-3 p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-navy-900 text-lg font-bold text-white shadow-md dark:bg-blue-600">
            T
          </div>
          <div className="skeleton mx-auto h-3 w-40" />
          <div className="skeleton mx-auto h-2.5 w-28" />
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role.code));
  const fullName = user.profile ? `${user.profile.firstName} ${user.profile.lastName}` : user.email;
  const activeItem = NAV_ITEMS.find((n) => n.href === pathname);

  return (
    <div className="flex min-h-screen bg-slate-50/90 dark:bg-navy-950">
      {/* Mobile drawer overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar (Desktop static + Mobile slide-over) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-68 max-w-[82vw] flex-col bg-navy-900 text-slate-200 shadow-xl transition-transform duration-200 ease-out lg:static lg:w-64 lg:translate-x-0 lg:shadow-none ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <Link href="/dashboard" onClick={() => setSidebarOpen(false)} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 font-bold text-white shadow-sm">
              T
            </div>
            <div>
              <div className="flex items-baseline gap-1">
                <span className="text-base font-bold tracking-tight text-white">TASK</span>
                <span className="text-xs font-medium text-blue-300">by AI7</span>
              </div>
              <p className="text-[10px] text-slate-400">One Team. Complete Control.</p>
            </div>
          </Link>
          <button
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => setSidebarOpen(false)}
                className={`flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.href === '/dashboard/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600/30 text-sm font-semibold text-blue-200">
              {fullName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{fullName}</p>
              <p className="truncate text-xs text-slate-400">{user.role.name}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-navy-900/90">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-navy-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-navy-900 sm:text-base dark:text-white">
                {activeItem?.label || 'TASK by AI7'}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block dark:text-slate-400">
                AI7 – Control Intelligence Company • IST Workspace
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/dashboard/ai"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:bg-blue-950/70 dark:text-blue-300 dark:hover:bg-blue-900"
            >
              <Bot className="h-4 w-4" />
              <span className="hidden sm:inline">TASK AI</span>
            </Link>
            <button
              onClick={toggleDarkMode}
              title="Toggle light/dark mode"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              href="/dashboard/notifications"
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 sm:p-6 lg:pb-8">{children}</main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-navy-900/95">
        {[
          { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
          { href: '/dashboard/tasks', label: 'Tasks', icon: CheckSquare },
          { href: '/dashboard/attendance', label: 'Attend', icon: CalendarClock },
          { href: '/dashboard/crm', label: 'CRM', icon: Briefcase },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-medium whitespace-nowrap transition ${
                active ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-medium whitespace-nowrap text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
}

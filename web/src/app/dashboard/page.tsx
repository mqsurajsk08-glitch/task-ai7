'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  Bot,
  Briefcase,
  CheckCircle2,
  Clock,
  FileText,
  LogIn,
  LogOut,
  RefreshCw,
  TrendingUp,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatIstTime } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function OverviewDashboardPage() {
  const { user, socket } = useAuth();
  const [data, setData] = useState<any>(() => readCache('overview'));
  const [loading, setLoading] = useState<boolean>(() => !readCache('overview'));
  const [refreshing, setRefreshing] = useState(false);
  const [punchBusy, setPunchBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (showSpinner = false) => {
    try {
      setError('');
      if (showSpinner) setRefreshing(true);
      const res = await apiFetch(showSpinner ? '/analytics/overview?refresh=1' : '/analytics/overview');
      setData(res);
      writeCache('overview', res);
      if (typeof res.unreadNotificationsCount === 'number') {
        writeCache('unread_count', res.unreadNotificationsCount);
      }
    } catch (err: any) {
      if (!data) setError(err.message || 'Failed to load overview metrics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const events = ['attendance.updated', 'tasks.updated', 'reports.updated', 'crm.updated', 'employees.updated'];
    const handler = () => load(false);
    events.forEach((ev) => socket.on(ev, handler));
    return () => {
      events.forEach((ev) => socket.off(ev, handler));
    };
  }, [socket, load]);

  const handleQuickPunch = async (type: 'in' | 'out') => {
    setPunchBusy(true);
    try {
      await apiFetch(type === 'in' ? '/attendance/check-in' : '/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await load(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPunchBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-20 w-full" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton h-24 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="skeleton h-72 w-full" />
          <div className="skeleton h-72 w-full" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return <div className="card p-6 text-sm text-red-600">{error}</div>;
  }

  if (!data) return null;

  const { kpis, charts, myTodayAttendance } = data;
  const firstName = user?.profile?.firstName || 'Team';
  const checkedIn = Boolean(myTodayAttendance?.checkInAt);
  const checkedOut = Boolean(myTodayAttendance?.checkOutAt);

  const cards = [
    { label: 'Employees', value: kpis.totalEmployees, icon: Users, tone: 'text-navy-900 dark:text-white' },
    { label: 'Interns', value: kpis.totalInterns, icon: Users, tone: 'text-blue-600' },
    { label: 'Present Today', value: kpis.presentEmployees, icon: UserCheck, tone: 'text-green-600' },
    { label: 'Absent Today', value: kpis.absentEmployees, icon: UserMinus, tone: 'text-red-600' },
    { label: 'Late Arrivals', value: kpis.lateArrivals, icon: Clock, tone: 'text-orange-600' },
    { label: 'Active Tasks', value: kpis.activeTasks, icon: Activity, tone: 'text-blue-600' },
    { label: 'Completed Tasks', value: kpis.completedTasks, icon: CheckCircle2, tone: 'text-green-600' },
    { label: 'Pending Tasks', value: kpis.pendingTasks, icon: Clock, tone: 'text-orange-600' },
    { label: 'Overdue Tasks', value: kpis.overdueTasks, icon: AlertTriangle, tone: 'text-red-600' },
    { label: 'Active Leads', value: kpis.activeSalesLeads, icon: Briefcase, tone: 'text-blue-600' },
    { label: 'Converted Leads', value: kpis.convertedLeads, icon: TrendingUp, tone: 'text-green-600' },
    { label: 'Performance', value: `${kpis.teamPerformance}%`, icon: Activity, tone: 'text-navy-900 dark:text-blue-400' },
  ];

  const TASK_COLORS: Record<string, string> = {
    APPROVED: '#16a34a',
    IN_PROGRESS: '#2563eb',
    ASSIGNED: '#64748b',
    SUBMITTED: '#0284c7',
    CHANGES_REQUESTED: '#ea580c',
    OVERDUE: '#dc2626',
    NEW: '#94a3b8',
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>
      )}

      {/* Quick Actions Banner (Mobile-friendly & Soft) */}
      <div className="card flex flex-col justify-between gap-4 bg-gradient-to-r from-navy-900 to-navy-800 p-5 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium text-blue-200">
            {data.dateIst} • {data.generatedAtIst} IST
          </p>
          <h2 className="mt-0.5 text-lg font-bold sm:text-xl">Welcome back, {firstName}</h2>
          <p className="mt-1 text-xs text-slate-300">
            {!checkedIn
              ? 'You have not checked in yet today.'
              : !checkedOut
                ? `Checked in at ${formatIstTime(myTodayAttendance.checkInAt)} IST (${myTodayAttendance.status})`
                : `Shift completed • Worked ${myTodayAttendance.totalWorkMinutes} mins today`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!checkedIn && (
            <button
              disabled={punchBusy}
              onClick={() => handleQuickPunch('in')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-green-500 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" /> {punchBusy ? 'Checking In...' : 'Check In'}
            </button>
          )}
          {checkedIn && !checkedOut && (
            <button
              disabled={punchBusy}
              onClick={() => handleQuickPunch('out')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-orange-400 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" /> {punchBusy ? 'Checking Out...' : 'Check Out'}
            </button>
          )}
          <Link
            href="/dashboard/reports"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/25"
          >
            <FileText className="h-4 w-4" /> Daily Report
          </Link>
          <Link
            href="/dashboard/ai"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            <Bot className="h-4 w-4" /> Ask TASK AI
          </Link>
          <button
            onClick={() => load(true)}
            title="Refresh live data"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/20"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 12 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="card p-4 hover:shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{c.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${c.tone}`} />
              </div>
              <div className={`mt-2 text-2xl font-bold tracking-tight ${c.tone}`}>{c.value}</div>
            </div>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Attendance Trends (Last 7 Days IST)
          </h3>
          <div className="h-60 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.attendanceTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="present" name="Present" stroke="#16a34a" fill="#16a34a" fillOpacity={0.2} />
                <Area type="monotone" dataKey="late" name="Late" stroke="#ea580c" fill="#ea580c" fillOpacity={0.2} />
                <Area type="monotone" dataKey="absent" name="Absent" stroke="#dc2626" fill="#dc2626" fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Task Completion Distribution
          </h3>
          <div className="h-60 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.taskCompletionTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Tasks" radius={[6, 6, 0, 0]}>
                  {charts.taskCompletionTrends.map((entry: any) => (
                    <Cell key={entry.status} fill={TASK_COLORS[entry.status] || '#2563eb'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Employee Performance Ranking
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.employeePerformance} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="score" name="Score" fill="#2563eb" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Sales Lead Pipeline
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.salesLeadPipeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="stage" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Leads" fill="#0a1628" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Productivity (Hours & Reports)
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.monthlyProductivity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="workHours" name="Work Hours" stroke="#2563eb" strokeWidth={2} />
                <Line type="monotone" dataKey="reportsSubmitted" name="Reports" stroke="#16a34a" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

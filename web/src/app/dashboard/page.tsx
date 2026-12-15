'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock,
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
import { useAuth } from '@/lib/auth-context';

export default function OverviewDashboardPage() {
  const { socket } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await apiFetch('/analytics/overview');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load overview metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const events = ['attendance.updated', 'tasks.updated', 'reports.updated', 'crm.updated', 'employees.updated'];
    events.forEach((ev) => socket.on(ev, load));
    return () => {
      events.forEach((ev) => socket.off(ev, load));
    };
  }, [socket, load]);

  if (loading) {
    return <div className="text-sm text-slate-500">Calculating real-time KPIs from PostgreSQL...</div>;
  }

  if (error || !data) {
    return (
      <div className="card p-6 text-sm text-red-600">
        {error || 'Unable to load dashboard data.'}
      </div>
    );
  }

  const { kpis, charts } = data;
  const cards = [
    { label: 'Total Employees', value: kpis.totalEmployees, icon: Users, tone: 'text-navy-900 dark:text-white' },
    { label: 'Total Interns', value: kpis.totalInterns, icon: Users, tone: 'text-blue-600' },
    { label: 'Present Today', value: kpis.presentEmployees, icon: UserCheck, tone: 'text-green-600' },
    { label: 'Absent Today', value: kpis.absentEmployees, icon: UserMinus, tone: 'text-red-600' },
    { label: 'Late Arrivals', value: kpis.lateArrivals, icon: Clock, tone: 'text-orange-600' },
    { label: 'Active Tasks', value: kpis.activeTasks, icon: Activity, tone: 'text-blue-600' },
    { label: 'Completed Tasks', value: kpis.completedTasks, icon: CheckCircle2, tone: 'text-green-600' },
    { label: 'Pending Tasks', value: kpis.pendingTasks, icon: Clock, tone: 'text-orange-600' },
    { label: 'Overdue Tasks', value: kpis.overdueTasks, icon: AlertTriangle, tone: 'text-red-600' },
    { label: 'Active Sales Leads', value: kpis.activeSalesLeads, icon: Briefcase, tone: 'text-blue-600' },
    { label: 'Converted Leads', value: kpis.convertedLeads, icon: TrendingUp, tone: 'text-green-600' },
    { label: 'Team Performance', value: `${kpis.teamPerformance}%`, icon: Activity, tone: 'text-navy-900 dark:text-blue-400' },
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Operations Overview</h2>
          <p className="text-xs text-slate-500">
            Live database metrics • Date: {data.dateIst} • Updated {data.generatedAtIst} IST
          </p>
        </div>
        <button onClick={load} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh Metrics
        </button>
      </div>

      {/* 12 KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{c.label}</span>
                <Icon className={`h-4 w-4 ${c.tone}`} />
              </div>
              <div className={`mt-2 text-2xl font-bold ${c.tone}`}>{c.value}</div>
            </div>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Attendance Trends (Last 7 Days IST)
          </h3>
          <div className="h-64">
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
          <div className="h-64">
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-navy-900 dark:text-white">
            Employee Performance Ranking
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.employeePerformance} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 11 }} />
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
          <div className="h-64">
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
          <div className="h-64">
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

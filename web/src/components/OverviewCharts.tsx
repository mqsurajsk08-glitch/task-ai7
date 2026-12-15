'use client';

import React from 'react';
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

const TASK_COLORS: Record<string, string> = {
  APPROVED: '#16a34a',
  IN_PROGRESS: '#2563eb',
  ASSIGNED: '#64748b',
  SUBMITTED: '#0284c7',
  CHANGES_REQUESTED: '#ea580c',
  OVERDUE: '#dc2626',
  NEW: '#94a3b8',
};

export default function OverviewCharts({ charts }: { charts: any }) {
  return (
    <>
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
              <BarChart data={charts.taskCompletionTrends} margin={{ right: 12 }}>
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
              <BarChart data={charts.salesLeadPipeline} margin={{ right: 12 }}>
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
    </>
  );
}

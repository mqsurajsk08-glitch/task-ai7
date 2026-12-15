'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, RotateCcw, Send } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatIstDate } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function DailyReportsPage() {
  const { user, socket } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [dateFilter, setDateFilter] = useState('');
  const [showSubmit, setShowSubmit] = useState(false);
  const [form, setForm] = useState({
    workCompleted: '',
    customerCalls: 0,
    meetingsConducted: 0,
    leadsGenerated: 0,
    problemsFaced: '',
    tomorrowPlan: '',
    submit: true,
  });

  const load = useCallback(async () => {
    const qs = dateFilter ? `?date=${dateFilter}` : '';
    const data = await apiFetch<any[]>(`/reports${qs}`);
    setReports(data);
  }, [dateFilter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    socket.on('reports.updated', load);
    return () => {
      socket.off('reports.updated', load);
    };
  }, [socket, load]);

  const canReview = ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'].includes(user?.role.code || '');

  const handleSave = async (e: React.FormEvent, submit: boolean) => {
    e.preventDefault();
    await apiFetch('/reports', {
      method: 'POST',
      body: JSON.stringify({ ...form, submit }),
    });
    setShowSubmit(false);
    load();
  };

  const handleReview = async (id: string, decision: 'APPROVED' | 'CORRECTION_REQUESTED') => {
    const feedback = window.prompt('Feedback for employee:') || '';
    await apiFetch(`/reports/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, feedback }),
    });
    load();
  };

  const handleExport = async () => {
    const csv = await apiFetch<string>(`/reports/export${dateFilter ? `?date=${dateFilter}` : ''}`);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-reports-${dateFilter || 'all'}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Daily Reports Center</h2>
          <p className="text-xs text-slate-500">Review daily work logs, calls, meetings, blockers, and tomorrow&apos;s plan.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowSubmit(true)} className="btn-primary">
            <Send className="h-4 w-4" /> Submit Today&apos;s Report
          </button>
          {canReview && (
            <button onClick={handleExport} className="btn-secondary">
              <Download className="h-4 w-4" /> Export CSV
            </button>
          )}
        </div>
      </div>

      <div className="card flex items-center gap-3 p-4">
        <input type="date" className="input-field w-auto" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
        {dateFilter && (
          <button onClick={() => setDateFilter('')} className="text-xs text-blue-600 hover:underline">Show All</button>
        )}
      </div>

      <div className="space-y-4">
        {reports.map((r) => (
          <div key={r.id} className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-navy-900 dark:text-white">
                  {r.user?.profile ? `${r.user.profile.firstName} ${r.user.profile.lastName}` : r.user?.email}
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    ({r.user?.profile?.designation}) • {formatIstDate(r.reportDate)}
                  </span>
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  r.status === 'APPROVED' ? 'bg-green-100 text-green-700' :
                  r.status === 'CORRECTION_REQUESTED' ? 'bg-red-100 text-red-700' :
                  'bg-blue-100 text-blue-700'
                }`}>{r.status}</span>
                {canReview && r.userId !== user?.id && r.status === 'SUBMITTED' && (
                  <>
                    <button onClick={() => handleReview(r.id, 'APPROVED')} className="btn-primary text-xs py-1 px-2 bg-green-600">
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button onClick={() => handleReview(r.id, 'CORRECTION_REQUESTED')} className="btn-secondary text-xs py-1 px-2 text-orange-600">
                      <RotateCcw className="h-3.5 w-3.5" /> Correction
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
              <div>
                <p className="font-semibold text-slate-500">Work Completed Today</p>
                <p className="mt-0.5">{r.workCompleted}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Tomorrow&apos;s Plan</p>
                <p className="mt-0.5">{r.tomorrowPlan}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-500">
              <span>Calls: <strong>{r.customerCalls}</strong></span>
              <span>Meetings: <strong>{r.meetingsConducted}</strong></span>
              <span>Leads Generated: <strong>{r.leadsGenerated}</strong></span>
              {r.problemsFaced && <span>Blockers: <strong>{r.problemsFaced}</strong></span>}
            </div>
          </div>
        ))}
      </div>

      {showSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => handleSave(e, true)} className="card w-full max-w-lg space-y-3 p-6">
            <h3 className="text-lg font-bold">Daily Work Report</h3>
            <textarea required rows={3} placeholder="Work completed today..." className="input-field" value={form.workCompleted} onChange={(e) => setForm({ ...form, workCompleted: e.target.value })} />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold">Calls</label>
                <input type="number" min={0} className="input-field" value={form.customerCalls} onChange={(e) => setForm({ ...form, customerCalls: Number(e.target.value) })} />
              </div>
              <div>
                <label className="text-[11px] font-semibold">Meetings</label>
                <input type="number" min={0} className="input-field" value={form.meetingsConducted} onChange={(e) => setForm({ ...form, meetingsConducted: Number(e.target.value) })} />
              </div>
              <div>
                <label className="text-[11px] font-semibold">Leads</label>
                <input type="number" min={0} className="input-field" value={form.leadsGenerated} onChange={(e) => setForm({ ...form, leadsGenerated: Number(e.target.value) })} />
              </div>
            </div>
            <input placeholder="Problems faced (optional)" className="input-field" value={form.problemsFaced} onChange={(e) => setForm({ ...form, problemsFaced: e.target.value })} />
            <textarea required rows={2} placeholder="Tomorrow's plan..." className="input-field" value={form.tomorrowPlan} onChange={(e) => setForm({ ...form, tomorrowPlan: e.target.value })} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSubmit(false)} className="btn-secondary">Cancel</button>
              <button type="button" onClick={(e) => handleSave(e as any, false)} className="btn-secondary">Save Draft</button>
              <button type="submit" className="btn-primary">Submit Report</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

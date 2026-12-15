'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, RotateCcw, Send } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatIstDate } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function DailyReportsPage() {
  const { user, socket } = useAuth();
  const [dateFilter, setDateFilter] = useState('');
  const [reports, setReports] = useState<any[]>(() => readCache('reports_') || []);
  const [loading, setLoading] = useState<boolean>(() => !readCache('reports_'));
  const [showSubmit, setShowSubmit] = useState(false);
  const [reviewModal, setReviewModal] = useState<{ id: string; decision: 'APPROVED' | 'CORRECTION_REQUESTED' } | null>(null);
  const [feedback, setFeedback] = useState('');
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
    try {
      const qs = dateFilter ? `?date=${dateFilter}` : '';
      const data = await apiFetch<any[]>(`/reports${qs}`);
      setReports(data);
      writeCache(`reports_${dateFilter}`, data);
    } finally {
      setLoading(false);
    }
  }, [dateFilter]);

  useEffect(() => {
    const cached = readCache<any[]>(`reports_${dateFilter}`);
    if (cached) setReports(cached);
    load();
  }, [load, dateFilter]);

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

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    await apiFetch(`/reports/${reviewModal.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: reviewModal.decision, feedback }),
    });
    setReviewModal(null);
    setFeedback('');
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Daily Reports Center</h2>
          <p className="text-xs text-slate-500">Review daily work logs, calls, meetings, blockers, and tomorrow&apos;s plan.</p>
        </div>
        <div className="flex flex-wrap gap-2">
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
          <button onClick={() => setDateFilter('')} className="text-xs font-semibold text-blue-600 hover:underline">Show All</button>
        )}
      </div>

      <div className="space-y-4">
        {loading ? (
          Array.from({ length: 2 }).map((_, i) => <div key={i} className="skeleton h-32 w-full" />)
        ) : reports.length === 0 ? (
          <div className="card p-8 text-center text-xs text-slate-400">No daily reports found.</div>
        ) : (
          reports.map((r) => (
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
                      <button onClick={() => setReviewModal({ id: r.id, decision: 'APPROVED' })} className="btn-primary text-xs py-1 px-2.5 bg-green-600">
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button onClick={() => setReviewModal({ id: r.id, decision: 'CORRECTION_REQUESTED' })} className="btn-secondary text-xs py-1 px-2.5 text-orange-600">
                        <RotateCcw className="h-3.5 w-3.5" /> Correction
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-800">
                  <p className="font-semibold text-slate-500">Work Completed Today</p>
                  <p className="mt-1">{r.workCompleted}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-800">
                  <p className="font-semibold text-slate-500">Tomorrow&apos;s Plan</p>
                  <p className="mt-1">{r.tomorrowPlan}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                <span>Calls: <strong>{r.customerCalls}</strong></span>
                <span>Meetings: <strong>{r.meetingsConducted}</strong></span>
                <span>Leads Generated: <strong>{r.leadsGenerated}</strong></span>
                {r.problemsFaced && <span>Blockers: <strong>{r.problemsFaced}</strong></span>}
              </div>
            </div>
          ))
        )}
      </div>

      {showSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form onSubmit={(e) => handleSave(e, true)} className="card w-full max-w-lg space-y-3 p-6 max-h-[90vh] overflow-y-auto">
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
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setShowSubmit(false)} className="btn-secondary">Cancel</button>
              <button type="button" onClick={(e) => handleSave(e as any, false)} className="btn-secondary">Save Draft</button>
              <button type="submit" className="btn-primary">Submit Report</button>
            </div>
          </form>
        </div>
      )}

      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form onSubmit={submitReview} className="card w-full max-w-md space-y-3 p-6">
            <h3 className="text-lg font-bold">
              {reviewModal.decision === 'APPROVED' ? 'Approve Daily Report' : 'Request Report Corrections'}
            </h3>
            <textarea rows={3} placeholder="Manager feedback for employee..." className="input-field" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewModal(null)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Confirm</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

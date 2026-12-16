'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, Check, Clock, Download, LogIn, LogOut, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatIstDate, formatIstTime } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function AttendancePage() {
  const { user, socket } = useAuth();
  const [dateFilter, setDateFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [today, setToday] = useState<any>(() => readCache('att_today'));
  const [records, setRecords] = useState<any[]>(() => readCache('att_records_') || []);
  const [leaves, setLeaves] = useState<any[]>(() => readCache('att_leaves') || []);
  const [corrections, setCorrections] = useState<any[]>(() => readCache('att_corrections') || []);
  const [departments, setDepartments] = useState<any[]>(() => readCache('departments_list') || []);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ leaveType: 'CASUAL', startDate: '', endDate: '', totalDays: 1, reason: '' });
  const [corrForm, setCorrForm] = useState({ requestDate: '', reason: '' });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const ws = await apiFetch<any>('/attendance/workspace');
      setToday(ws.today);
      setRecords(ws.records || []);
      setLeaves(ws.leaves || []);
      setCorrections(ws.corrections || []);
      setDepartments(ws.departments || []);
      writeCache('att_today', ws.today);
      writeCache('att_records__', ws.records || []);
      writeCache('att_leaves', ws.leaves || []);
      writeCache('att_corrections', ws.corrections || []);
      writeCache('departments_list', ws.departments || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredRecords = records.filter((r) => {
    if (dateFilter && String(r.attendanceDate).slice(0, 10) !== dateFilter) return false;
    if (deptFilter && r.user?.profile?.department?.id !== deptFilter) return false;
    return true;
  });

  useEffect(() => {
    if (!socket) return;
    socket.on('attendance.updated', load);
    return () => {
      socket.off('attendance.updated', load);
    };
  }, [socket, load]);

  const canApprove = ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'].includes(user?.role.code || '');

  const handleCheckIn = async () => {
    setError('');
    try {
      await apiFetch('/attendance/check-in', { method: 'POST', body: JSON.stringify({}) });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCheckOut = async () => {
    setError('');
    try {
      await apiFetch('/attendance/check-out', { method: 'POST', body: JSON.stringify({}) });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleBreak = async (onBreak: boolean) => {
    setError('');
    try {
      await apiFetch(onBreak ? '/attendance/break/end' : '/attendance/break/start', { method: 'POST' });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/attendance/leaves', { method: 'POST', body: JSON.stringify(leaveForm) });
    setShowLeaveModal(false);
    setLeaveForm({ leaveType: 'CASUAL', startDate: '', endDate: '', totalDays: 1, reason: '' });
    load();
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/attendance/corrections', { method: 'POST', body: JSON.stringify(corrForm) });
    setShowCorrectionModal(false);
    setCorrForm({ requestDate: '', reason: '' });
    load();
  };

  const handleExport = async () => {
    const month = new Date().toISOString().slice(0, 7);
    const csv = await apiFetch<string>(`/attendance/export?month=${month}`);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${month}.csv`;
    a.click();
  };

  const reviewLeave = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    await apiFetch(`/attendance/leaves/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    load();
  };

  const reviewCorrection = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    await apiFetch(`/attendance/corrections/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    load();
  };

  const onBreak = Boolean(today?.record?.currentBreakStart);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Attendance, Leaves & Corrections</h2>
          <p className="text-xs text-slate-500">All timestamps stored in UTC and displayed in Asia/Kolkata (IST).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!today?.record?.checkInAt && (
            <button onClick={handleCheckIn} className="btn-primary bg-green-600 hover:bg-green-700">
              <LogIn className="h-4 w-4" /> Check In
            </button>
          )}
          {today?.record?.checkInAt && !today?.record?.checkOutAt && (
            <>
              <button onClick={() => handleBreak(onBreak)} className="btn-secondary">
                {onBreak ? 'End Break' : 'Start Break'}
              </button>
              <button onClick={handleCheckOut} className="btn-primary">
                <LogOut className="h-4 w-4" /> Check Out
              </button>
            </>
          )}
          <button onClick={() => setShowLeaveModal(true)} className="btn-secondary">
            <CalendarPlus className="h-4 w-4" /> Leave
          </button>
          <button onClick={() => setShowCorrectionModal(true)} className="btn-secondary">
            Fix Punch
          </button>
          {canApprove && (
            <button onClick={handleExport} className="btn-secondary">
              <Download className="h-4 w-4" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {/* Filters */}
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <input type="date" className="input-field w-auto" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
        <select className="input-field w-auto min-w-[180px]" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {(dateFilter || deptFilter) && (
          <button onClick={() => { setDateFilter(''); setDeptFilter(''); }} className="text-xs font-semibold text-blue-600 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {filteredRecords.map((r) => (
          <div key={r.id} className="card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">{r.user?.profile ? `${r.user.profile.firstName} ${r.user.profile.lastName}` : r.user?.email}</p>
                <p className="text-xs text-slate-500">{formatIstDate(r.attendanceDate)}</p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                r.status === 'PRESENT' ? 'bg-green-100 text-green-700' :
                r.status === 'LATE' ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-700'
              }`}>{r.status}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>In: {formatIstTime(r.checkInAt)} • Out: {formatIstTime(r.checkOutAt)}</span>
              <span>Work: {r.totalWorkMinutes}m</span>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Attendance Table */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-navy-800">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Check In (IST)</th>
              <th className="px-4 py-3">Check Out (IST)</th>
              <th className="px-4 py-3">Work / Break</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredRecords.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold">
                    {r.user?.profile ? `${r.user.profile.firstName} ${r.user.profile.lastName}` : r.user?.email}
                  </div>
                  <div className="text-xs text-slate-500">{r.user?.profile?.department?.name}</div>
                </td>
                <td className="px-4 py-3 text-xs">{formatIstDate(r.attendanceDate)}</td>
                <td className="px-4 py-3 text-xs">{formatIstTime(r.checkInAt)}</td>
                <td className="px-4 py-3 text-xs">{formatIstTime(r.checkOutAt)}</td>
                <td className="px-4 py-3 text-xs">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {r.totalWorkMinutes}m</span>
                  <span className="ml-2 text-slate-400">Break: {r.totalBreakMinutes}m</span>
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    r.status === 'PRESENT' ? 'bg-green-100 text-green-700' :
                    r.status === 'LATE' ? 'bg-orange-100 text-orange-700' :
                    'bg-slate-100 text-slate-700'
                  }`}>{r.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Leaves & Corrections */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="card p-5 space-y-3">
          <h3 className="text-sm font-bold">Leave Requests</h3>
          {leaves.length === 0 ? (
            <p className="text-xs text-slate-400">No leave requests found.</p>
          ) : (
            leaves.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold">
                    {l.user?.profile ? `${l.user.profile.firstName} ${l.user.profile.lastName}` : l.user?.email} • {l.leaveType}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatIstDate(l.startDate)} → {formatIstDate(l.endDate)} ({l.totalDays}d) • {l.reason}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold">{l.status}</span>
                  {canApprove && l.status === 'PENDING' && (
                    <>
                      <button onClick={() => reviewLeave(l.id, 'APPROVED')} className="rounded-lg bg-green-600 p-1.5 text-white"><Check className="h-3.5 w-3.5" /></button>
                      <button onClick={() => reviewLeave(l.id, 'REJECTED')} className="rounded-lg bg-red-600 p-1.5 text-white"><X className="h-3.5 w-3.5" /></button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="card p-5 space-y-3">
          <h3 className="text-sm font-bold">Attendance Correction Requests</h3>
          {corrections.length === 0 ? (
            <p className="text-xs text-slate-400">No correction requests found.</p>
          ) : (
            corrections.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold">
                    {c.user?.profile ? `${c.user.profile.firstName} ${c.user.profile.lastName}` : c.user?.email}
                  </p>
                  <p className="text-xs text-slate-500">
                    Date: {formatIstDate(c.requestDate)} • {c.reason}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold">{c.status}</span>
                  {canApprove && c.status === 'PENDING' && (
                    <>
                      <button onClick={() => reviewCorrection(c.id, 'APPROVED')} className="rounded-lg bg-green-600 p-1.5 text-white"><Check className="h-3.5 w-3.5" /></button>
                      <button onClick={() => reviewCorrection(c.id, 'REJECTED')} className="rounded-lg bg-red-600 p-1.5 text-white"><X className="h-3.5 w-3.5" /></button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form onSubmit={submitLeave} className="card w-full max-w-md space-y-3 rounded-b-none p-5 max-h-[92vh] overflow-y-auto sm:rounded-2xl sm:p-6">
            <h3 className="text-lg font-bold">Request Leave</h3>
            <select className="input-field" value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}>
              <option value="CASUAL">Casual Leave</option>
              <option value="SICK">Sick Leave</option>
              <option value="EARNED">Earned Leave</option>
              <option value="COMP_OFF">Comp Off</option>
              <option value="UNPAID">Unpaid Leave</option>
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input required type="date" className="input-field" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} />
              <input required type="date" className="input-field" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} />
            </div>
            <input required type="number" step="0.5" min={0.5} placeholder="Total Days" className="input-field" value={leaveForm.totalDays} onChange={(e) => setLeaveForm({ ...leaveForm, totalDays: Number(e.target.value) })} />
            <textarea required rows={2} placeholder="Reason" className="input-field" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowLeaveModal(false)} className="btn-secondary w-full sm:w-auto">Cancel</button>
              <button type="submit" className="btn-primary w-full sm:w-auto">Submit Request</button>
            </div>
          </form>
        </div>
      )}

      {showCorrectionModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form onSubmit={submitCorrection} className="card w-full max-w-md space-y-3 rounded-b-none p-5 max-h-[92vh] overflow-y-auto sm:rounded-2xl sm:p-6">
            <h3 className="text-lg font-bold">Attendance Correction</h3>
            <input required type="date" className="input-field" value={corrForm.requestDate} onChange={(e) => setCorrForm({ ...corrForm, requestDate: e.target.value })} />
            <textarea required rows={3} placeholder="Reason & actual check-in/out times" className="input-field" value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowCorrectionModal(false)} className="btn-secondary w-full sm:w-auto">Cancel</button>
              <button type="submit" className="btn-primary w-full sm:w-auto">Submit Request</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

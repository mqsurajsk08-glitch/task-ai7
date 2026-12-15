'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, MessageSquare, Plus, RotateCcw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatIstDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function TasksPage() {
  const { user, socket } = useAuth();
  const [tasks, setTasks] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [commentText, setCommentText] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '',
    instructions: '',
    priority: 'MEDIUM',
    deadline: '',
    assigneeIds: [] as string[],
  });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const [taskList, empList] = await Promise.all([
        apiFetch<any[]>(`/tasks${qs}`),
        apiFetch<any[]>('/employees'),
      ]);
      setTasks(taskList);
      setEmployees(empList);
    } catch (err: any) {
      setError(err.message);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    socket.on('tasks.updated', load);
    return () => {
      socket.off('tasks.updated', load);
    };
  }, [socket, load]);

  const canCreate = ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'].includes(user?.role.code || '');

  const openDetails = async (id: string) => {
    const detail = await apiFetch(`/tasks/${id}`);
    setSelected(detail);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          deadline: new Date(form.deadline).toISOString(),
        }),
      });
      setShowCreate(false);
      setForm({ title: '', instructions: '', priority: 'MEDIUM', deadline: '', assigneeIds: [] });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReview = async (taskId: string, decision: 'APPROVED' | 'CHANGES_REQUESTED') => {
    const notes = window.prompt(`Enter review notes for ${decision}:`) || '';
    await apiFetch(`/tasks/${taskId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, qualityRating: decision === 'APPROVED' ? 5 : undefined, reviewNotes: notes }),
    });
    load();
    if (selected?.id === taskId) openDetails(taskId);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !commentText.trim()) return;
    await apiFetch(`/tasks/${selected.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: commentText }),
    });
    setCommentText('');
    openDetails(selected.id);
  };

  const handleProgress = async (taskId: string, progress: number) => {
    await apiFetch(`/tasks/${taskId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({ progress }),
    });
    load();
    if (selected?.id === taskId) openDetails(taskId);
  };

  const badgeClass = (status: string) => {
    if (status === 'APPROVED') return 'bg-green-100 text-green-700';
    if (status === 'OVERDUE') return 'bg-red-100 text-red-700';
    if (status === 'SUBMITTED') return 'bg-blue-100 text-blue-700';
    return 'bg-orange-100 text-orange-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Task Operations</h2>
          <p className="text-xs text-slate-500">Assign, monitor progress, review deliverables, and track overdue deadlines.</p>
        </div>
        {canCreate && (
          <button onClick={() => setShowCreate(true)} className="btn-primary">
            <Plus className="h-4 w-4" /> Create & Assign Task
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <div className="flex flex-wrap gap-2">
        {['', 'ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'OVERDUE'].map((s) => (
          <button
            key={s || 'ALL'}
            onClick={() => setStatusFilter(s)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              statusFilter === s
                ? 'bg-navy-900 text-white dark:bg-blue-600'
                : 'bg-white text-slate-600 border border-slate-200 dark:bg-navy-900 dark:border-slate-800 dark:text-slate-300'
            }`}
          >
            {s || 'All Tasks'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {tasks.map((t) => (
            <div
              key={t.id}
              onClick={() => openDetails(t.id)}
              className={`card cursor-pointer p-4 transition hover:border-blue-500 ${selected?.id === t.id ? 'ring-2 ring-blue-600' : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-blue-600">{t.code}</span>
                  <h3 className="text-sm font-bold text-navy-900 dark:text-white">{t.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{t.instructions}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass(t.status)}`}>
                  {t.status}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Assignees: {t.assignments.map((a: any) => a.user.profile?.firstName || a.user.email).join(', ')}
                </span>
                <span>Priority: <strong>{t.priority}</strong> • Due: {formatIstDateTime(t.deadline)}</span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-navy-800">
                <div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${t.progress}%` }} />
              </div>
            </div>
          ))}
        </div>

        {/* Details Panel */}
        <div className="card p-5 space-y-4">
          {!selected ? (
            <p className="text-xs text-slate-400">Select a task to inspect details, approve work, or post comments.</p>
          ) : (
            <>
              <div>
                <span className="text-xs font-bold text-blue-600">{selected.code}</span>
                <h3 className="text-base font-bold">{selected.title}</h3>
                <p className="mt-1 text-xs text-slate-500">{selected.instructions}</p>
              </div>
              <div className="space-y-1 text-xs">
                <p>Status: <strong>{selected.status}</strong> ({selected.progress}%)</p>
                <p>Deadline: {formatIstDateTime(selected.deadline)}</p>
                <p>Created By: {selected.createdBy?.profile?.firstName} {selected.createdBy?.profile?.lastName}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button onClick={() => handleProgress(selected.id, Math.min(100, selected.progress + 25))} className="btn-secondary text-xs py-1 px-2.5">
                  +25% Progress
                </button>
                {canCreate && (
                  <>
                    <button onClick={() => handleReview(selected.id, 'APPROVED')} className="btn-primary text-xs py-1 px-2.5 bg-green-600 hover:bg-green-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button onClick={() => handleReview(selected.id, 'CHANGES_REQUESTED')} className="btn-secondary text-xs py-1 px-2.5 text-orange-600">
                      <RotateCcw className="h-3.5 w-3.5" /> Request Fix
                    </button>
                  </>
                )}
              </div>

              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <h4 className="mb-2 flex items-center gap-1 text-xs font-bold"><MessageSquare className="h-3.5 w-3.5" /> Comments</h4>
                <div className="max-h-40 space-y-2 overflow-y-auto">
                  {selected.comments?.map((c: any) => (
                    <div key={c.id} className="rounded bg-slate-50 p-2 text-xs dark:bg-navy-800">
                      <span className="font-semibold">{c.user?.profile?.firstName || c.user?.email}: </span>
                      <span>{c.content}</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddComment} className="mt-2 flex gap-2">
                  <input className="input-field text-xs" placeholder="Write a comment..." value={commentText} onChange={(e) => setCommentText(e.target.value)} />
                  <button type="submit" className="btn-primary text-xs">Send</button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCreate} className="card w-full max-w-lg space-y-3 p-6">
            <h3 className="text-lg font-bold">Create & Assign Task</h3>
            <input required placeholder="Task Title" className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <textarea required rows={3} placeholder="Detailed Instructions" className="input-field" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <select className="input-field" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
              <input required type="datetime-local" className="input-field" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Assign Employees (hold Ctrl for multiple)</label>
              <select
                multiple
                required
                className="input-field h-32"
                value={form.assigneeIds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    assigneeIds: Array.from(e.target.selectedOptions).map((o) => o.value),
                  })
                }
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.profile ? `${emp.profile.firstName} ${emp.profile.lastName} (${emp.profile.employeeCode})` : emp.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Assign Task</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatIstDateTime } from '@/lib/format';

export default function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');
  const [logs, setLogs] = useState<any[]>(() => readCache('audit_logs') || []);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const qs = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : '';
      const res = await apiFetch<any>(`/audit-logs${qs}`);
      setLogs(res.items || []);
      if (!actionFilter) writeCache('audit_logs', res.items || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, [actionFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-navy-900 dark:text-white">
            <ShieldCheck className="h-5 w-5 text-blue-600" /> Security & Audit Trail
          </h2>
          <p className="text-xs text-slate-500">Immutable operational audit log for logins, role changes, approvals, and TASK AI actions.</p>
        </div>
        <input
          placeholder="Filter by action (e.g. LOGIN, TASK, AI)..."
          className="input-field w-full sm:w-64"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        />
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {/* Mobile Audit Cards */}
      <div className="space-y-3 md:hidden">
        {logs.map((l) => (
          <div key={l.id} className="card space-y-1.5 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-blue-600">{l.action}</span>
              <span className="text-[11px] text-slate-400">{formatIstDateTime(l.createdAt)}</span>
            </div>
            <div className="text-slate-700 dark:text-slate-200">
              {l.actorEmail || 'System'} • <span className="font-semibold">{l.actorRole || '—'}</span>
            </div>
            <div className="text-[11px] text-slate-500">Entity: {l.entityType}</div>
            {l.metadata && (
              <div className="truncate rounded bg-slate-50 p-1.5 font-mono text-[10px] text-slate-500 dark:bg-navy-800">
                {JSON.stringify(l.metadata)}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Audit Table */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-navy-800">
            <tr>
              <th className="px-4 py-3">Timestamp (IST)</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3 whitespace-nowrap">{formatIstDateTime(l.createdAt)}</td>
                <td className="px-4 py-3">{l.actorEmail || 'System'}</td>
                <td className="px-4 py-3 font-semibold">{l.actorRole || '—'}</td>
                <td className="px-4 py-3 font-mono text-blue-600">{l.action}</td>
                <td className="px-4 py-3">{l.entityType}</td>
                <td className="px-4 py-3 max-w-xs truncate font-mono text-[11px] text-slate-500">
                  {l.metadata ? JSON.stringify(l.metadata) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

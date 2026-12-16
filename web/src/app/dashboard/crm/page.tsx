'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PhoneCall, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatCurrencyInr, formatIstDate } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

const LEAD_STAGES = [
  'NEW_LEAD',
  'CONTACTED',
  'INTERESTED',
  'MEETING_SCHEDULED',
  'MEETING_COMPLETED',
  'PROPOSAL_SHARED',
  'NEGOTIATION',
  'WON',
  'LOST',
];

export default function CrmPage() {
  const { socket } = useAuth();
  const [leads, setLeads] = useState<any[]>(() => readCache('crm_leads') || []);
  const [analytics, setAnalytics] = useState<any>(() => readCache('crm_analytics'));
  const [selected, setSelected] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [activityForm, setActivityForm] = useState({ activityType: 'CALL', summary: '', outcome: '', nextFollowUpDate: '', newStatus: '' });
  const [form, setForm] = useState({
    customerName: '',
    companyName: '',
    contactNumber: '',
    email: '',
    location: '',
    industry: '',
    productInterest: '',
    leadSource: '',
    estimatedDealValue: 0,
    nextFollowUpDate: '',
    notes: '',
  });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const ws = await apiFetch<any>('/crm/workspace');
      setLeads(ws.leads || []);
      setAnalytics(ws.analytics);
      writeCache('crm_leads', ws.leads || []);
      writeCache('crm_analytics', ws.analytics);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  const filteredLeads = leads.filter((l) => {
    if (stageFilter && l.status !== stageFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (l.customerName || '').toLowerCase().includes(q) ||
      (l.companyName || '').toLowerCase().includes(q) ||
      (l.leadCode || '').toLowerCase().includes(q) ||
      (l.contactNumber || '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    socket.on('crm.updated', load);
    return () => {
      socket.off('crm.updated', load);
    };
  }, [socket, load]);

  const openLead = async (id: string) => {
    const detail = await apiFetch(`/crm/leads/${id}`);
    setSelected(detail);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/crm/leads', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || undefined,
          nextFollowUpDate: form.nextFollowUpDate ? new Date(form.nextFollowUpDate).toISOString() : undefined,
        }),
      });
      setShowCreate(false);
      setForm({
        customerName: '',
        companyName: '',
        contactNumber: '',
        email: '',
        location: '',
        industry: '',
        productInterest: '',
        leadSource: '',
        estimatedDealValue: 0,
        nextFollowUpDate: '',
        notes: '',
      });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    await apiFetch(`/crm/leads/${selected.id}/activities`, {
      method: 'POST',
      body: JSON.stringify({
        activityType: activityForm.activityType,
        summary: activityForm.summary,
        outcome: activityForm.outcome || undefined,
        nextFollowUpDate: activityForm.nextFollowUpDate ? new Date(activityForm.nextFollowUpDate).toISOString() : undefined,
        newStatus: activityForm.newStatus || undefined,
      }),
    });
    setActivityForm({ activityType: 'CALL', summary: '', outcome: '', nextFollowUpDate: '', newStatus: '' });
    openLead(selected.id);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Sales CRM & Lead Pipeline</h2>
          <p className="text-xs text-slate-500">Track customer pipeline, duplicate detection, follow-ups, and conversion value.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          <Plus className="h-4 w-4" /> Add Sales Lead
        </button>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {analytics && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <div className="card p-4"><span className="text-xs text-slate-500">Total Leads</span><p className="mt-1 text-2xl font-bold">{analytics.totalLeads}</p></div>
          <div className="card p-4"><span className="text-xs text-slate-500">Active Pipeline</span><p className="mt-1 text-2xl font-bold text-blue-600">{analytics.activeCount}</p></div>
          <div className="card p-4"><span className="text-xs text-slate-500">Won Deals</span><p className="mt-1 text-2xl font-bold text-green-600">{analytics.wonCount}</p></div>
          <div className="card p-4"><span className="text-xs text-slate-500">Conversion Rate</span><p className="mt-1 text-2xl font-bold">{analytics.conversionRate}%</p></div>
          <div className="card p-4"><span className="text-xs text-slate-500">Pipeline Value</span><p className="mt-1 text-xl font-bold">{formatCurrencyInr(analytics.totalPipelineValue)}</p></div>
        </div>
      )}

      <div className="card flex flex-wrap gap-3 p-4">
        <div className="flex-1 min-w-[200px]">
          <input type="search" className="input-field" placeholder="Search leads by name, company, code, phone..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input-field w-auto" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
          <option value="">All Pipeline Stages</option>
          {LEAD_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {filteredLeads.map((l) => (
            <div key={l.id} onClick={() => openLead(l.id)} className={`card cursor-pointer p-4 transition hover:border-blue-500 ${selected?.id === l.id ? 'ring-2 ring-blue-600' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-blue-600">{l.leadCode}</span>
                  <h3 className="text-sm font-bold">{l.customerName} {l.companyName ? `— ${l.companyName}` : ''}</h3>
                  <p className="text-xs text-slate-500">{l.contactNumber} • {l.email || 'No email'} • {l.location || '—'}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  l.status === 'WON' ? 'bg-green-100 text-green-700' :
                  l.status === 'LOST' ? 'bg-red-100 text-red-700' :
                  'bg-blue-100 text-blue-700'
                }`}>{l.status}</span>
              </div>
              <div className="mt-2 flex flex-wrap justify-between text-xs text-slate-500">
                <span>Value: <strong>{formatCurrencyInr(l.estimatedDealValue)}</strong> • Product: {l.productInterest || '—'}</span>
                <span>Next Follow-Up: {formatIstDate(l.nextFollowUpDate)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="card p-5 space-y-4">
          {!selected ? (
            <p className="text-xs text-slate-400">Select a lead to log calls, meetings, follow-ups, or update pipeline stage.</p>
          ) : (
            <>
              <div>
                <span className="text-xs font-bold text-blue-600">{selected.leadCode}</span>
                <h3 className="text-base font-bold">{selected.customerName}</h3>
                <p className="text-xs text-slate-500">{selected.companyName} • {selected.industry}</p>
              </div>
              <form onSubmit={handleAddActivity} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <h4 className="flex items-center gap-1 text-xs font-bold"><PhoneCall className="h-3.5 w-3.5" /> Log Interaction</h4>
                <div className="grid grid-cols-2 gap-2">
                  <select className="input-field text-xs" value={activityForm.activityType} onChange={(e) => setActivityForm({ ...activityForm, activityType: e.target.value })}>
                    <option value="CALL">Call</option>
                    <option value="MEETING">Meeting</option>
                    <option value="FOLLOW_UP">Follow-up</option>
                    <option value="EMAIL">Email</option>
                    <option value="NOTE">Note</option>
                  </select>
                  <select className="input-field text-xs" value={activityForm.newStatus} onChange={(e) => setActivityForm({ ...activityForm, newStatus: e.target.value })}>
                    <option value="">Keep Stage</option>
                    {LEAD_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <input required placeholder="Interaction summary" className="input-field text-xs" value={activityForm.summary} onChange={(e) => setActivityForm({ ...activityForm, summary: e.target.value })} />
                <input placeholder="Outcome / Next steps" className="input-field text-xs" value={activityForm.outcome} onChange={(e) => setActivityForm({ ...activityForm, outcome: e.target.value })} />
                <input type="date" className="input-field text-xs" value={activityForm.nextFollowUpDate} onChange={(e) => setActivityForm({ ...activityForm, nextFollowUpDate: e.target.value })} />
                <button type="submit" className="btn-primary w-full text-xs">Save Activity</button>
              </form>
              <div className="max-h-52 space-y-2 overflow-y-auto border-t border-slate-200 pt-3 dark:border-slate-800">
                {selected.activities?.map((a: any) => (
                  <div key={a.id} className="rounded bg-slate-50 p-2 text-xs dark:bg-navy-800">
                    <div className="font-semibold">{a.activityType} • {a.user?.profile?.firstName}</div>
                    <div>{a.summary}</div>
                    {a.outcome && <div className="text-slate-500">Outcome: {a.outcome}</div>}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <form onSubmit={handleCreate} className="card w-full max-w-lg space-y-3 rounded-b-none p-5 max-h-[92vh] overflow-y-auto sm:rounded-2xl sm:p-6">
            <h3 className="text-lg font-bold">New Sales Lead</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input required placeholder="Customer Name" className="input-field" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} />
              <input placeholder="Company Name" className="input-field" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input required placeholder="Contact Number" className="input-field" value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} />
              <input type="email" placeholder="Email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input placeholder="Location" className="input-field" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              <input placeholder="Industry" className="input-field" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input placeholder="Product Interest" className="input-field" value={form.productInterest} onChange={(e) => setForm({ ...form, productInterest: e.target.value })} />
              <input placeholder="Lead Source" className="input-field" value={form.leadSource} onChange={(e) => setForm({ ...form, leadSource: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input type="number" min={0} placeholder="Deal Value (INR)" className="input-field" value={form.estimatedDealValue} onChange={(e) => setForm({ ...form, estimatedDealValue: Number(e.target.value) })} />
              <input type="date" className="input-field" value={form.nextFollowUpDate} onChange={(e) => setForm({ ...form, nextFollowUpDate: e.target.value })} />
            </div>
            <textarea placeholder="Notes" className="input-field" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary w-full sm:w-auto">Cancel</button>
              <button type="submit" className="btn-primary w-full sm:w-auto">Create Lead</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

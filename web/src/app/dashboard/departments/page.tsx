'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { useAuth } from '@/lib/auth-context';

export default function DepartmentsPage() {
  const { user } = useAuth();
  const [departments, setDepartments] = useState<any[]>(() => readCache('departments_list') || []);
  const [employees, setEmployees] = useState<any[]>(() => readCache('employees_all') || []);
  const [deptForm, setDeptForm] = useState({ name: '', code: '', description: '' });
  const [teamForm, setTeamForm] = useState({ name: '', departmentId: '', managerId: '', description: '' });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [depts, emps] = await Promise.all([apiFetch('/departments'), apiFetch('/employees')]);
      setDepartments(depts);
      setEmployees(emps);
      writeCache('departments_list', depts);
      writeCache('employees_all', emps);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const canManage = user?.role.code === 'SUPER_ADMIN' || user?.role.code === 'HR_ADMIN';

  const createDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/departments', { method: 'POST', body: JSON.stringify(deptForm) });
      setDeptForm({ name: '', code: '', description: '' });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const createTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/teams', {
        method: 'POST',
        body: JSON.stringify({ ...teamForm, managerId: teamForm.managerId || undefined }),
      });
      setTeamForm({ name: '', departmentId: '', managerId: '', description: '' });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Departments & Teams</h2>
        <p className="text-xs text-slate-500">Organize AI7 engineering, operations, and sales pods.</p>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {canManage && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={createDept} className="card space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold"><Building2 className="h-4 w-4 text-blue-600" /> Create Department</h3>
            <div className="grid grid-cols-3 gap-2">
              <input required placeholder="Department Name" className="input-field col-span-2" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} />
              <input required placeholder="Code (e.g. RND)" className="input-field" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} />
            </div>
            <input placeholder="Description" className="input-field" value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} />
            <button type="submit" className="btn-primary"><Plus className="h-4 w-4" /> Create Department</button>
          </form>

          <form onSubmit={createTeam} className="card space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold"><Users className="h-4 w-4 text-blue-600" /> Create Team Pod</h3>
            <input required placeholder="Team Name" className="input-field" value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select required className="input-field" value={teamForm.departmentId} onChange={(e) => setTeamForm({ ...teamForm, departmentId: e.target.value })}>
                <option value="">Select Department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select className="input-field" value={teamForm.managerId} onChange={(e) => setTeamForm({ ...teamForm, managerId: e.target.value })}>
                <option value="">Assign Team Manager</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.profile ? `${e.profile.firstName} ${e.profile.lastName}` : e.email}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn-primary"><Plus className="h-4 w-4" /> Create Team</button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {departments.map((d) => (
          <div key={d.id} className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="rounded bg-navy-900 px-2 py-0.5 text-xs font-bold text-white">{d.code}</span>
              <span className="text-xs text-slate-500">{d._count?.employees ?? 0} member(s)</span>
            </div>
            <h4 className="text-base font-bold text-navy-900 dark:text-white">{d.name}</h4>
            <p className="text-xs text-slate-500">{d.description || 'No description'}</p>
            <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase text-slate-400">Teams</p>
              {d.teams?.length ? (
                <ul className="mt-1 space-y-1">
                  {d.teams.map((t: any) => (
                    <li key={t.id} className="text-xs text-slate-700 dark:text-slate-300">
                      • {t.name} {t.manager?.profile ? `(Lead: ${t.manager.profile.firstName})` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-slate-400">No teams yet</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

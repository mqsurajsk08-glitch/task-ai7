'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { GraduationCap, Shield, UserCheck, UserPlus, UserX } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatIstDate } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function EmployeesPage() {
  const { user, refreshUser } = useAuth();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'EMPLOYEE' | 'INTERN'>('ALL');
  const [employees, setEmployees] = useState<any[]>(() => readCache('employees_all') || []);
  const [departments, setDepartments] = useState<any[]>(() => readCache('departments_list') || []);
  const [schedules, setSchedules] = useState<any[]>(() => readCache('schedules_list') || []);
  const [createMode, setCreateMode] = useState<'EMPLOYEE' | 'INTERN' | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    email: '',
    password: '',
    roleCode: 'EMPLOYEE',
    firstName: '',
    lastName: '',
    designation: '',
    phone: '',
    employmentType: 'FULL_TIME',
    departmentId: '',
    managerId: '',
    workScheduleId: '',
    joiningDate: '',
  });

  const load = useCallback(async () => {
    try {
      const ws = await apiFetch<any>('/employees/workspace');
      setEmployees(ws.employees || []);
      setDepartments(ws.departments || []);
      setSchedules(ws.schedules || []);
      writeCache('employees_all', ws.employees || []);
      writeCache('departments_list', ws.departments || []);
      writeCache('schedules_list', ws.schedules || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  const filteredEmployees = employees.filter((emp) => {
    const isIntern = emp.profile?.employmentType === 'INTERN';
    if (typeFilter === 'INTERN' && !isIntern) return false;
    if (typeFilter === 'EMPLOYEE' && isIntern) return false;
    if (deptFilter && emp.profile?.departmentId !== deptFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const full = `${emp.profile?.firstName || ''} ${emp.profile?.lastName || ''}`.toLowerCase();
    return (
      full.includes(q) ||
      emp.email.toLowerCase().includes(q) ||
      (emp.profile?.employeeCode || '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    load();
  }, [load]);

  const canManage = user?.role.code === 'SUPER_ADMIN' || user?.role.code === 'HR_ADMIN';

  const openCreateModal = (mode: 'EMPLOYEE' | 'INTERN') => {
    setError('');
    setForm({
      email: '',
      password: '',
      roleCode: 'EMPLOYEE',
      firstName: '',
      lastName: '',
      designation: '',
      phone: '',
      employmentType: mode === 'INTERN' ? 'INTERN' : 'FULL_TIME',
      departmentId: '',
      managerId: '',
      workScheduleId: '',
      joiningDate: '',
    });
    setCreateMode(mode);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/employees', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          employmentType: createMode === 'INTERN' ? 'INTERN' : form.employmentType,
          departmentId: form.departmentId || undefined,
          managerId: form.managerId || undefined,
          workScheduleId: form.workScheduleId || undefined,
          joiningDate: form.joiningDate || undefined,
        }),
      });
      setCreateMode(null);
      setForm({
        email: '',
        password: '',
        roleCode: 'EMPLOYEE',
        firstName: '',
        lastName: '',
        designation: '',
        phone: '',
        employmentType: 'FULL_TIME',
        departmentId: '',
        managerId: '',
        workScheduleId: '',
        joiningDate: '',
      });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleActive = async (emp: any) => {
    try {
      await apiFetch(`/employees/${emp.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !emp.isActive }),
      });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openEditModal = (emp: any) => {
    const p = emp.profile;
    const name = p ? `${p.firstName} ${p.lastName}` : emp.email;
    setError('');
    setEditing({
      id: emp.id,
      name,
      firstName: p?.firstName || '',
      lastName: p?.lastName || '',
      phone: p?.phone || '',
      roleCode: emp.role.code,
      designation: p?.designation || '',
      employmentType: p?.employmentType || 'FULL_TIME',
      employmentStatus: p?.employmentStatus || 'ACTIVE',
      departmentId: p?.departmentId || '',
      managerId: p?.managerId || '',
      workScheduleId: p?.workScheduleId || '',
      onboardingDone: Boolean(p?.onboardingDone),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      const editedSelf = editing.id === user?.id;
      await apiFetch(`/employees/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editing.firstName,
          lastName: editing.lastName,
          phone: editing.phone,
          roleCode: editing.roleCode,
          designation: editing.designation,
          employmentType: editing.employmentType,
          employmentStatus: editing.employmentStatus,
          departmentId: editing.departmentId || null,
          managerId: editing.managerId || null,
          workScheduleId: editing.workScheduleId || null,
          onboardingDone: editing.onboardingDone,
        }),
      });
      setEditing(null);
      await load();
      if (editedSelf) {
        await refreshUser(true);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handlePhotoUpload = async (empId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    await apiFetch(`/employees/${empId}/photo`, { method: 'POST', body: fd });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Employee & Intern Directory</h2>
          <p className="text-xs text-slate-500">Manage AI7 staff profiles, intern onboarding, roles, departments, and schedules.</p>
        </div>
        {canManage && (
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => openCreateModal('EMPLOYEE')}
              className="btn-primary min-h-[42px] w-full sm:w-auto"
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <span>Add Employee</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('INTERN')}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition active:scale-[0.98] hover:bg-blue-500 sm:w-auto"
            >
              <GraduationCap className="h-4 w-4 shrink-0" />
              <span>Add Intern</span>
            </button>
          </div>
        )}
      </div>

      {error && <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'EMPLOYEE', 'INTERN'] as const).map((tab) => {
            const count =
              tab === 'ALL'
                ? employees.length
                : tab === 'INTERN'
                  ? employees.filter((e) => e.profile?.employmentType === 'INTERN').length
                  : employees.filter((e) => e.profile?.employmentType !== 'INTERN').length;
            const active = typeFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setTypeFilter(tab)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-navy-900 text-white dark:bg-blue-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
                }`}
              >
                {tab === 'ALL' ? 'All Staff' : tab === 'EMPLOYEE' ? 'Employees' : 'Interns'} ({count})
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex-1 min-w-[200px]">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code, or email..."
              className="input-field"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="input-field w-full sm:w-auto sm:min-w-[210px]"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="space-y-3 md:hidden">
        {filteredEmployees.map((emp) => {
          const p = emp.profile;
          const name = p ? `${p.firstName} ${p.lastName}` : emp.email;
          const mgr = p?.manager?.profile
            ? `${p.manager.profile.firstName} ${p.manager.profile.lastName}`
            : '—';
          const isIntern = p?.employmentType === 'INTERN';
          return (
            <div key={emp.id} className="card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-bold text-navy-900 dark:text-white">{name}</h3>
                    {isIntern && (
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        INTERN
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{p?.employeeCode} • {p?.designation}</p>
                  <p className="truncate text-xs text-slate-400">{emp.email}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  emp.isActive ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300' : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                }`}>
                  {emp.isActive ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-navy-800/70 dark:text-slate-300">
                <div><span className="text-slate-400">Dept:</span> {p?.department?.name || '—'}</div>
                <div><span className="text-slate-400">Manager:</span> {mgr}</div>
                <div><span className="text-slate-400">Role:</span> {emp.role.name}</div>
                <div><span className="text-slate-400">Joined:</span> {formatIstDate(p?.joiningDate)}</div>
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(emp)}
                    className="btn-secondary min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold text-blue-600"
                  >
                    Edit
                  </button>
                  <label className="btn-secondary min-h-[38px] flex-1 cursor-pointer px-3 py-1.5 text-xs font-semibold">
                    Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handlePhotoUpload(emp.id, e.target.files[0])}
                    />
                  </label>
                  {emp.id !== user?.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleActive(emp)}
                      className="btn-secondary min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold text-orange-600"
                    >
                      {emp.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Table View */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-navy-800">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Role & Type</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Manager</th>
              <th className="px-4 py-3">Joined</th>
              <th className="px-4 py-3">Status</th>
              {canManage && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredEmployees.map((emp) => {
              const p = emp.profile;
              const name = p ? `${p.firstName} ${p.lastName}` : emp.email;
              const mgr = p?.manager?.profile
                ? `${p.manager.profile.firstName} ${p.manager.profile.lastName}`
                : '—';
              return (
                <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-navy-800/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-navy-900 dark:text-white">{name}</div>
                    <div className="text-xs text-slate-500">{p?.employeeCode} • {emp.email}</div>
                    <div className="text-xs text-slate-400">{p?.designation}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                      <Shield className="h-3 w-3" /> {emp.role.name}
                    </span>
                    <div className="mt-1 text-xs text-slate-500">{p?.employmentType}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{p?.department?.name || '—'}</td>
                  <td className="px-4 py-3 text-xs">{mgr}</td>
                  <td className="px-4 py-3 text-xs">{formatIstDate(p?.joiningDate)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        emp.isActive
                          ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300'
                          : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                      }`}
                    >
                      {emp.isActive ? p?.employmentStatus || 'ACTIVE' : 'DEACTIVATED'}
                    </span>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        onClick={() => openEditModal(emp)}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Edit
                      </button>
                      <label className="cursor-pointer text-xs font-medium text-slate-600 hover:underline dark:text-slate-300">
                        Photo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => e.target.files?.[0] && handlePhotoUpload(emp.id, e.target.files[0])}
                        />
                      </label>
                      {emp.id !== user?.id && (
                        <button
                          onClick={() => handleToggleActive(emp)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 hover:underline"
                        >
                          {emp.isActive ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                          {emp.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create Employee / Intern Modal */}
      {createMode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form onSubmit={handleCreate} className="card w-full max-w-lg space-y-3 rounded-b-none p-5 max-h-[92vh] overflow-y-auto sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-navy-900 dark:text-white">
                    {createMode === 'INTERN' ? 'Add AI7 Intern' : 'Add AI7 Employee'}
                  </h3>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    createMode === 'INTERN'
                      ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-300'
                  }`}>
                    {createMode === 'INTERN' ? 'Intern' : 'Employee'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {createMode === 'INTERN'
                    ? 'Auto-generates an AI7-INT intern ID and assigns mentor & department.'
                    : 'Auto-generates an AI7 employee ID with full role & department setup.'}
                </p>
              </div>
              <button type="button" onClick={() => setCreateMode(null)} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input required placeholder="First Name" className="input-field" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              <input required placeholder="Last Name" className="input-field" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </div>
            <input required type="email" placeholder={createMode === 'INTERN' ? 'Intern Work Email (name.intern@ai7.io)' : 'Work Email (@ai7.io)'} className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input required type="password" minLength={8} placeholder="Initial Password (min 8 chars)" className="input-field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input required placeholder={createMode === 'INTERN' ? 'Track / Role (e.g. Control Systems Intern)' : 'Designation'} className="input-field" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
              <input placeholder="Phone" className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select className="input-field" value={form.roleCode} onChange={(e) => setForm({ ...form, roleCode: e.target.value })}>
                <option value="EMPLOYEE">{createMode === 'INTERN' ? 'Intern (Standard Access)' : 'Employee'}</option>
                {createMode !== 'INTERN' && <option value="TEAM_MANAGER">Team Manager</option>}
                {createMode !== 'INTERN' && <option value="HR_ADMIN">HR / Administrator</option>}
                {createMode !== 'INTERN' && user?.role.code === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">Super Admin / Founder</option>}
              </select>
              {createMode === 'INTERN' ? (
                <div className="input-field flex items-center bg-blue-50/70 font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                  Intern Program (INTERN)
                </div>
              ) : (
                <select className="input-field" value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
                  <option value="FULL_TIME">Full Time</option>
                  <option value="PART_TIME">Part Time</option>
                  <option value="CONTRACT">Contract</option>
                </select>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select className="input-field" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">Select Department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select className="input-field" value={form.managerId} onChange={(e) => setForm({ ...form, managerId: e.target.value })}>
                <option value="">{createMode === 'INTERN' ? 'Select Mentor / Manager' : 'Select Manager'}</option>
                {employees.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.profile ? `${m.profile.firstName} ${m.profile.lastName}` : m.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select className="input-field" value={form.workScheduleId} onChange={(e) => setForm({ ...form, workScheduleId: e.target.value })}>
                <option value="">Default Schedule</option>
                {schedules.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input type="date" className="input-field" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setCreateMode(null)} className="btn-secondary w-full sm:w-auto">Cancel</button>
              <button type="submit" className="btn-primary w-full sm:w-auto">
                {createMode === 'INTERN' ? 'Create Intern Account' : 'Create Employee Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form onSubmit={handleSaveEdit} className="card w-full max-w-md space-y-3 rounded-b-none p-5 max-h-[92vh] overflow-y-auto sm:rounded-2xl sm:p-6">
            <h3 className="text-lg font-bold">Edit {editing.name}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input required className="input-field" value={editing.firstName} onChange={(e) => setEditing({ ...editing, firstName: e.target.value })} placeholder="First Name" />
              <input required className="input-field" value={editing.lastName} onChange={(e) => setEditing({ ...editing, lastName: e.target.value })} placeholder="Last Name" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input required className="input-field" value={editing.designation} onChange={(e) => setEditing({ ...editing, designation: e.target.value })} placeholder="Designation" />
              <input className="input-field" value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} placeholder="Phone" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select className="input-field" value={editing.roleCode} onChange={(e) => setEditing({ ...editing, roleCode: e.target.value })}>
                <option value="EMPLOYEE">Employee / Intern</option>
                <option value="TEAM_MANAGER">Team Manager</option>
                <option value="HR_ADMIN">HR / Admin</option>
                {user?.role.code === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">Super Admin</option>}
              </select>
              <select className="input-field" value={editing.employmentType} onChange={(e) => setEditing({ ...editing, employmentType: e.target.value })}>
                <option value="FULL_TIME">Full Time</option>
                <option value="INTERN">Intern</option>
                <option value="PART_TIME">Part Time</option>
                <option value="CONTRACT">Contract</option>
              </select>
            </div>
            <select className="input-field" value={editing.departmentId} onChange={(e) => setEditing({ ...editing, departmentId: e.target.value })}>
              <option value="">No Department</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select className="input-field" value={editing.managerId} onChange={(e) => setEditing({ ...editing, managerId: e.target.value })}>
              <option value="">No Manager</option>
              {employees.filter((m) => m.id !== editing.id).map((m) => (
                <option key={m.id} value={m.id}>{m.profile ? `${m.profile.firstName} ${m.profile.lastName}` : m.email}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={editing.onboardingDone} onChange={(e) => setEditing({ ...editing, onboardingDone: e.target.checked })} />
              Onboarding completed
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Save Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Lock, Save, Shield } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatIstDate } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [company, setCompany] = useState<any>(null);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [holidayForm, setHolidayForm] = useState({ name: '', holidayDate: '', description: '' });
  const [mfaQr, setMfaQr] = useState<{ qrCodeDataUrl: string; secret: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [statusMsg, setStatusMsg] = useState('');

  const load = useCallback(async () => {
    const [c, h] = await Promise.all([apiFetch('/settings/company'), apiFetch('/settings/holidays')]);
    setCompany(c);
    setHolidays(h);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isSuperAdmin = user?.role.code === 'SUPER_ADMIN';
  const isHrOrAdmin = isSuperAdmin || user?.role.code === 'HR_ADMIN';

  const saveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/settings/company', { method: 'PATCH', body: JSON.stringify(company) });
    setStatusMsg('Company settings updated.');
    load();
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/settings/holidays', { method: 'POST', body: JSON.stringify(holidayForm) });
    setHolidayForm({ name: '', holidayDate: '', description: '' });
    load();
  };

  const startMfa = async () => {
    const res = await apiFetch('/auth/mfa/setup', { method: 'POST' });
    setMfaQr(res);
  };

  const enableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/auth/mfa/enable', { method: 'POST', body: JSON.stringify({ code: mfaCode }) });
    setMfaQr(null);
    setMfaCode('');
    setStatusMsg('MFA enabled for your account.');
    refreshUser();
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) });
    setPwForm({ currentPassword: '', newPassword: '' });
    setStatusMsg('Password updated successfully.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Workspace & Security Settings</h2>
        <p className="text-xs text-slate-500">Manage AI7 company settings, geofence parameters, holidays, and account MFA.</p>
      </div>

      {statusMsg && <div className="rounded-lg bg-green-50 p-3 text-xs font-medium text-green-700">{statusMsg}</div>}

      {isSuperAdmin && company && (
        <form onSubmit={saveCompany} className="card space-y-4 p-5">
          <h3 className="text-sm font-bold">Company & Geofence Configuration</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold">Company Name</label>
              <input className="input-field" value={company.companyName} onChange={(e) => setCompany({ ...company, companyName: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Office Name</label>
              <input className="input-field" value={company.officeName} onChange={(e) => setCompany({ ...company, officeName: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Office Latitude</label>
              <input type="number" step="any" className="input-field" value={company.officeLatitude} onChange={(e) => setCompany({ ...company, officeLatitude: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Office Longitude</label>
              <input type="number" step="any" className="input-field" value={company.officeLongitude} onChange={(e) => setCompany({ ...company, officeLongitude: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Geofence Radius (meters)</label>
              <input type="number" className="input-field" value={company.officeGeofenceRadius} onChange={(e) => setCompany({ ...company, officeGeofenceRadius: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Daily Report Cutoff (IST)</label>
              <input className="input-field" value={company.dailyReportCutoff} onChange={(e) => setCompany({ ...company, dailyReportCutoff: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={company.enforceGeofence} onChange={(e) => setCompany({ ...company, enforceGeofence: e.target.checked })} />
            Strictly enforce office GPS geofence on mobile check-in
          </label>
          <button type="submit" className="btn-primary"><Save className="h-4 w-4" /> Save Settings</button>
        </form>
      )}

      {/* Account Security & MFA */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Shield className="h-4 w-4 text-blue-600" /> Two-Factor Authentication (MFA)</h3>
          <p className="text-xs text-slate-500">Status: <strong>{user?.mfaEnabled ? 'Enabled' : 'Disabled'}</strong></p>
          {!user?.mfaEnabled && !mfaQr && (
            <button onClick={startMfa} className="btn-secondary">Set Up Authenticator App</button>
          )}
          {mfaQr && (
            <form onSubmit={enableMfa} className="space-y-3">
              <img src={mfaQr.qrCodeDataUrl} alt="MFA QR" className="h-36 w-36 rounded border" />
              <p className="text-[11px] text-slate-500">Manual key: <code>{mfaQr.secret}</code></p>
              <input required placeholder="Enter 6-digit code" className="input-field" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
              <button type="submit" className="btn-primary">Verify & Enable MFA</button>
            </form>
          )}
        </div>

        <form onSubmit={changePassword} className="card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Lock className="h-4 w-4 text-blue-600" /> Change Password</h3>
          <input required type="password" placeholder="Current Password" className="input-field" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} />
          <input required type="password" minLength={8} placeholder="New Password (min 8 chars)" className="input-field" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} />
          <button type="submit" className="btn-primary">Update Password</button>
        </form>
      </div>

      {/* Holidays */}
      <div className="card space-y-4 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold"><Calendar className="h-4 w-4 text-blue-600" /> Company Holidays</h3>
        {isHrOrAdmin && (
          <form onSubmit={addHoliday} className="flex flex-wrap gap-2">
            <input required placeholder="Holiday Name" className="input-field flex-1" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} />
            <input required type="date" className="input-field w-auto" value={holidayForm.holidayDate} onChange={(e) => setHolidayForm({ ...holidayForm, holidayDate: e.target.value })} />
            <button type="submit" className="btn-primary">Add Holiday</button>
          </form>
        )}
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {holidays.map((h) => (
            <div key={h.id} className="flex items-center justify-between py-2 text-xs">
              <span className="font-semibold">{h.name}</span>
              <span className="text-slate-500">{formatIstDate(h.holidayDate)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

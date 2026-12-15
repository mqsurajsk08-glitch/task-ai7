'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Megaphone } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { formatIstDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth-context';

export default function NotificationsPage() {
  const { user, socket } = useAuth();
  const [items, setItems] = useState<any[]>(() => readCache('notifications_list') || []);
  const [annForm, setAnnForm] = useState({ title: '', message: '' });

  const load = useCallback(async () => {
    const data = await apiFetch<any[]>('/notifications');
    setItems(data);
    writeCache('notifications_list', data);
    writeCache('unread_count', data.filter((n) => !n.isRead).length);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    socket.on('notification.new', load);
    return () => {
      socket.off('notification.new', load);
    };
  }, [socket, load]);

  const canAnnounce = ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'].includes(user?.role.code || '');

  const markRead = async (id: string) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    load();
  };

  const markAll = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    load();
  };

  const sendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/notifications/announcements', {
      method: 'POST',
      body: JSON.stringify(annForm),
    });
    setAnnForm({ title: '', message: '' });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Notifications</h2>
          <p className="text-xs text-slate-500">Task alerts, deadline reminders, attendance events, and announcements.</p>
        </div>
        <button onClick={markAll} className="btn-secondary">
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </button>
      </div>

      {canAnnounce && (
        <form onSubmit={sendAnnouncement} className="card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Megaphone className="h-4 w-4 text-blue-600" /> Broadcast Company / Team Announcement</h3>
          <input required placeholder="Announcement Title" className="input-field" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} />
          <textarea required rows={2} placeholder="Message..." className="input-field" value={annForm.message} onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })} />
          <button type="submit" className="btn-primary">Send Announcement</button>
        </form>
      )}

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="card p-6 text-center text-xs text-slate-400">No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              onClick={() => !n.isRead && markRead(n.id)}
              className={`card cursor-pointer p-4 transition ${
                n.isRead ? 'opacity-70' : 'border-l-4 border-l-blue-600'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Bell className="mt-0.5 h-4 w-4 text-blue-600" />
                  <div>
                    <h4 className="text-sm font-bold">{n.title}</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                  </div>
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">{formatIstDateTime(n.createdAt)}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

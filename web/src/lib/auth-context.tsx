'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { apiFetch, clearTokens, getAccessToken, setTokens } from './api';
import { clearAllCache } from './cache';
import { WS_BASE_URL } from './format';

const USER_CACHE_KEY = 'task_ai7_user_profile';
const USER_TS_KEY = 'task_ai7_user_verified_at';

export interface CurrentUserData {
  id: string;
  email: string;
  isActive: boolean;
  mfaEnabled: boolean;
  role: { id: string; code: 'SUPER_ADMIN' | 'HR_ADMIN' | 'TEAM_MANAGER' | 'EMPLOYEE'; name: string };
  permissions: string[];
  profile: {
    employeeCode: string;
    firstName: string;
    lastName: string;
    designation: string;
    employmentType: string;
    employmentStatus: string;
    photoUrl?: string | null;
    department?: { id: string; name: string } | null;
  } | null;
}

interface AuthContextValue {
  user: CurrentUserData | null;
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  refreshUser: (force?: boolean) => Promise<void>;
  login: (email: string, password: string, mfaCode?: string) => Promise<{ mfaRequired?: boolean }>;
  logout: () => Promise<void>;
  socket: Socket | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function saveCachedUser(u: CurrentUserData | null) {
  if (typeof window === 'undefined') return;
  try {
    if (u) {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
      localStorage.setItem(USER_TS_KEY, String(Date.now()));
    } else {
      localStorage.removeItem(USER_CACHE_KEY);
      localStorage.removeItem(USER_TS_KEY);
    }
  } catch {
    // ignore
  }
}

function isUserCacheFresh(maxAgeMs = 120_000): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(USER_TS_KEY);
    return raw ? Date.now() - Number(raw) < maxAgeMs : false;
  } catch {
    return false;
  }
}

function readCachedUser(): CurrentUserData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CurrentUserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const savedTheme = typeof window !== 'undefined' ? localStorage.getItem('task_ai7_theme') : null;
    const isDark = savedTheme === 'dark';
    setDarkMode(isDark);
    document.documentElement.classList.toggle('dark', isDark);

    // Hydrate cached user instantaneously to eliminate /auth/me waterfall
    const token = getAccessToken();
    const cached = readCachedUser();
    if (token && cached) {
      setUser(cached);
      setLoading(false);
    }
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem('task_ai7_theme', next ? 'dark' : 'light');
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  }, []);

  const refreshUser = useCallback(async (force = false) => {
    const token = getAccessToken();
    if (!token) {
      saveCachedUser(null);
      setUser(null);
      setLoading(false);
      return;
    }
    if (!force && readCachedUser() && isUserCacheFresh()) {
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<CurrentUserData>('/auth/me');
      saveCachedUser(me);
      setUser(me);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        clearTokens();
        saveCachedUser(null);
        clearAllCache();
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const token = getAccessToken();
    if (!user || !token || !WS_BASE_URL) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      return;
    }
    const s = io(`${WS_BASE_URL}/ws`, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [user?.id]);

  const login = async (email: string, password: string, mfaCode?: string) => {
    const res = await apiFetch<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, mfaCode }),
    });
    if (res.mfaRequired) {
      return { mfaRequired: true };
    }
    clearAllCache();
    setTokens(res.accessToken, res.refreshToken);
    saveCachedUser(res.user);
    setUser(res.user);
    setLoading(false);
    return { mfaRequired: false };
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearTokens();
    saveCachedUser(null);
    clearAllCache();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, darkMode, toggleDarkMode, refreshUser, login, logout, socket }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

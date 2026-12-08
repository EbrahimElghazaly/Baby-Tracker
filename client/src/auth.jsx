import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [needsManagerSetup, setNeedsManagerSetup] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get('/auth/session');
      setUser(data.user || null);
      setNeedsManagerSetup(!!data.needsManagerSetup);
      if (data.user) {
        const notifications = await api.get('/notifications').catch(() => null);
        if (notifications) setUnread(notifications.unread || 0);
      } else {
        setUnread(0);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    setUser(data.user);
    const notifications = await api.get('/notifications').catch(() => null);
    if (notifications) setUnread(notifications.unread || 0);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout', {}).catch(() => null);
    setUser(null);
    setUnread(0);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      unread,
      setUnread,
      needsManagerSetup,
      isManager: user?.role === 'manager',
      refresh,
      login,
      logout,
      setUser,
    }),
    [user, loading, unread, needsManagerSetup, refresh, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authClient, setApiCompanyHeader } from '@/lib/apiClient';
import { hasAnyPermission, hasPermission } from '@/constants/permissions';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({
    loading: true,
    authenticated: false,
    user: null,
    memberships: [],
    activeCompanyId: null,
    activeCompany: null,
    activeRole: null,
    permissions: [],
  });

  const refreshSession = useCallback(async () => {
    try {
      const payload = await authClient.get('/session');
      const data = payload?.data || {};
      setApiCompanyHeader(data.activeCompanyId || null);
      setState({
        loading: false,
        authenticated: Boolean(data.authenticated),
        user: data.user || null,
        memberships: data.memberships || [],
        activeCompanyId: data.activeCompanyId || null,
        activeCompany: data.activeCompany || null,
        activeRole: data.activeRole || null,
        permissions: data.permissions || [],
      });
      return data;
    } catch {
      setApiCompanyHeader(null);
      setState({
        loading: false,
        authenticated: false,
        user: null,
        memberships: [],
        activeCompanyId: null,
        activeCompany: null,
        activeRole: null,
        permissions: [],
      });
      return null;
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async ({ email, password, rememberMe }) => {
      const payload = await authClient.post('/login', {
        email,
        password,
        ...(typeof rememberMe === 'boolean' ? { rememberMe } : {}),
      });
      const data = payload?.data || {};
      setApiCompanyHeader(data.activeCompanyId || null);
      await refreshSession();
      return data;
    },
    [refreshSession]
  );

  const register = useCallback(async (input) => {
    const payload = await authClient.post('/register', input);
    return payload?.data || {};
  }, []);

  const logout = useCallback(async () => {
    try {
      await authClient.post('/logout');
    } finally {
      setApiCompanyHeader(null);
      setState({
        loading: false,
        authenticated: false,
        user: null,
        memberships: [],
        activeCompanyId: null,
        activeCompany: null,
        activeRole: null,
        permissions: [],
      });
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await authClient.post('/logout-all');
    } finally {
      setApiCompanyHeader(null);
      setState({
        loading: false,
        authenticated: false,
        user: null,
        memberships: [],
        activeCompanyId: null,
        activeCompany: null,
        activeRole: null,
        permissions: [],
      });
    }
  }, []);

  const switchCompany = useCallback(
    async (companyId) => {
      await authClient.post('/company', { companyId });
      setApiCompanyHeader(companyId);
      await refreshSession();
    },
    [refreshSession]
  );

  const can = useCallback(
    (perm) => hasPermission(state.permissions, perm),
    [state.permissions]
  );

  const canAny = useCallback(
    (perms) => hasAnyPermission(state.permissions, perms),
    [state.permissions]
  );

  const value = useMemo(
    () => ({
      ...state,
      refreshSession,
      login,
      register,
      logout,
      logoutAll,
      switchCompany,
      can,
      canAny,
    }),
    [state, refreshSession, login, register, logout, logoutAll, switchCompany, can, canAny]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

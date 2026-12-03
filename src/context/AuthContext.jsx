import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/apiClient';

const AuthContext = createContext(null);

// Shape used across the UI (keeps `name` for existing components).
export const toUiUser = (u) =>
  u && {
    id: u.id,
    name: u.full_name,
    fullName: u.full_name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.is_active,
    createdAt: u.created_at,
  };

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(Boolean(api.getToken()));
  const [loading, setLoading] = useState(false);

  const logout = useCallback(() => {
    api.setToken(null);
    setUser(null);
  }, []);

  // Restore the session from a stored token.
  useEffect(() => {
    if (!api.getToken()) return;
    api
      .getMe()
      .then((me) => setUser(toUiUser(me)))
      .catch(() => api.setToken(null))
      .finally(() => setInitializing(false));
  }, []);

  // Any 401 from the API (expired token, disabled account) signs the user out.
  useEffect(() => api.onUnauthorized(() => setUser(null)), []);

  const login = async (email, password) => {
    setLoading(true);
    try {
      const res = await api.login(email, password);
      api.setToken(res.access_token);
      const u = toUiUser(res.user);
      setUser(u);
      return u;
    } finally {
      setLoading(false);
    }
  };

  const register = async (data) => {
    setLoading(true);
    try {
      const res = await api.register(data);
      api.setToken(res.access_token);
      const u = toUiUser(res.user);
      setUser(u);
      return u;
    } finally {
      setLoading(false);
    }
  };

  const refreshUser = async () => {
    const me = await api.getMe();
    setUser(toUiUser(me));
  };

  const value = useMemo(
    () => ({
      user,
      role: user?.role ?? null,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'admin',
      isUser: user?.role === 'user',
      initializing,
      loading,
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, initializing, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

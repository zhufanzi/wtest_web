import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { isLoggedIn, getUsername, apiLogin, apiRegister, apiLogout, apiMe, clearAuth } from '../lib/auth.js';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    if (isLoggedIn()) return { username: getUsername() };
    return null;
  });
  const [checking, setChecking] = useState(true);

  // 初始化时验证 token 是否仍然有效
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isLoggedIn()) {
        if (!cancelled) { setChecking(false); setUser(null); }
        return;
      }
      try {
        const me = await apiMe();
        if (!cancelled) setUser({ username: me.username });
      } catch {
        clearAuth();
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await apiLogin(username, password);
    setUser({ username: data.username });
    return data;
  }, []);

  const register = useCallback(async (username, password) => {
    const data = await apiRegister(username, password);
    setUser({ username: data.username });
    return data;
  }, []);

  const logout = useCallback(async () => {
    await apiLogout();
    setUser(null);
  }, []);

  const value = React.useMemo(() => ({
    user,
    checking,
    login,
    register,
    logout,
    isAuthenticated: !!user,
  }), [user, checking, login, register, logout]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

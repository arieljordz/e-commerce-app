import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './AuthContext.js';
import * as authApi from '../../services/authApi.js';
import { onSessionExpired } from '../../services/apiClient.js';

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null });

  const setUser = useCallback((user) => {
    setState(user ? { status: 'authenticated', user } : { status: 'anonymous', user: null });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    authApi
      .getCurrentUser({ signal: controller.signal })
      .then(setUser)
      .catch((err) => {
        if (err?.name !== 'AbortError') setUser(null);
      });
    return () => controller.abort();
  }, [setUser]);

  useEffect(() => onSessionExpired(() => setUser(null)), [setUser]);

  const login = useCallback(
    async (credentials) => {
      const user = await authApi.login(credentials);
      setUser(user);
      return user;
    },
    [setUser],
  );

  const register = useCallback(
    async (details) => {
      const user = await authApi.register(details);
      setUser(user);
      return user;
    },
    [setUser],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      // Signed out locally even if the request failed; the server session expires on its own.
      setUser(null);
    }
  }, [setUser]);

  const value = useMemo(
    () => ({ ...state, login, register, logout, setUser }),
    [state, login, register, logout, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

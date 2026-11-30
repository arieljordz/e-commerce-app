import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

/**
 * { status: 'loading' | 'authenticated' | 'anonymous', user, login, register, logout, setUser }
 * The role here only drives navigation; the API enforces every permission.
 */
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

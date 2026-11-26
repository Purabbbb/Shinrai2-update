import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '../services/api';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null; loading: boolean; connectionError: string;
  login: (email: string, password: string, portal?: 'ADMIN') => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>; refresh: () => Promise<void>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    try { const result = await api<{ user: User }>('/auth/me'); setUser(result.user); setConnectionError(''); }
    catch (error) {
      setUser(null);
      setConnectionError(error instanceof ApiError && error.status === 401 ? '' : (error as Error).message);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const expire = () => { setUser(null); };
    window.addEventListener('shinrai:session-expired', expire);
    return () => window.removeEventListener('shinrai:session-expired', expire);
  }, []);
  async function login(email: string, password: string, portal?: 'ADMIN') {
    const result = await api<{ user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, ...(portal ? { portal } : {}) }) });
    setUser(result.user); setConnectionError(''); return result.user;
  }
  async function register(name: string, email: string, password: string) {
    const result = await api<{ user: User }>('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) });
    setUser(result.user); setConnectionError(''); return result.user;
  }
  async function logout() {
    try { await api('/auth/logout', { method: 'POST' }); }
    catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
    setUser(null);
  }
  return <AuthContext.Provider value={{ user, loading, connectionError, login, register, logout, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth requires AuthProvider');
  return context;
}

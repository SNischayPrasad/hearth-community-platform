'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, tokenStore } from './api';
import type { Me } from './types';

interface AuthCtx {
  user: Me | null;
  token: string | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { email: string; username: string; password: string; name?: string }) => Promise<void>;
  logout: () => void;
  isMod: boolean;
  isAdmin: boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Restore the session, then rotate the token so active users never hit expiry.
  useEffect(() => {
    const t = tokenStore.get();
    if (!t) { setReady(true); return; }
    api.post<{ token: string; user: Me }>('/auth/refresh')
      .then((r) => { tokenStore.set(r.token); setToken(r.token); setUser(r.user); })
      .catch(() => tokenStore.clear())
      .finally(() => setReady(true));
  }, []);

  const accept = (r: { token: string; user: Me }) => { tokenStore.set(r.token); setToken(r.token); setUser(r.user); };

  const login = useCallback(async (email: string, password: string) => {
    accept(await api.post<{ token: string; user: Me }>('/auth/login', { email, password }));
  }, []);

  const register = useCallback(async (data: { email: string; username: string; password: string; name?: string }) => {
    accept(await api.post<{ token: string; user: Me }>('/auth/register', data));
  }, []);

  const logout = useCallback(() => { tokenStore.clear(); setToken(null); setUser(null); }, []);

  return (
    <Ctx.Provider value={{ user, token, ready, login, register, logout, isMod: user?.role === 'MOD' || user?.role === 'ADMIN', isAdmin: user?.role === 'ADMIN' }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

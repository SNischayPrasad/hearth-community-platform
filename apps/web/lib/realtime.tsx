'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Manager, Socket } from 'socket.io-client';
import { useAuth } from './auth';
import { api } from './api';
import type { Notification } from './types';

interface RealtimeCtx {
  chat: Socket | null;
  typing: Socket | null;
  connected: boolean;
  online: Set<string>;
  unread: number;
  setUnread: (n: number | ((n: number) => number)) => void;
  toast: Notification | null;
  dismissToast: () => void;
}

const Ctx = createContext<RealtimeCtx | null>(null);
const WS_URL = process.env.NEXT_PUBLIC_WS ?? 'http://localhost:4001';

/**
 * One Socket.IO Manager (one physical connection) multiplexing three namespaces:
 * /chat (messages), /typing (indicators) and /presence (online list + personal notifications).
 */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [sockets, setSockets] = useState<{ chat: Socket; typing: Socket } | null>(null);
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState<Notification | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!token) { setSockets(null); setOnline(new Set()); setUnread(0); return; }
    api.get<{ count: number }>('/notify/unread-count').then((r) => setUnread(r.count)).catch(() => undefined);

    const manager = new Manager(WS_URL, { transports: ['websocket'], reconnectionDelayMax: 5000 });
    const opts = { auth: { token } };
    const chat = manager.socket('/chat', opts);
    const typing = manager.socket('/typing', opts);
    const presence = manager.socket('/presence', opts);

    presence.on('connect', () => setConnected(true));
    presence.on('disconnect', () => setConnected(false));
    presence.on('presence:list', (ids: string[]) => setOnline(new Set(ids)));
    presence.on('presence:update', ({ userId, online: on }: { userId: string; online: boolean }) =>
      setOnline((prev) => { const next = new Set(prev); on ? next.add(userId) : next.delete(userId); return next; }));
    presence.on('notify', (n: Notification) => {
      setUnread((c) => c + 1);
      setToast(n);
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 5000);
    });
    presence.on('session:revoked', () => { localStorage.removeItem('hearth.token'); location.href = '/login?banned=1'; });

    chat.connect(); typing.connect(); presence.connect();
    setSockets({ chat, typing });
    return () => { chat.disconnect(); typing.disconnect(); presence.disconnect(); manager.engine?.close(); };
  }, [token]);

  return (
    <Ctx.Provider value={{
      chat: sockets?.chat ?? null, typing: sockets?.typing ?? null, connected, online, unread, setUnread,
      toast, dismissToast: () => setToast(null),
    }}>
      {children}
    </Ctx.Provider>
  );
}

export function useRealtime() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRealtime outside RealtimeProvider');
  return v;
}

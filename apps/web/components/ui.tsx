'use client';
import clsx from 'clsx';
import Link from 'next/link';
import type { Role, UserCard } from '@/lib/types';
import { useRealtime } from '@/lib/realtime';

const GRADIENTS = [
  ['#ff7a3d', '#ffb347'], ['#a855f7', '#ec4899'], ['#22c55e', '#14b8a6'], ['#0ea5e9', '#6366f1'],
  ['#eab308', '#f97316'], ['#f43f5e', '#fb7185'], ['#14b8a6', '#84cc16'], ['#8b5cf6', '#0ea5e9'],
];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function Avatar({ user, size = 32, presence = false, className }: { user: Pick<UserCard, 'id' | 'username' | 'name' | 'avatarUrl'>; size?: number; presence?: boolean; className?: string }) {
  const { online } = useRealtime();
  const [a, b] = GRADIENTS[hash(user.username) % GRADIENTS.length];
  const initials = (user.name || user.username).split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const isOn = online.has(user.id);
  return (
    <span className={clsx('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      {user.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatarUrl} alt="" className="h-full w-full rounded-full object-cover ring-1 ring-line/10" />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-full font-display font-semibold text-[#1a0e05] ring-1 ring-black/20"
          style={{ background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: size * 0.38 }}>{initials}</span>
      )}
      {presence && (
        <span className={clsx('absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-surface', isOn ? 'bg-ok animate-pulseRing' : 'bg-muted/50')}
          style={{ width: Math.max(9, size * 0.3), height: Math.max(9, size * 0.3) }} title={isOn ? 'Online' : 'Offline'} />
      )}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  if (role === 'MEMBER') return null;
  return (
    <span className={clsx('rounded-md px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider',
      role === 'ADMIN' ? 'bg-ember/15 text-flame' : 'bg-sky-400/10 text-sky-300')}>{role === 'ADMIN' ? 'Admin' : 'Mod'}</span>
  );
}

export function UserLink({ user, className }: { user: UserCard; className?: string }) {
  return (
    <Link href={`/u/${user.username}`} className={clsx('font-medium text-ink hover:text-flame', className)}>
      {user.name || user.username}
    </Link>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-flame to-ember shadow-glow">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#1a0e05]" fill="currentColor" aria-hidden>
          <path d="M12.6 2.2c.4 2.6-.6 4.3-2 5.9-1.4 1.6-3.1 3.2-3.1 6a4.5 4.5 0 0 0 9 .3c0-1.4-.5-2.5-1.2-3.5.1 1.3-.4 2.4-1.5 2.9.4-2.6-.5-4.8-1.2-6.4 2.2 1.1 5.4 3.8 5.4 7.6A7 7 0 0 1 5 15c0-5 4.7-7.3 7.6-12.8Z" />
        </svg>
      </span>
      {!compact && <span className="font-display text-xl font-bold tracking-tight">Hearth</span>}
    </Link>
  );
}

/** Renders search highlights (\u0001…\u0002) as <mark> without ever injecting HTML. */
export function Highlight({ text }: { text: string }) {
  const parts = text.split(/(\u0001[^\u0002]*\u0002)/g);
  return <>{parts.map((p, i) => p.startsWith('\u0001')
    ? <mark key={i} className="rounded bg-ember/25 px-0.5 text-flame">{p.slice(1, -1)}</mark>
    : <span key={i}>{p}</span>)}</>;
}

export function Empty({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ember/10 text-flame">{icon}</div>
      <div className="font-display text-lg font-semibold">{title}</div>
      {body && <p className="max-w-sm text-sm text-muted">{body}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-xl bg-line/[0.05]', className)} />;
}

export function CategoryDot({ color }: { color: string }) {
  return <span className="inline-block h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />;
}

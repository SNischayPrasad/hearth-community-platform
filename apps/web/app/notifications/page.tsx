'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AtSign, Bell, CheckCheck, Mail, MessageSquareReply, Newspaper, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { timeAgo } from '@/lib/time';
import type { Notification } from '@/lib/types';
import { Empty, Skeleton } from '@/components/ui';

const ICON = { mention: AtSign, reply: MessageSquareReply, dm: Mail, system: ShieldAlert, digest: Newspaper } as const;
const TINT = { mention: 'text-flame bg-ember/15', reply: 'text-sky-300 bg-sky-400/10', dm: 'text-violet-300 bg-violet-400/10', system: 'text-rose-300 bg-rose-400/10', digest: 'text-emerald-300 bg-emerald-400/10' } as const;

const href = (n: Notification) => n.payload.postId ? `/post/${n.payload.postId}` : n.payload.roomId ? `/chat?room=${n.payload.roomId}` : n.payload.href ?? '#';

export default function NotificationsPage() {
  const { user, ready } = useAuth();
  const { setUnread, toast } = useRealtime();
  const router = useRouter();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => { if (ready && !user) router.replace('/login?next=/notifications'); }, [ready, user, router]);
  useEffect(() => { if (user) api.get<{ items: Notification[] }>('/notify').then((r) => setItems(r.items)); }, [user, toast?.id]);

  async function markAll() {
    await api.post('/notify/seen', {});
    setItems((i) => i?.map((n) => ({ ...n, seen: true })) ?? null); setUnread(0);
  }
  async function open(n: Notification) {
    if (!n.seen) { api.post('/notify/seen', { ids: [n.id] }); setUnread((c) => Math.max(0, c - 1)); }
  }

  const shown = items?.filter((n) => filter === 'all' || !n.seen);
  const unread = items?.filter((n) => !n.seen).length ?? 0;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-muted">{unread ? `${unread} unread` : 'You’re all caught up'} · delivered live over WebSockets</p>
        </div>
        <button onClick={markAll} disabled={!unread} className="btn-outline"><CheckCheck className="h-4 w-4" />Mark all read</button>
      </div>
      <div className="mb-4 flex gap-1 rounded-xl border border-line/10 bg-surface/60 p-1 text-sm w-fit">
        {(['all', 'unread'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={clsx('rounded-lg px-3 py-1.5 capitalize', filter === f ? 'bg-ember/15 text-flame' : 'text-muted hover:text-ink')}>{f}</button>
        ))}
      </div>
      <div className="card divide-y divide-line/[0.06] overflow-hidden">
        {!items && [0, 1, 2, 3].map((i) => <div key={i} className="p-4"><Skeleton className="h-12" /></div>)}
        {shown?.map((n) => {
          const Icon = ICON[n.kind] ?? Bell;
          return (
            <Link key={n.id} href={href(n)} onClick={() => open(n)} className={clsx('flex gap-4 p-4 transition hover:bg-line/[0.03]', !n.seen && 'bg-ember/[0.04]')}>
              <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', TINT[n.kind])}><Icon className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{n.payload.title}</span>
                {n.payload.body && <span className="mt-0.5 block truncate text-sm text-muted">{n.payload.body}</span>}
                {n.payload.posts?.length ? <span className="mt-1 block text-xs text-muted">{n.payload.posts.map((p) => p.title).join(' · ')}</span> : null}
                <span className="mt-1 block text-xs text-muted/70">{timeAgo(n.createdAt)}</span>
              </span>
              {!n.seen && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-ember shadow-glow" />}
            </Link>
          );
        })}
        {shown && !shown.length && <div className="p-2"><Empty icon={<Bell className="h-6 w-6" />} title="Nothing here" body="Mentions, replies and DMs will show up the moment they happen." /></div>}
      </div>
    </div>
  );
}

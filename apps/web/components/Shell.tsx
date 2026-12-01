'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Bell, Bookmark, Flame, Hash, Home, LogOut, MessagesSquare, PenSquare, Search, Shield, Sparkles, TrendingUp, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { api } from '@/lib/api';
import type { Category, Tag, UserCard } from '@/lib/types';
import { Avatar, CategoryDot, Logo, RoleBadge } from './ui';

const BARE = ['/login', '/register'];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (BARE.includes(path)) return <>{children}</>;
  const wide = path.startsWith('/chat');
  return (
    <div className="mx-auto flex min-h-screen max-w-[1480px] gap-6 px-4 lg:px-6">
      <Sidebar />
      <main className={clsx('min-w-0 flex-1 py-6', wide && 'pb-0')}>
        <TopBar />
        {children}
      </main>
      {!wide && <RightRail />}
      <Toast />
    </div>
  );
}

function NavItem({ href, icon: Icon, label, badge, active }: { href: string; icon: typeof Home; label: string; badge?: number; active: boolean }) {
  return (
    <Link href={href} className={clsx('group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition',
      active ? 'bg-ember/10 text-ink shadow-[inset_0_0_0_1px_rgb(var(--ember)/0.25)]' : 'text-muted hover:bg-line/[0.04] hover:text-ink')}>
      <Icon className={clsx('h-[18px] w-[18px]', active ? 'text-flame' : 'text-muted group-hover:text-ink')} />
      <span className="flex-1 font-medium">{label}</span>
      {!!badge && <span className="min-w-5 rounded-full bg-ember px-1.5 text-center text-[11px] font-bold leading-5 text-[#1a0e05]">{badge > 99 ? '99+' : badge}</span>}
    </Link>
  );
}

function Sidebar() {
  const path = usePathname();
  const { user, isMod, logout } = useAuth();
  const { unread, connected } = useRealtime();
  const [cats, setCats] = useState<Category[]>([]);
  useEffect(() => { api.get<Category[]>('/categories').then(setCats).catch(() => undefined); }, []);

  return (
    <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-6 py-6 md:flex">
      <div className="px-2"><Logo /></div>
      <nav className="flex flex-col gap-1">
        <NavItem href="/" icon={Home} label="Home" active={path === '/'} />
        <NavItem href="/chat" icon={MessagesSquare} label="Chat" active={path.startsWith('/chat')} />
        <NavItem href="/search" icon={Search} label="Search" active={path.startsWith('/search')} />
        {user && <NavItem href="/notifications" icon={Bell} label="Notifications" badge={unread} active={path.startsWith('/notifications')} />}
        {user && <NavItem href="/bookmarks" icon={Bookmark} label="Bookmarks" active={path.startsWith('/bookmarks')} />}
        {isMod && <NavItem href="/mod" icon={Shield} label="Moderation" active={path.startsWith('/mod')} />}
      </nav>

      {user && (
        <Link href="/new" className="btn-primary mx-1 py-2.5"><PenSquare className="h-4 w-4" /> New thread</Link>
      )}

      <div className="flex flex-col gap-1">
        <div className="section-title px-3 pb-1">Categories</div>
        {cats.map((c) => (
          <Link key={c.id} href={`/?category=${c.slug}`} className="flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm text-muted transition hover:bg-line/[0.04] hover:text-ink">
            <CategoryDot color={c.color} /><span className="flex-1 truncate">{c.name}</span>
            <span className="text-xs text-muted/60">{c.postCount}</span>
          </Link>
        ))}
      </div>

      <div className="mt-auto">
        {user ? (
          <div className="card flex items-center gap-3 p-3">
            <Avatar user={user} size={36} presence />
            <div className="min-w-0 flex-1">
              <Link href={`/u/${user.username}`} className="flex items-center gap-1.5 truncate text-sm font-semibold hover:text-flame">
                {user.name ?? user.username} <RoleBadge role={user.role} />
              </Link>
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <span className={clsx('h-1.5 w-1.5 rounded-full', connected ? 'bg-ok' : 'bg-muted/50')} />
                {connected ? 'Live' : 'Connecting…'}
              </div>
            </div>
            <button onClick={logout} className="btn-ghost p-2" title="Sign out"><LogOut className="h-4 w-4" /></button>
          </div>
        ) : (
          <div className="card space-y-3 p-4">
            <p className="text-sm text-muted">Join the conversation — threads, live chat and more.</p>
            <div className="flex gap-2">
              <Link href="/login" className="btn-outline flex-1">Sign in</Link>
              <Link href="/register" className="btn-primary flex-1">Join</Link>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function TopBar() {
  const router = useRouter();
  const { user } = useAuth();
  const { unread } = useRealtime();
  const [q, setQ] = useState('');
  const path = usePathname();
  if (path.startsWith('/chat')) return (
    <div className="mb-4 flex items-center justify-between md:hidden"><Logo /></div>
  );
  return (
    <div className="mb-6 flex items-center gap-3">
      <div className="md:hidden"><Logo compact /></div>
      <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`); }} className="relative flex-1">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search threads, comments, people…" className="input pl-10 pr-14" />
        <span className="kbd absolute right-3 top-1/2 -translate-y-1/2">↵</span>
      </form>
      {user && (
        <Link href="/notifications" className="btn-outline relative h-[42px] w-[42px] p-0 md:hidden">
          <Bell className="h-4 w-4" />
          {!!unread && <span className="absolute -right-1 -top-1 h-4 min-w-4 rounded-full bg-ember px-1 text-[10px] font-bold text-black">{unread}</span>}
        </Link>
      )}
    </div>
  );
}

function RightRail() {
  const { online } = useRealtime();
  const [tags, setTags] = useState<Tag[]>([]);
  const [people, setPeople] = useState<UserCard[]>([]);
  const [stats, setStats] = useState<{ counts: { users: number; posts: number; messages: number }; services: Record<string, string> } | null>(null);
  useEffect(() => {
    api.get<Tag[]>('/tags').then(setTags).catch(() => undefined);
    api.get<UserCard[]>('/users').then(setPeople).catch(() => undefined);
    api.get<typeof stats>('/health').then(setStats).catch(() => undefined);
  }, []);
  const onlinePeople = people.filter((p) => online.has(p.id));
  const offline = people.filter((p) => !online.has(p.id)).slice(0, Math.max(0, 6 - onlinePeople.length));

  return (
    <aside className="sticky top-0 hidden h-screen w-[300px] shrink-0 flex-col gap-4 overflow-y-auto py-6 xl:flex">
      <div className="card overflow-hidden">
        <div className="relative p-5">
          <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-ember/20 blur-3xl" />
          <div className="flex items-center gap-2 text-flame"><Flame className="h-4 w-4" /><span className="section-title !text-flame">Hearth community</span></div>
          <p className="mt-2 text-sm text-muted">Threads for deep discussion, chat for the moment. Be kind, share generously.</p>
          {stats && (
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[['Members', stats.counts.users], ['Threads', stats.counts.posts], ['Messages', stats.counts.messages]].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-line/[0.04] py-2">
                  <div className="font-display text-lg font-bold">{v}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted">{k}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <span className="section-title flex items-center gap-2"><Users className="h-3.5 w-3.5" /> Online now</span>
          <span className="flex items-center gap-1.5 text-xs text-ok"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />{online.size}</span>
        </div>
        <div className="space-y-2.5">
          {[...onlinePeople, ...offline].map((p) => (
            <Link key={p.id} href={`/u/${p.username}`} className="flex items-center gap-3 text-sm">
              <Avatar user={p} size={30} presence />
              <span className={clsx('flex-1 truncate', online.has(p.id) ? 'text-ink' : 'text-muted')}>{p.name ?? p.username}</span>
              <RoleBadge role={p.role} />
            </Link>
          ))}
        </div>
      </div>

      <div className="card p-5">
        <div className="section-title mb-3 flex items-center gap-2"><TrendingUp className="h-3.5 w-3.5" /> Trending tags</div>
        <div className="flex flex-wrap gap-2">
          {tags.slice(0, 10).map((t) => (
            <Link key={t.id} href={`/?tag=${t.slug}`} className="chip"><Hash className="h-3 w-3" />{t.name}<span className="text-muted/50">{t.postCount}</span></Link>
          ))}
        </div>
      </div>

      {stats && (
        <div className="px-2 text-[11px] leading-5 text-muted/60">
          <Sparkles className="mr-1 inline h-3 w-3" /> search: {stats.services.search} · jobs: {stats.services.jobs} · storage: {stats.services.storage}
        </div>
      )}
    </aside>
  );
}

function Toast() {
  const { toast, dismissToast } = useRealtime();
  const router = useRouter();
  if (!toast) return null;
  const href = toast.payload.postId ? `/post/${toast.payload.postId}` : toast.payload.roomId ? `/chat?room=${toast.payload.roomId}` : toast.payload.href ?? '/notifications';
  return (
    <button onClick={() => { dismissToast(); router.push(href); }}
      className="card fixed bottom-6 right-6 z-50 flex w-[340px] animate-rise items-start gap-3 p-4 text-left shadow-glow">
      <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-ember/15 text-flame"><Bell className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{toast.payload.title}</span>
        {toast.payload.body && <span className="mt-0.5 block truncate text-xs text-muted">{toast.payload.body}</span>}
      </span>
    </button>
  );
}

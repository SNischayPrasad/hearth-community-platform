'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Clock, Flame, Hash, Inbox, Trophy, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Category, Post } from '@/lib/types';
import { PostCard } from '@/components/PostCard';
import { CategoryDot, Empty, Skeleton } from '@/components/ui';

type Feed = { items: Post[]; total: number; page: number; pages: number };
const SORTS = [
  { key: 'hot', label: 'Hot', icon: Flame },
  { key: 'new', label: 'New', icon: Clock },
  { key: 'top', label: 'Top', icon: Trophy },
] as const;

function HomeFeed() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, ready } = useAuth();
  const sort = params.get('sort') ?? 'hot';
  const tag = params.get('tag') ?? undefined;
  const category = params.get('category') ?? undefined;
  const page = Number(params.get('page') ?? 1);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [cats, setCats] = useState<Category[]>([]);

  useEffect(() => { api.get<Category[]>('/categories').then(setCats).catch(() => undefined); }, []);
  useEffect(() => {
    if (!ready) return;
    setFeed(null);
    const q = new URLSearchParams({ sort, page: String(page) });
    if (tag) q.set('tag', tag);
    if (category) q.set('category', category);
    api.get<Feed>(`/posts?${q}`).then(setFeed).catch(() => setFeed({ items: [], total: 0, page: 1, pages: 1 }));
  }, [sort, tag, category, page, ready, user?.id]);

  const go = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) v ? q.set(k, v) : q.delete(k);
    if (!('page' in patch)) q.delete('page');
    router.push(`/?${q}`);
  };
  const activeCat = cats.find((c) => c.slug === category);

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">
            {activeCat ? activeCat.name : tag ? <>#{tag}</> : user ? <>Welcome back, <span className="bg-gradient-to-r from-flame to-ember bg-clip-text text-transparent">{user.name?.split(' ')[0] ?? user.username}</span></> : 'Community'}
          </h1>
          <p className="mt-1 text-sm text-muted">{activeCat?.desc ?? (feed ? `${feed.total} threads · sorted by ${sort}` : 'Loading threads…')}</p>
        </div>
        <div className="flex rounded-xl border border-line/10 bg-surface/60 p-1">
          {SORTS.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => go({ sort: key })}
              className={clsx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition',
                sort === key ? 'bg-ember/15 text-flame' : 'text-muted hover:text-ink')}>
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>
      </header>

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
        <button onClick={() => go({ category: undefined, tag: undefined })} className={clsx('chip whitespace-nowrap py-1', !category && !tag && 'border-ember/40 text-ink')}>All</button>
        {cats.map((c) => (
          <button key={c.id} onClick={() => go({ category: c.slug, tag: undefined })}
            className={clsx('chip whitespace-nowrap py-1', category === c.slug && 'border-ember/40 bg-ember/10 text-ink')}>
            <CategoryDot color={c.color} />{c.name}
          </button>
        ))}
        {tag && <button onClick={() => go({ tag: undefined })} className="chip whitespace-nowrap border-ember/40 py-1 text-ink"><Hash className="h-3 w-3" />{tag}<X className="h-3 w-3" /></button>}
      </div>

      <div className="space-y-3">
        {!feed && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
        {feed?.items.map((p, i) => <PostCard key={p.id} post={p} index={i} />)}
        {feed && !feed.items.length && (
          <Empty icon={<Inbox className="h-6 w-6" />} title="No threads here yet" body="Be the first to start a conversation."
            action={user ? <Link href="/new" className="btn-primary">Start a thread</Link> : <Link href="/register" className="btn-primary">Join Hearth</Link>} />
        )}
      </div>

      {feed && feed.pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-2">
          <button disabled={page <= 1} onClick={() => go({ page: String(page - 1) })} className="btn-outline">Previous</button>
          <span className="px-3 text-sm text-muted">Page {feed.page} of {feed.pages}</span>
          <button disabled={page >= feed.pages} onClick={() => go({ page: String(page + 1) })} className="btn-outline">Next</button>
        </div>
      )}
    </div>
  );
}

export default function Home() {
  return <Suspense><HomeFeed /></Suspense>;
}

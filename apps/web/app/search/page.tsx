'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ArrowUp, MessageCircle, Search as SearchIcon, Zap } from 'lucide-react';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/time';
import { CategoryDot, Empty, Highlight, Skeleton } from '@/components/ui';

interface Hit { id: string; kind: 'post' | 'comment'; postId: string; title: string; snippet: string; author: string; score: number; commentCount?: number; createdAt: string; tags?: string[]; category?: { name: string; color: string } | null }
interface Result { engine: string; query: string; posts: Hit[]; comments: Hit[]; tookMs: number }

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get('q') ?? '';
  const [input, setInput] = useState(q);
  const [res, setRes] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => { setInput(q); }, [q]);
  useEffect(() => {
    if (!q) { setRes(null); return; }
    setLoading(true);
    api.get<Result>(`/search?q=${encodeURIComponent(q)}`).then(setRes).finally(() => setLoading(false));
  }, [q]);

  // Search-as-you-type (debounced).
  useEffect(() => {
    const t = setTimeout(() => { if (input.trim() !== q && input.trim().length >= 2) router.replace(`/search?q=${encodeURIComponent(input.trim())}`); }, 300);
    return () => clearTimeout(t);
  }, [input, q, router]);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-bold tracking-tight">Search</h1>
      <div className="relative mt-4">
        <SearchIcon className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-flame" />
        <input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="Try “redis”, “prisma” or “design”…" className="input py-3.5 pl-12 text-base" />
      </div>
      {res && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Zap className="h-3.5 w-3.5 text-flame" />{res.posts.length + res.comments.length} results in {res.tookMs} ms
          <span className="rounded-md bg-line/[0.05] px-1.5 py-0.5 font-mono text-[10px] uppercase">{res.engine}</span>
        </div>
      )}

      {loading && <div className="mt-6 space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>}

      {!loading && res && (
        <div className="mt-6 space-y-8">
          <section>
            <div className="section-title mb-3">Threads · {res.posts.length}</div>
            <div className="space-y-3">
              {res.posts.map((h) => (
                <Link key={h.id} href={`/post/${h.postId}`} className="card block animate-rise p-4 transition hover:border-ember/25">
                  <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                    {h.category && <span className="flex items-center gap-1.5" style={{ color: h.category.color }}><CategoryDot color={h.category.color} />{h.category.name}</span>}
                    <span>· @{h.author} · {timeAgo(h.createdAt)}</span>
                  </div>
                  <div className="font-display text-[16px] font-semibold"><Highlight text={h.title} /></div>
                  <p className="mt-1 text-sm leading-6 text-muted"><Highlight text={h.snippet} /></p>
                  <div className="mt-2 flex items-center gap-4 text-xs text-muted">
                    <span className="flex items-center gap-1"><ArrowUp className="h-3.5 w-3.5" />{h.score}</span>
                    <span className="flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5" />{h.commentCount ?? 0}</span>
                    {h.tags?.map((t) => <span key={t} className="chip">#{t}</span>)}
                  </div>
                </Link>
              ))}
              {!res.posts.length && <p className="text-sm text-muted">No threads match.</p>}
            </div>
          </section>
          <section>
            <div className="section-title mb-3">Comments · {res.comments.length}</div>
            <div className="space-y-2">
              {res.comments.map((h) => (
                <Link key={h.id} href={`/post/${h.postId}`} className="card block p-4 transition hover:border-ember/25">
                  <p className="text-sm leading-6 text-ink/85"><Highlight text={h.snippet} /></p>
                  <div className="mt-1.5 text-xs text-muted">@{h.author} on <span className="text-ink/70">{h.title}</span> · {timeAgo(h.createdAt)}</div>
                </Link>
              ))}
              {!res.comments.length && <p className="text-sm text-muted">No comments match.</p>}
            </div>
          </section>
        </div>
      )}

      {!q && <div className="mt-8"><Empty icon={<SearchIcon className="h-6 w-6" />} title="Search every thread and reply" body="Powered by Meilisearch when available, with a Postgres fallback so it always works." /></div>}
    </div>
  );
}

export default function SearchPage() {
  return <Suspense><SearchInner /></Suspense>;
}

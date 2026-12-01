'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Hash, Send, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Category, Post } from '@/lib/types';
import { Composer } from '@/components/Composer';
import { CategoryDot } from '@/components/ui';

export default function NewPost() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [cats, setCats] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (ready && !user) router.replace('/login?next=/new'); }, [ready, user, router]);
  useEffect(() => { api.get<Category[]>('/categories').then((c) => { setCats(c); setCategoryId(c.find((x) => x.slug === 'help-support')?.id ?? c[0]?.id ?? ''); }); }, []);

  function addTag() {
    const t = tagInput.trim().toLowerCase().replace(/^#/, '').replace(/[^a-z0-9-]/g, '');
    if (t && !tags.includes(t) && tags.length < 5) setTags([...tags, t]);
    setTagInput('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const post = await api.post<Post & { autoFlagged: boolean }>('/posts', { title, contentMd: content, categoryId, tags });
      router.push(`/post/${post.id}`);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">Start a thread</h1>
        <p className="mt-1 text-sm text-muted">Ask a question, share a build, or kick off a discussion. Mention people with @username.</p>
      </div>
      {error && <div className="rounded-xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</div>}
      <div className="card space-y-5 p-6">
        <div className="space-y-2">
          <span className="section-title">Category</span>
          <div className="flex flex-wrap gap-2">
            {cats.map((c) => (
              <button type="button" key={c.id} onClick={() => setCategoryId(c.id)}
                className={clsx('chip py-1.5 text-sm', categoryId === c.id && 'border-ember/50 bg-ember/10 text-ink')}>
                <CategoryDot color={c.color} />{c.name}
              </button>
            ))}
          </div>
        </div>
        <label className="block space-y-2">
          <span className="section-title">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required minLength={4}
            className="input font-display text-lg font-semibold" placeholder="What's on your mind?" />
        </label>
        <div className="space-y-2">
          <span className="section-title">Body</span>
          <Composer value={content} onChange={setContent} minRows={10} placeholder={'Write in **markdown**. Code blocks, tables and images are supported.'} />
        </div>
        <div className="space-y-2">
          <span className="section-title">Tags <span className="normal-case tracking-normal text-muted/60">(up to 5)</span></span>
          <div className="input flex flex-wrap items-center gap-2 py-2">
            {tags.map((t) => (
              <span key={t} className="chip border-ember/30 text-ink">#{t}<button type="button" onClick={() => setTags(tags.filter((x) => x !== t))}><X className="h-3 w-3" /></button></span>
            ))}
            <span className="flex flex-1 items-center gap-1"><Hash className="h-3.5 w-3.5 text-muted" />
              <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} onBlur={addTag}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }}
                placeholder={tags.length < 5 ? 'nextjs, realtime…' : ''} className="min-w-[120px] flex-1 bg-transparent outline-none placeholder:text-muted/60" />
            </span>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-3">
        <button type="button" onClick={() => router.back()} className="btn-ghost">Cancel</button>
        <button disabled={busy || !title.trim() || !content.trim()} className="btn-primary px-5 py-2.5"><Send className="h-4 w-4" />{busy ? 'Publishing…' : 'Publish thread'}</button>
      </div>
    </form>
  );
}

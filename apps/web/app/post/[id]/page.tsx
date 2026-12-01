'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, EyeOff, Flag, Link2, MessageCircle, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/time';
import type { Comment, PostDetail } from '@/lib/types';
import { Avatar, CategoryDot, RoleBadge, Skeleton, UserLink } from '@/components/ui';
import { Markdown } from '@/components/Markdown';
import { VoteButtons } from '@/components/VoteButtons';
import { CommentThread } from '@/components/CommentThread';
import { Composer } from '@/components/Composer';

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, ready, isMod } = useAuth();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!ready) return;
    api.get<PostDetail>(`/posts/${id}`).then(setPost).catch((e) => setError(e.message));
  }, [id, ready, user?.id]);

  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(''), 3000); };

  async function comment() {
    if (!text.trim() || !post) return;
    setBusy(true);
    try {
      const c = await api.post<Comment>('/comments', { postId: post.id, contentMd: text });
      setPost({ ...post, comments: [...post.comments, c], commentCount: post.commentCount + 1 }); setText('');
    } catch (e) { flash((e as Error).message); }
    finally { setBusy(false); }
  }

  async function flag(target: { postId?: string; commentId?: string }) {
    const reason = prompt('Why are you reporting this? (spam, harassment, off-topic…)');
    if (!reason) return;
    try { await api.post('/moderation/flag', { ...target, reason }); flash('Thanks — a moderator will review it.'); }
    catch (e) { flash((e as Error).message); }
  }

  async function toggleBookmark() {
    if (!post) return;
    const r = await api.post<{ bookmarked: boolean }>(`/posts/${post.id}/bookmark`);
    setPost({ ...post, bookmarked: r.bookmarked });
  }

  async function remove() {
    if (!post || !confirm('Delete this thread permanently?')) return;
    await api.del(`/posts/${post.id}`); router.push('/');
  }

  if (error) return <div className="mx-auto max-w-3xl card p-10 text-center text-muted">{error}</div>;
  if (!post) return <div className="mx-auto max-w-3xl space-y-4"><Skeleton className="h-64" /><Skeleton className="h-40" /></div>;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Back to threads</Link>

      <article className="card p-6">
        {post.hidden && <div className="mb-4 flex items-center gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad"><EyeOff className="h-4 w-4" />Hidden by moderation — only you and moderators can see this.</div>}
        <div className="flex gap-5">
          <VoteButtons path={`/posts/${post.id}`} score={post.score} myVote={post.myVote} />
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
              <Link href={`/?category=${post.category.slug}`} className="flex items-center gap-1.5 font-medium" style={{ color: post.category.color }}><CategoryDot color={post.category.color} />{post.category.name}</Link>
              <span className="text-muted/40">•</span><span>{timeAgo(post.createdAt)}</span>
            </div>
            <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight">{post.title}</h1>
            <div className="mt-4 flex items-center gap-3">
              <Avatar user={post.author} size={36} presence />
              <div className="text-sm"><div className="flex items-center gap-1.5"><UserLink user={post.author} /><RoleBadge role={post.author.role} /></div><div className="text-xs text-muted">@{post.author.username}</div></div>
            </div>
            <Markdown className="mt-5">{post.contentMd}</Markdown>
            {post.tags.length > 0 && <div className="mt-5 flex flex-wrap gap-2">{post.tags.map((t) => <Link key={t.id} href={`/?tag=${t.slug}`} className="chip">#{t.name}</Link>)}</div>}
            <div className="mt-5 flex flex-wrap items-center gap-1 border-t border-line/[0.07] pt-4 text-sm">
              <span className="mr-2 flex items-center gap-1.5 text-muted"><MessageCircle className="h-4 w-4" />{post.commentCount} comments</span>
              {user && <button onClick={toggleBookmark} className={clsx('btn-ghost', post.bookmarked && 'text-flame')}><Bookmark className="h-4 w-4" fill={post.bookmarked ? 'currentColor' : 'none'} />{post.bookmarked ? 'Saved' : 'Save'}</button>}
              <button onClick={() => { navigator.clipboard.writeText(location.href); flash('Link copied'); }} className="btn-ghost"><Link2 className="h-4 w-4" />Share</button>
              {user && user.id !== post.author.id && <button onClick={() => flag({ postId: post.id })} className="btn-ghost"><Flag className="h-4 w-4" />Report</button>}
              {(user?.id === post.author.id || isMod) && <button onClick={remove} className="btn-ghost ml-auto hover:!text-bad"><Trash2 className="h-4 w-4" />Delete</button>}
            </div>
          </div>
        </div>
      </article>

      <section className="mt-5 card p-6">
        {user ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm text-muted"><Avatar user={user} size={22} />Comment as <span className="text-ink">{user.name ?? user.username}</span></div>
            <Composer value={text} onChange={setText} minRows={3} placeholder="Share your thoughts… use @username to mention someone" />
            <div className="flex justify-end"><button onClick={comment} disabled={busy || !text.trim()} className="btn-primary">Comment</button></div>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-line/[0.07] p-4 text-sm text-muted">
            Join the discussion <Link href={`/login?next=/post/${post.id}`} className="btn-primary">Sign in to comment</Link>
          </div>
        )}
        <div className="mt-6">
          <div className="section-title mb-2">{post.comments.length} {post.comments.length === 1 ? 'reply' : 'replies'}</div>
          <CommentThread postId={post.id} comments={post.comments}
            onAdd={(c) => setPost((p) => p && ({ ...p, comments: [...p.comments, c], commentCount: p.commentCount + 1 }))}
            onFlag={(commentId) => flag({ commentId })} />
        </div>
      </section>

      {notice && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 animate-rise rounded-xl border border-line/10 bg-raised px-4 py-2.5 text-sm shadow-card">{notice}</div>}
    </div>
  );
}

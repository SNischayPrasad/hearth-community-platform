'use client';
import Link from 'next/link';
import { Bookmark, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/time';
import type { Post } from '@/lib/types';
import { Avatar, CategoryDot, RoleBadge } from './ui';
import { VoteButtons } from './VoteButtons';

export function PostCard({ post, index = 0 }: { post: Post; index?: number }) {
  const { user } = useAuth();
  const [marked, setMarked] = useState(post.bookmarked);

  async function toggle(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    if (!user) return;
    setMarked(!marked);
    try { setMarked((await api.post<{ bookmarked: boolean }>(`/posts/${post.id}/bookmark`)).bookmarked); } catch { setMarked(marked); }
  }

  return (
    <Link href={`/post/${post.id}`} style={{ animationDelay: `${index * 35}ms` }}
      className="card group flex animate-rise gap-4 p-4 pr-5 transition hover:-translate-y-px hover:border-ember/25 hover:shadow-glow">
      <div className="pt-0.5"><VoteButtons path={`/posts/${post.id}`} score={post.score} myVote={post.myVote} /></div>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5 font-medium" style={{ color: post.category.color }}><CategoryDot color={post.category.color} />{post.category.name}</span>
          <span className="text-muted/40">•</span>
          <Avatar user={post.author} size={18} />
          <span className="text-ink/80">{post.author.name ?? post.author.username}</span>
          <RoleBadge role={post.author.role} />
          <span className="text-muted/40">•</span>
          <span>{timeAgo(post.createdAt)}</span>
        </div>
        <h2 className="font-display text-[17px] font-semibold leading-snug tracking-tight text-ink transition group-hover:text-flame">{post.title}</h2>
        {post.excerpt && <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted">{post.excerpt}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {post.tags.map((t) => <span key={t.id} className="chip">#{t.name}</span>)}
          <span className="ml-auto flex items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" />{post.commentCount}</span>
            {user && (
              <button onClick={toggle} aria-label="Bookmark" className={clsx('transition hover:text-flame', marked && 'text-flame')}>
                <Bookmark className="h-4 w-4" fill={marked ? 'currentColor' : 'none'} />
              </button>
            )}
          </span>
        </div>
      </div>
    </Link>
  );
}

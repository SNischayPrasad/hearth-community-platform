'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CalendarDays, Flame, MessageCircle, MessagesSquare, PenLine } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import type { Post, UserCard } from '@/lib/types';
import { Avatar, Empty, RoleBadge, Skeleton } from '@/components/ui';
import { PostCard } from '@/components/PostCard';

interface Profile extends UserCard { bio: string | null; createdAt: string; bannedAt: string | null; karma: number; _count: { posts: number; comments: number }; posts: Post[] }

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user } = useAuth();
  const { online } = useRealtime();
  const router = useRouter();
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get<Profile>(`/users/${username}`).then(setP).catch((e) => setErr(e.message)); }, [username]);

  async function message() {
    if (!p) return;
    if (!user) return router.push('/login');
    const room = await api.post<{ id: string }>('/rooms/dm', { userId: p.id });
    router.push(`/chat?room=${room.id}`);
  }

  if (err) return <div className="mx-auto max-w-3xl card p-10 text-center text-muted">{err}</div>;
  if (!p) return <div className="mx-auto max-w-3xl"><Skeleton className="h-56" /></div>;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="card overflow-hidden">
        <div className="h-28 bg-gradient-to-br from-ember/40 via-flame/15 to-transparent" />
        <div className="-mt-12 px-6 pb-6">
          <div className="flex items-end justify-between gap-4">
            <div className="rounded-full border-4 border-surface"><Avatar user={p} size={88} presence /></div>
            {user?.id !== p.id && <button onClick={message} className="btn-primary"><MessagesSquare className="h-4 w-4" />Message</button>}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold">{p.name ?? p.username}</h1><RoleBadge role={p.role} />
            {p.bannedAt && <span className="rounded-md bg-bad/15 px-1.5 text-xs text-bad">Suspended</span>}
          </div>
          <div className="text-sm text-muted">@{p.username} · {online.has(p.id) ? <span className="text-ok">online now</span> : 'offline'}</div>
          {p.bio && <p className="mt-3 text-[15px] text-ink/85">{p.bio}</p>}
          <div className="mt-4 flex flex-wrap gap-5 text-sm text-muted">
            <span className="flex items-center gap-1.5"><Flame className="h-4 w-4 text-flame" /><b className="text-ink">{p.karma}</b> karma</span>
            <span className="flex items-center gap-1.5"><PenLine className="h-4 w-4" /><b className="text-ink">{p._count.posts}</b> threads</span>
            <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" /><b className="text-ink">{p._count.comments}</b> comments</span>
            <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />Joined {new Date(p.createdAt).toLocaleDateString([], { month: 'long', year: 'numeric' })}</span>
          </div>
        </div>
      </div>
      <div className="section-title mb-3 mt-8">Recent threads</div>
      <div className="space-y-3">
        {p.posts.map((post, i) => <PostCard key={post.id} post={{ ...post, myVote: null, bookmarked: false, excerpt: post.contentMd.slice(0, 200) }} index={i} />)}
        {!p.posts.length && <Empty icon={<PenLine className="h-6 w-6" />} title="No threads yet" />}
      </div>
    </div>
  );
}

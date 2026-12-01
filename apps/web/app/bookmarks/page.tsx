'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Post } from '@/lib/types';
import { PostCard } from '@/components/PostCard';
import { Empty, Skeleton } from '@/components/ui';

export default function BookmarksPage() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [posts, setPosts] = useState<Post[] | null>(null);
  useEffect(() => { if (ready && !user) router.replace('/login?next=/bookmarks'); }, [ready, user, router]);
  useEffect(() => { if (user) api.get<Post[]>('/users/me/bookmarks').then(setPosts); }, [user]);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-bold tracking-tight">Bookmarks</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Threads you saved for later.</p>
      <div className="space-y-3">
        {!posts && [0, 1].map((i) => <Skeleton key={i} className="h-32" />)}
        {posts?.map((p, i) => <PostCard key={p.id} post={{ ...p, myVote: p.myVote ?? null, excerpt: p.contentMd.slice(0, 200) }} index={i} />)}
        {posts && !posts.length && <Empty icon={<Bookmark className="h-6 w-6" />} title="No bookmarks yet" body="Tap the bookmark icon on any thread to save it here." />}
      </div>
    </div>
  );
}

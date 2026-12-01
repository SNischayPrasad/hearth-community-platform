'use client';
import clsx from 'clsx';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { VoteType } from '@/lib/types';

/** Optimistic voting: UI updates immediately, then reconciles with the server's score. */
export function VoteButtons({ path, score: initial, myVote: initialVote, vertical = true, size = 'md' }: {
  path: string; score: number; myVote: VoteType | null; vertical?: boolean; size?: 'sm' | 'md';
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [score, setScore] = useState(initial);
  const [mine, setMine] = useState<VoteType | null>(initialVote);
  const [busy, setBusy] = useState(false);

  async function vote(type: VoteType, e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    if (!user) return router.push('/login');
    if (busy) return;
    const val = (t: VoteType | null) => (t === 'UP' ? 1 : t === 'DOWN' ? -1 : 0);
    const next = mine === type ? null : type;
    const prev = { score, mine };
    setScore(score - val(mine) + val(next)); setMine(next); setBusy(true);
    try { const r = await api.post<{ score: number; myVote: VoteType | null }>(`${path}/vote`, { type }); setScore(r.score); setMine(r.myVote); }
    catch { setScore(prev.score); setMine(prev.mine); }
    finally { setBusy(false); }
  }

  const icon = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  return (
    <div className={clsx('flex items-center', vertical ? 'flex-col gap-0.5' : 'gap-1')}>
      <button aria-label="Upvote" onClick={(e) => vote('UP', e)}
        className={clsx('rounded-lg p-1 transition hover:bg-ember/15', mine === 'UP' ? 'text-flame' : 'text-muted hover:text-flame')}>
        <ChevronUp className={icon} strokeWidth={2.5} />
      </button>
      <span className={clsx('min-w-6 text-center font-display font-bold tabular-nums', size === 'sm' ? 'text-xs' : 'text-sm',
        mine === 'UP' ? 'text-flame' : mine === 'DOWN' ? 'text-sky-300' : 'text-ink')}>{score}</span>
      <button aria-label="Downvote" onClick={(e) => vote('DOWN', e)}
        className={clsx('rounded-lg p-1 transition hover:bg-sky-400/10', mine === 'DOWN' ? 'text-sky-300' : 'text-muted hover:text-sky-300')}>
        <ChevronDown className={icon} strokeWidth={2.5} />
      </button>
    </div>
  );
}

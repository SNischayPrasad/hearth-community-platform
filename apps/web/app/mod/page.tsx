'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Ban, Bot, Check, Clock4, EyeOff, Gauge, Play, Plus, ShieldCheck, Trash2, UserX, Webhook as WebhookIcon, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/time';
import { Empty, Skeleton } from '@/components/ui';

type Status = 'PENDING' | 'APPROVED' | 'REJECTED';
interface Author { id: string; username: string; bannedAt: string | null }
interface FlagRow {
  id: string; reason: string; status: Status; toxicity: number | null; createdAt: string; resolvedAt: string | null;
  reporter: { username: string } | null; resolver: { username: string } | null;
  targetPost: { id: string; title: string; contentMd: string; hidden: boolean; author: Author } | null;
  targetComment: { id: string; contentMd: string; postId: string; hidden: boolean; author: Author } | null;
}
interface Stats { pending: number; auto: number; resolved24h: number; banned: number; threshold: number }
interface Hook { id: string; url: string; events: string[]; active: boolean; secret: string }

function ToxicityMeter({ value, threshold }: { value: number; threshold: number }) {
  const pct = Math.round(value * 100);
  const color = value >= 0.9 ? 'bg-bad' : value >= threshold ? 'bg-ember' : 'bg-ok';
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 w-28 overflow-hidden rounded-full bg-line/10">
        <div className={clsx('h-full rounded-full', color)} style={{ width: `${pct}%` }} />
        <div className="absolute top-0 h-full w-px bg-ink/60" style={{ left: `${threshold * 100}%` }} />
      </div>
      <span className="font-mono text-xs text-muted">{value.toFixed(2)}</span>
    </div>
  );
}

export default function ModPage() {
  const { user, ready, isMod, isAdmin } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<Status>('PENDING');
  const [flags, setFlags] = useState<FlagRow[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [hooks, setHooks] = useState<Hook[]>([]);
  const [jobs, setJobs] = useState<{ mode: string; digestCron: string; lastRuns: Record<string, { at: string; result: unknown }> } | null>(null);
  const [hookUrl, setHookUrl] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => { if (ready && !isMod) router.replace('/'); }, [ready, isMod, router]);
  const load = useCallback(() => {
    api.get<FlagRow[]>(`/moderation/queue?status=${status}`).then(setFlags);
    api.get<Stats>('/moderation/stats').then(setStats);
    if (isAdmin) { api.get<Hook[]>('/webhooks').then(setHooks); api.get<typeof jobs>('/jobs').then(setJobs); }
  }, [status, isAdmin]);
  useEffect(() => { if (isMod) { setFlags(null); load(); } }, [isMod, load]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000); };
  async function resolve(id: string, s: 'APPROVED' | 'REJECTED') { await api.post(`/moderation/resolve/${id}`, { status: s }); flash(s === 'APPROVED' ? 'Content removed' : 'Report dismissed'); load(); }
  async function ban(a: Author) {
    const reason = prompt(`Ban @${a.username}? Reason:`, 'Spam / repeated violations'); if (!reason) return;
    try { await api.post(`/moderation/ban/${a.id}`, { reason }); flash(`@${a.username} banned`); load(); } catch (e) { flash((e as Error).message); }
  }
  async function unban(a: Author) { await api.post(`/moderation/unban/${a.id}`); flash(`@${a.username} unbanned`); load(); }
  async function runJob(name: 'digest' | 'triage') { const r = await api.post<{ result?: unknown }>(`/jobs/${name}/run`); flash(`${name}: ${JSON.stringify(r.result ?? r)}`); load(); }
  async function addHook(e: React.FormEvent) {
    e.preventDefault();
    try { await api.post('/webhooks', { url: hookUrl, events: ['post.created', 'comment.created', 'message.created', 'flag.created'] }); setHookUrl(''); load(); }
    catch (err) { flash((err as Error).message); }
  }

  if (!user || !isMod) return null;
  const tiles = stats ? [
    { label: 'Pending reports', value: stats.pending, icon: Clock4, tint: 'text-flame bg-ember/15' },
    { label: 'Auto-flagged', value: stats.auto, icon: Bot, tint: 'text-violet-300 bg-violet-400/10' },
    { label: 'Resolved (24h)', value: stats.resolved24h, icon: ShieldCheck, tint: 'text-emerald-300 bg-emerald-400/10' },
    { label: 'Banned users', value: stats.banned, icon: UserX, tint: 'text-rose-300 bg-rose-400/10' },
  ] : [];

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold tracking-tight">Moderation</h1>
        <p className="mt-1 text-sm text-muted">Review reports, tune auto-moderation and keep the community healthy. Toxicity threshold: <span className="font-mono text-ink">{stats?.threshold ?? '…'}</span></p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(({ label, value, icon: I, tint }) => (
          <div key={label} className="card p-4">
            <span className={clsx('flex h-9 w-9 items-center justify-center rounded-xl', tint)}><I className="h-[18px] w-[18px]" /></span>
            <div className="mt-3 font-display text-2xl font-bold">{value}</div>
            <div className="text-xs text-muted">{label}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex w-fit gap-1 rounded-xl border border-line/10 bg-surface/60 p-1 text-sm">
        {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={clsx('rounded-lg px-3 py-1.5', status === s ? 'bg-ember/15 text-flame' : 'text-muted hover:text-ink')}>
            {s === 'PENDING' ? 'Queue' : s === 'APPROVED' ? 'Removed' : 'Dismissed'}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {!flags && [0, 1].map((i) => <Skeleton key={i} className="h-40" />)}
        {flags?.map((f) => {
          const target = f.targetPost ?? f.targetComment;
          const author = target?.author;
          const link = f.targetPost ? `/post/${f.targetPost.id}` : f.targetComment ? `/post/${f.targetComment.postId}` : '#';
          return (
            <div key={f.id} className="card animate-rise p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={clsx('rounded-md px-2 py-0.5 font-semibold uppercase tracking-wider', f.reporter ? 'bg-sky-400/10 text-sky-300' : 'bg-violet-400/10 text-violet-300')}>
                  {f.reporter ? `Reported by @${f.reporter.username}` : 'Auto-flagged'}
                </span>
                <span className="rounded-md bg-line/[0.05] px-2 py-0.5 text-muted">{f.targetPost ? 'Thread' : 'Comment'}</span>
                {target?.hidden && <span className="flex items-center gap-1 text-bad"><EyeOff className="h-3 w-3" />hidden</span>}
                <span className="ml-auto text-muted">{timeAgo(f.createdAt)}</span>
              </div>
              <Link href={link} className="mt-3 block rounded-xl border border-line/[0.07] bg-bg/50 p-4 transition hover:border-ember/30">
                {f.targetPost && <div className="mb-1 font-display font-semibold">{f.targetPost.title}</div>}
                <p className="line-clamp-3 text-sm text-muted">{target?.contentMd || '[deleted]'}</p>
                <div className="mt-2 text-xs text-muted/80">by <span className="text-ink/80">@{author?.username}</span>{author?.bannedAt && <span className="ml-2 text-bad">banned</span>}</div>
              </Link>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 text-sm"><span className="text-muted">Reason:</span> {f.reason}</div>
                {f.toxicity !== null && stats && <div className="flex items-center gap-2 text-xs text-muted"><Gauge className="h-3.5 w-3.5" /><ToxicityMeter value={f.toxicity} threshold={stats.threshold} /></div>}
              </div>
              {f.status === 'PENDING' ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line/[0.07] pt-4">
                  <button onClick={() => resolve(f.id, 'APPROVED')} className="btn bg-bad/15 text-bad hover:bg-bad/25"><Trash2 className="h-4 w-4" />Remove content</button>
                  <button onClick={() => resolve(f.id, 'REJECTED')} className="btn-outline"><Check className="h-4 w-4" />Keep — dismiss</button>
                  {author && (author.bannedAt
                    ? <button onClick={() => unban(author)} className="btn-ghost ml-auto">Unban @{author.username}</button>
                    : <button onClick={() => ban(author)} className="btn-ghost ml-auto hover:!text-bad"><Ban className="h-4 w-4" />Ban @{author.username}</button>)}
                </div>
              ) : (
                <div className="mt-3 text-xs text-muted">Resolved by @{f.resolver?.username} {f.resolvedAt && timeAgo(f.resolvedAt)}</div>
              )}
            </div>
          );
        })}
        {flags && !flags.length && <Empty icon={<ShieldCheck className="h-6 w-6" />} title="Queue is clear" body="Nothing needs your attention. Nice work." />}
      </div>

      {isAdmin && (
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <div className="card p-5">
            <div className="section-title mb-1">Background jobs</div>
            <p className="mb-4 text-xs text-muted">Runner: <span className="font-mono text-ink">{jobs?.mode}</span> · digest cron <span className="font-mono text-ink">{jobs?.digestCron}</span></p>
            {(['digest', 'triage'] as const).map((j) => (
              <div key={j} className="flex items-center justify-between border-t border-line/[0.06] py-3 text-sm">
                <div><div className="font-medium capitalize">{j}</div><div className="text-xs text-muted">{jobs?.lastRuns[j] ? `last run ${timeAgo(jobs.lastRuns[j].at)}` : 'not run yet'}</div></div>
                <button onClick={() => runJob(j)} className="btn-outline py-1.5"><Play className="h-3.5 w-3.5" />Run now</button>
              </div>
            ))}
          </div>
          <div className="card p-5">
            <div className="section-title mb-1 flex items-center gap-2"><WebhookIcon className="h-3.5 w-3.5" />Webhooks</div>
            <p className="mb-3 text-xs text-muted">Signed JSON POSTs (HMAC-SHA256) for posts, comments, messages and flags.</p>
            <form onSubmit={addHook} className="flex gap-2">
              <input value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} placeholder="https://example.com/hook" className="input py-2" type="url" required />
              <button className="btn-primary px-3"><Plus className="h-4 w-4" /></button>
            </form>
            <div className="mt-3 space-y-2">
              {hooks.map((h) => (
                <div key={h.id} className="flex items-center gap-2 rounded-lg bg-line/[0.03] px-3 py-2 text-xs">
                  <span className={clsx('h-1.5 w-1.5 rounded-full', h.active ? 'bg-ok' : 'bg-muted')} />
                  <span className="flex-1 truncate font-mono">{h.url}</span>
                  <button onClick={async () => { await api.del(`/webhooks/${h.id}`); load(); }} className="text-muted hover:text-bad"><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {msg && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 animate-rise rounded-xl border border-line/10 bg-raised px-4 py-2.5 text-sm shadow-card">{msg}</div>}
    </div>
  );
}

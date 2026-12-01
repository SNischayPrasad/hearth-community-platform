'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Hash, Loader2, MessageSquarePlus, Paperclip, Search, SendHorizontal, Users, Wifi, WifiOff, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { clock, dayLabel } from '@/lib/time';
import type { Channel, DmRoom, Message, UserCard } from '@/lib/types';
import { Avatar, Empty, RoleBadge } from '@/components/ui';

type Rooms = { channels: Channel[]; dms: DmRoom[] };
type Typer = { id: string; username: string; name?: string | null; until: number };

function MessageText({ text }: { text: string }) {
  const parts = text.split(/(@[a-zA-Z0-9_]{2,32}|`[^`]+`|https?:\/\/\S+)/g);
  return <>{parts.map((p, i) =>
    p.startsWith('@') ? <Link key={i} href={`/u/${p.slice(1)}`} className="rounded bg-ember/15 px-1 font-medium text-flame">{p}</Link>
    : p.startsWith('`') && p.length > 2 ? <code key={i} className="rounded bg-line/[0.07] px-1 font-mono text-[0.85em] text-flame">{p.slice(1, -1)}</code>
    : /^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="text-flame underline decoration-flame/30">{p}</a>
    : <span key={i}>{p}</span>)}</>;
}

function ChatInner() {
  const { user, ready } = useAuth();
  const { chat, typing, online, connected } = useRealtime();
  const router = useRouter();
  const params = useSearchParams();
  const [rooms, setRooms] = useState<Rooms | null>(null);
  const [activeId, setActiveId] = useState<string | null>(params.get('room'));
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [typers, setTypers] = useState<Record<string, Typer>>({});
  const [people, setPeople] = useState<UserCard[]>([]);
  const [picker, setPicker] = useState(false);
  const [pickerQ, setPickerQ] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTypingSent = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeRef = useRef(activeId);
  activeRef.current = activeId;

  useEffect(() => { if (ready && !user) router.replace('/login?next=/chat'); }, [ready, user, router]);

  const loadRooms = useCallback(() => api.get<Rooms>('/rooms').then((r) => {
    const current = activeRef.current ?? r.channels.find((c) => c.slug === 'general')?.id ?? r.channels[0]?.id ?? null;
    // The room being opened is read by definition — don't flash a stale unread badge on it.
    setRooms({ channels: r.channels.map((c) => (c.id === current ? { ...c, unread: 0 } : c)), dms: r.dms.map((d) => (d.id === current ? { ...d, unread: 0 } : d)) });
    setActiveId((cur) => cur ?? current);
  }), []);
  useEffect(() => { if (user) { loadRooms(); api.get<UserCard[]>('/users').then(setPeople); } }, [user, loadRooms]);

  const active = useMemo(() => {
    if (!rooms || !activeId) return null;
    const ch = rooms.channels.find((c) => c.id === activeId);
    if (ch) return { kind: 'CHANNEL' as const, id: ch.id, title: ch.slug, topic: ch.topic, ch };
    const dm = rooms.dms.find((d) => d.id === activeId);
    if (dm) return { kind: 'DM' as const, id: dm.id, title: dm.other.name ?? dm.other.username, topic: `@${dm.other.username}`, dm };
    return null;
  }, [rooms, activeId]);

  const scrollToEnd = (smooth = false) => requestAnimationFrame(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));

  // Join the active room: history over REST, live updates over sockets.
  useEffect(() => {
    if (!activeId || !chat || !typing) return;
    setLoading(true); setMessages([]); setTypers({}); setError('');
    api.get<{ items: Message[]; hasMore: boolean }>(`/rooms/${activeId}/messages`).then((r) => {
      setMessages(r.items); setHasMore(r.hasMore); setLoading(false); scrollToEnd();
    });
    const join = () => { chat.emit('room:join', activeId); typing.emit('typing:join', activeId); };
    join();
    chat.on('connect', join);
    api.post(`/rooms/${activeId}/read`).catch(() => undefined);
    setRooms((r) => r && ({ channels: r.channels.map((c) => (c.id === activeId ? { ...c, unread: 0 } : c)), dms: r.dms.map((d) => (d.id === activeId ? { ...d, unread: 0 } : d)) }));
    router.replace(`/chat?room=${activeId}`, { scroll: false });
    return () => { chat.off('connect', join); chat.emit('room:leave', activeId); typing.emit('typing:leave', activeId); };
  }, [activeId, chat, typing, router]);

  // Live events.
  useEffect(() => {
    if (!chat || !typing) return;
    const onMessage = (m: Message) => {
      if (m.roomId === activeRef.current) {
        setMessages((prev) => {
          const i = prev.findIndex((x) => (m.clientId && x.clientId === m.clientId) || x.id === m.id);
          if (i >= 0) { const next = [...prev]; next[i] = { ...m, pending: false }; return next; }
          return [...prev, m];
        });
        setTypers((t) => { const n = { ...t }; delete n[m.authorId]; return n; });
        const el = scroller.current;
        if (!el || el.scrollHeight - el.scrollTop - el.clientHeight < 200 || m.authorId === user?.id) scrollToEnd(true);
        chat.emit('room:read', m.roomId);
      } else {
        setRooms((r) => r && ({
          channels: r.channels.map((c) => (c.id === m.roomId ? { ...c, unread: c.unread + 1 } : c)),
          dms: r.dms.map((d) => (d.id === m.roomId ? { ...d, unread: d.unread + 1, lastMessage: m } : d)),
        }));
      }
    };
    const onTyping = ({ roomId, user: u, isTyping }: { roomId: string; user: Typer; isTyping: boolean }) => {
      if (roomId !== activeRef.current) return;
      setTypers((t) => { const n = { ...t }; if (isTyping) n[u.id] = { ...u, until: Date.now() + 4000 }; else delete n[u.id]; return n; });
    };
    chat.on('message:new', onMessage);
    typing.on('typing', onTyping);
    const sweep = setInterval(() => setTypers((t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v.until > Date.now()))), 1000);
    return () => { chat.off('message:new', onMessage); typing.off('typing', onTyping); clearInterval(sweep); };
  }, [chat, typing, user?.id]);

  async function loadOlder() {
    if (!activeId || !messages.length) return;
    const el = scroller.current; const h = el?.scrollHeight ?? 0;
    const r = await api.get<{ items: Message[]; hasMore: boolean }>(`/rooms/${activeId}/messages?before=${messages[0].id}`);
    setMessages((m) => [...r.items, ...m]); setHasMore(r.hasMore);
    requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - h; });
  }

  function onType(v: string) {
    setText(v);
    if (!typing || !activeId) return;
    const now = Date.now();
    if (now - lastTypingSent.current > 1500) { typing.emit('typing', { roomId: activeId, isTyping: true }); lastTypingSent.current = now; }
    clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => { typing.emit('typing', { roomId: activeId, isTyping: false }); lastTypingSent.current = 0; }, 2500);
  }

  function send(extra?: { type: 'IMAGE' | 'FILE'; fileUrl: string; text?: string }) {
    const body = extra?.text ?? text.trim();
    if (!chat || !activeId || !user || (!body && !extra)) return;
    const clientId = crypto.randomUUID();
    const optimistic: Message = {
      id: clientId, clientId, roomId: activeId, authorId: user.id, type: extra?.type ?? 'TEXT', text: body || null,
      fileUrl: extra?.fileUrl ?? null, createdAt: new Date().toISOString(), author: user, pending: true,
    };
    setMessages((m) => [...m, optimistic]); scrollToEnd(true);
    if (!extra) setText('');
    clearTimeout(stopTimer.current); typing?.emit('typing', { roomId: activeId, isTyping: false }); lastTypingSent.current = 0;
    chat.timeout(8000).emit('message:send', { roomId: activeId, text: body, clientId, ...(extra ?? {}) }, (err: Error | null, res: { ok: boolean; error?: string }) => {
      if (err || !res?.ok) {
        const reason = err ? 'Not delivered — check your connection' : res.error ?? 'Failed';
        setMessages((m) => m.map((x) => (x.clientId === clientId ? { ...x, pending: false, failed: reason } : x)));
        setError(reason);
      }
    });
  }

  async function attach(f: File) {
    setUploading(true);
    try { const r = await api.upload(f); send({ type: r.isImage ? 'IMAGE' : 'FILE', fileUrl: r.url, text: r.isImage ? '' : r.name }); }
    catch (e) { setError((e as Error).message); }
    finally { setUploading(false); }
  }

  async function openDm(u: UserCard) {
    const room = await api.post<{ id: string }>('/rooms/dm', { userId: u.id });
    setPicker(false); setPickerQ('');
    await loadRooms(); setActiveId(room.id);
  }

  const typingNames = Object.values(typers).filter((t) => t.id !== user?.id).map((t) => t.name?.split(' ')[0] ?? t.username);
  const onlineMembers = people.filter((p) => online.has(p.id));
  const offlineMembers = people.filter((p) => !online.has(p.id));

  // Group consecutive messages by the same author within 5 minutes; insert day dividers.
  const rows = useMemo(() => {
    const out: Array<{ kind: 'day'; label: string } | { kind: 'msg'; m: Message; head: boolean }> = [];
    let lastDay = ''; let prev: Message | null = null;
    for (const m of messages) {
      const day = dayLabel(m.createdAt);
      if (day !== lastDay) { out.push({ kind: 'day', label: day }); lastDay = day; prev = null; }
      const head = !prev || prev.authorId !== m.authorId || +new Date(m.createdAt) - +new Date(prev.createdAt) > 5 * 60_000;
      out.push({ kind: 'msg', m, head }); prev = m;
    }
    return out;
  }, [messages]);

  if (!user) return null;

  return (
    <div className="flex h-[calc(100vh-3rem)] gap-4">
      {/* Rooms */}
      <aside className="card hidden w-[250px] shrink-0 flex-col overflow-hidden lg:flex">
        <div className="flex items-center justify-between border-b border-line/[0.07] px-4 py-3.5">
          <span className="font-display font-semibold">Messages</span>
          <span className={clsx('flex items-center gap-1.5 text-[11px]', connected ? 'text-ok' : 'text-muted')}>
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}{connected ? 'Live' : 'Offline'}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          <div className="section-title px-2 pb-1.5 pt-2">Channels</div>
          {rooms?.channels.map((c) => (
            <button key={c.id} onClick={() => setActiveId(c.id)}
              className={clsx('flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition',
                activeId === c.id ? 'bg-ember/10 text-ink' : 'text-muted hover:bg-line/[0.04] hover:text-ink', c.unread > 0 && 'font-semibold text-ink')}>
              <Hash className={clsx('h-4 w-4', activeId === c.id ? 'text-flame' : 'text-muted/70')} />
              <span className="flex-1 truncate">{c.slug}</span>
              {c.unread > 0 && <span className="rounded-full bg-ember px-1.5 text-[10px] font-bold leading-[18px] text-black">{c.unread}</span>}
            </button>
          ))}
          <div className="flex items-center justify-between px-2 pb-1.5 pt-5">
            <span className="section-title">Direct messages</span>
            <button onClick={() => setPicker(true)} className="text-muted hover:text-flame" title="New message"><MessageSquarePlus className="h-4 w-4" /></button>
          </div>
          {rooms?.dms.map((d) => (
            <button key={d.id} onClick={() => setActiveId(d.id)}
              className={clsx('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition',
                activeId === d.id ? 'bg-ember/10' : 'hover:bg-line/[0.04]')}>
              <Avatar user={d.other} size={30} presence />
              <span className="min-w-0 flex-1">
                <span className={clsx('block truncate text-sm', d.unread ? 'font-semibold text-ink' : 'text-ink/85')}>{d.other.name ?? d.other.username}</span>
                <span className="block truncate text-xs text-muted">{d.lastMessage?.text ?? 'Say hello 👋'}</span>
              </span>
              {d.unread > 0 && <span className="h-2 w-2 rounded-full bg-ember" />}
            </button>
          ))}
        </div>
      </aside>

      {/* Conversation */}
      <section className="card flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex items-center gap-3 border-b border-line/[0.07] px-5 py-3.5">
          {active?.kind === 'DM' ? <Avatar user={active.dm.other} size={34} presence /> : <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember/10 text-flame"><Hash className="h-[18px] w-[18px]" /></span>}
          <div className="min-w-0 flex-1">
            <div className="font-display text-[17px] font-semibold">{active?.title ?? '…'}</div>
            <div className="truncate text-xs text-muted">
              {active?.kind === 'DM' ? (online.has(active.dm.other.id) ? <span className="text-ok">● Online</span> : 'Offline') : active?.topic}
            </div>
          </div>
          {active?.kind === 'CHANNEL' && <span className="flex items-center gap-1.5 rounded-full bg-line/[0.04] px-2.5 py-1 text-xs text-muted"><Users className="h-3.5 w-3.5" />{active.ch.memberCount} · <span className="text-ok">{onlineMembers.length} online</span></span>}
        </header>

        <div ref={scroller} className="flex-1 overflow-y-auto px-5 py-4">
          {hasMore && <div className="mb-3 text-center"><button onClick={loadOlder} className="btn-ghost text-xs">Load earlier messages</button></div>}
          {loading && <div className="flex h-full items-center justify-center text-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>}
          {!loading && !messages.length && <Empty icon={<Hash className="h-6 w-6" />} title={`This is the start of ${active?.kind === 'DM' ? 'your conversation' : '#' + active?.title}`} body="Send the first message — everyone here will see it instantly." />}
          {rows.map((r, i) => r.kind === 'day' ? (
            <div key={`d${i}`} className="my-4 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-muted/70">
              <span className="h-px flex-1 bg-line/[0.07]" />{r.label}<span className="h-px flex-1 bg-line/[0.07]" />
            </div>
          ) : (
            <div key={r.m.clientId ?? r.m.id} className={clsx('group flex gap-3 rounded-xl px-2 py-0.5 hover:bg-line/[0.025]', r.head && 'mt-3', r.m.pending && 'opacity-60')}>
              <div className="w-9 shrink-0">{r.head ? <Avatar user={r.m.author} size={36} /> : <span className="hidden pt-1 text-[10px] text-muted/60 group-hover:block">{clock(r.m.createdAt)}</span>}</div>
              <div className="min-w-0 flex-1">
                {r.head && (
                  <div className="flex items-baseline gap-2">
                    <Link href={`/u/${r.m.author.username}`} className="text-sm font-semibold hover:text-flame">{r.m.author.name ?? r.m.author.username}</Link>
                    <RoleBadge role={r.m.author.role} />
                    <span className="text-[11px] text-muted/70">{clock(r.m.createdAt)}</span>
                  </div>
                )}
                {r.m.type === 'IMAGE' && r.m.fileUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <a href={r.m.fileUrl} target="_blank" rel="noreferrer"><img src={r.m.fileUrl} alt="" className="mt-1 max-h-72 rounded-xl border border-line/10" /></a>
                )}
                {r.m.type === 'FILE' && r.m.fileUrl && (
                  <a href={r.m.fileUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-2 rounded-xl border border-line/10 bg-line/[0.03] px-3 py-2 text-sm hover:border-ember/40"><FileText className="h-4 w-4 text-flame" />{r.m.text ?? 'Attachment'}</a>
                )}
                {r.m.text && r.m.type === 'TEXT' && <p className="whitespace-pre-wrap break-words text-[14.5px] leading-6 text-ink/90"><MessageText text={r.m.text} /></p>}
                {r.m.failed && <p className="text-xs text-bad">{r.m.failed}</p>}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 pb-4">
          <div className="h-5 pl-1 text-xs text-muted">
            {typingNames.length > 0 && (
              <span className="flex items-center gap-2">
                <span className="flex gap-0.5">{[0, 1, 2].map((d) => <span key={d} className="h-1.5 w-1.5 animate-blink rounded-full bg-flame" style={{ animationDelay: `${d * 0.15}s` }} />)}</span>
                <b className="font-medium text-ink/80">{typingNames.slice(0, 3).join(', ')}</b> {typingNames.length === 1 ? 'is' : 'are'} typing…
              </span>
            )}
          </div>
          {error && <div className="mb-2 flex items-center justify-between rounded-lg bg-bad/10 px-3 py-1.5 text-xs text-bad">{error}<button onClick={() => setError('')}><X className="h-3 w-3" /></button></div>}
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2 rounded-2xl border border-line/10 bg-bg/60 p-2 focus-within:border-ember/50 focus-within:ring-4 focus-within:ring-ember/10">
            <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost p-2" title="Attach">{uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Paperclip className="h-5 w-5" />}</button>
            <input ref={fileRef} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) attach(f); e.target.value = ''; }} />
            <textarea value={text} onChange={(e) => onType(e.target.value)} rows={1}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder={active ? `Message ${active.kind === 'DM' ? '@' + active.dm.other.username : '#' + active.title}` : 'Pick a room'}
              className="max-h-40 flex-1 resize-none bg-transparent px-1 py-2 text-[14.5px] outline-none placeholder:text-muted/60" />
            <button disabled={!text.trim()} className="btn-primary h-10 w-10 p-0" title="Send"><SendHorizontal className="h-[18px] w-[18px]" /></button>
          </form>
        </div>
      </section>

      {/* Members */}
      <aside className="card hidden w-[230px] shrink-0 flex-col overflow-hidden xl:flex">
        <div className="border-b border-line/[0.07] px-4 py-3.5 font-display font-semibold">Members</div>
        <div className="flex-1 space-y-1 overflow-y-auto p-3">
          <div className="section-title px-1 pb-1">Online — {onlineMembers.length}</div>
          {onlineMembers.map((p) => <Member key={p.id} p={p} onDm={p.id !== user.id ? () => openDm(p) : undefined} />)}
          <div className="section-title px-1 pb-1 pt-4">Offline — {offlineMembers.length}</div>
          {offlineMembers.map((p) => <Member key={p.id} p={p} dim onDm={p.id !== user.id ? () => openDm(p) : undefined} />)}
        </div>
      </aside>

      {picker && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-32 backdrop-blur-sm" onClick={() => setPicker(false)}>
          <div className="card w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
            <div className="relative"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input autoFocus value={pickerQ} onChange={(e) => setPickerQ(e.target.value)} placeholder="Find someone to message…" className="input pl-10" /></div>
            <div className="mt-3 max-h-80 space-y-1 overflow-y-auto">
              {people.filter((p) => p.id !== user.id && (p.username + (p.name ?? '')).toLowerCase().includes(pickerQ.toLowerCase())).map((p) => (
                <button key={p.id} onClick={() => openDm(p)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-line/[0.05]">
                  <Avatar user={p} size={32} presence /><span className="flex-1"><span className="block text-sm font-medium">{p.name}</span><span className="text-xs text-muted">@{p.username}</span></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Member({ p, dim, onDm }: { p: UserCard; dim?: boolean; onDm?: () => void }) {
  return (
    <button onClick={onDm} disabled={!onDm} className={clsx('flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-line/[0.04]', dim && 'opacity-50')}>
      <Avatar user={p} size={28} presence />
      <span className="flex-1 truncate text-sm">{p.name ?? p.username}</span>
      <RoleBadge role={p.role} />
    </button>
  );
}

export default function ChatPage() {
  return <Suspense><ChatInner /></Suspense>;
}

/**
 * Hearth realtime gateway — Socket.IO + (optional) Redis adapter.
 *
 * Namespaces
 *   /chat      room:join, room:leave, room:read, message:send  ->  message:new
 *   /typing    typing:join, typing                               ->  typing
 *   /presence  (auto on connect)                                 ->  presence:list, presence:update, notify
 *
 * Internal HTTP (called by the API, protected by x-internal-secret)
 *   POST /internal/emit   { type: 'notify' | 'broadcast' | 'kick', ... }
 *   GET  /health
 */
import { createServer, IncomingMessage, ServerResponse } from 'http';
import { createHmac } from 'crypto';
import { Server, Socket, Namespace } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import jwt from 'jsonwebtoken';
import { PrismaClient, Prisma } from '@prisma/client';
import { loadEnv } from './env';
import { PresenceStore, MemoryPresence, RedisPresence } from './presence';
import { TokenBucket } from './rate-limit';

loadEnv();

const PORT = Number(process.env.WS_PORT ?? 4001);
const JWT_SECRET = process.env.JWT_SECRET ?? 'change-me';
const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? 'change-me-internal';
const ORIGINS = (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim());
const MAX_MESSAGE = 4000;

const prisma = new PrismaClient();

interface SocketUser { id: string; username: string; name: string | null; avatarUrl: string | null; role: string }
type Ack = (res: { ok: boolean; error?: string; [k: string]: unknown }) => void;
const safeAck = (ack: unknown): Ack => (typeof ack === 'function' ? (ack as Ack) : () => undefined);

// ---------------------------------------------------------------- HTTP (internal) ---
const http = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.method === 'GET' && req.url === '/health') {
    return send(200, { status: 'ok', adapter: redisOn ? 'redis' : 'memory', online: (await presence.list()).length, uptimeSec: Math.round(process.uptime()) });
  }
  if (req.method === 'POST' && req.url === '/internal/emit') {
    if (req.headers['x-internal-secret'] !== INTERNAL_SECRET) return send(401, { error: 'unauthorized' });
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 256_000) return send(413, { error: 'too large' }); }
    try {
      const evt = JSON.parse(raw);
      if (evt.type === 'notify') presenceNs.to(`notify:${evt.userId}`).emit('notify', evt.notification);
      else if (evt.type === 'broadcast') presenceNs.emit(evt.event, evt.data);
      else if (evt.type === 'kick') {
        for (const ns of [chatNs, typingNs, presenceNs]) {
          ns.to(`user:${evt.userId}`).emit('session:revoked', { reason: evt.reason });
          ns.in(`user:${evt.userId}`).disconnectSockets(true);
        }
      } else return send(400, { error: 'unknown type' });
      return send(200, { ok: true });
    } catch { return send(400, { error: 'bad json' }); }
  }
  send(404, { error: 'not found' });
});

const io = new Server(http, { cors: { origin: ORIGINS, credentials: true }, maxHttpBufferSize: 1e6 });

// ---------------------------------------------------------------- Redis adapter ---
let redisOn = false;
let presence: PresenceStore = new MemoryPresence();

async function setupRedis() {
  const url = process.env.REDIS_URL;
  if (!url) { console.log('[ws] REDIS_URL not set — single-node mode (in-memory adapter & presence)'); return; }
  try {
    const pub = createClient({ url, socket: { connectTimeout: 2000, reconnectStrategy: false } });
    const sub = pub.duplicate();
    pub.on('error', (e) => console.warn('[ws] redis pub error', e.message));
    sub.on('error', (e) => console.warn('[ws] redis sub error', e.message));
    await Promise.all([pub.connect(), sub.connect()]);
    io.adapter(createAdapter(pub, sub));
    presence = new RedisPresence(pub);
    redisOn = true;
    console.log(`[ws] Redis adapter connected (${url}) — horizontal scale enabled`);
  } catch (e) {
    console.warn(`[ws] Redis unavailable (${(e as Error).message}) — falling back to in-memory adapter`);
  }
}

// ---------------------------------------------------------------- Auth middleware ---
async function authenticate(socket: Socket, next: (err?: Error) => void) {
  try {
    const token = (socket.handshake.auth?.token as string) || String(socket.handshake.headers.authorization ?? '').replace(/^Bearer /, '');
    if (!token) return next(new Error('unauthorized: missing token'));
    const payload = jwt.verify(token, JWT_SECRET) as { sub: string };
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, username: true, name: true, avatarUrl: true, role: true, bannedAt: true } });
    if (!user) return next(new Error('unauthorized: unknown user'));
    if (user.bannedAt) return next(new Error('forbidden: account suspended'));
    const { bannedAt: _b, ...pub } = user;
    socket.data.user = pub satisfies SocketUser;
    socket.join(`user:${user.id}`);
    next();
  } catch {
    next(new Error('unauthorized: invalid token'));
  }
}

const chatNs: Namespace = io.of('/chat');
const typingNs: Namespace = io.of('/typing');
const presenceNs: Namespace = io.of('/presence');
for (const ns of [chatNs, typingNs, presenceNs]) ns.use(authenticate);

/** Channels: anyone can join (membership auto-created). DMs: members only. */
async function canAccess(userId: string, roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, include: { members: { where: { userId } } } });
  if (!room) return null;
  if (room.kind === 'DM' && !room.members.length) return null;
  if (room.kind === 'CHANNEL' && !room.members.length) await prisma.roomMember.create({ data: { roomId, userId } }).catch(() => undefined);
  return room;
}

// ---------------------------------------------------------------- /chat ---
chatNs.on('connection', (socket) => {
  const user = socket.data.user as SocketUser;
  const bucket = new TokenBucket(8, 10_000); // 8 messages per 10s burst, refills continuously

  socket.on('room:join', async (roomId: string, ack?: unknown) => {
    const done = safeAck(ack);
    if (typeof roomId !== 'string') return done({ ok: false, error: 'bad room id' });
    const room = await canAccess(user.id, roomId);
    if (!room) return done({ ok: false, error: 'room not found or forbidden' });
    socket.join(roomId);
    done({ ok: true, roomId });
  });

  socket.on('room:leave', (roomId: string) => { if (typeof roomId === 'string') socket.leave(roomId); });

  socket.on('room:read', async (roomId: string) => {
    if (typeof roomId !== 'string') return;
    await prisma.roomMember.updateMany({ where: { roomId, userId: user.id }, data: { lastReadAt: new Date() } });
  });

  socket.on('message:send', async (payload: { roomId?: string; text?: string; type?: 'TEXT' | 'IMAGE' | 'FILE'; fileUrl?: string; clientId?: string }, ack?: unknown) => {
    const done = safeAck(ack);
    const roomId = payload?.roomId;
    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
    const type = payload?.type && ['TEXT', 'IMAGE', 'FILE'].includes(payload.type) ? payload.type : 'TEXT';
    const fileUrl = typeof payload?.fileUrl === 'string' && /^(\/uploads\/|\/api\/files\/|https:\/\/)/.test(payload.fileUrl) ? payload.fileUrl : undefined;

    if (!roomId || !socket.rooms.has(roomId)) return done({ ok: false, error: 'join the room first' });
    if (!text && !fileUrl) return done({ ok: false, error: 'empty message' });
    if (text.length > MAX_MESSAGE) return done({ ok: false, error: `messages are limited to ${MAX_MESSAGE} characters` });
    if (!bucket.take()) return done({ ok: false, error: 'slow down — you are sending messages too quickly' });

    const msg = await prisma.message.create({
      data: { roomId, authorId: user.id, text: text || null, type: fileUrl ? type : 'TEXT', fileUrl },
      include: { author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } } },
    });
    chatNs.to(roomId).emit('message:new', { ...msg, clientId: payload.clientId });
    done({ ok: true, id: msg.id });

    // Stop the typing indicator for this user in the room.
    typingNs.to(roomId).emit('typing', { roomId, user: { id: user.id, username: user.username }, isTyping: false });

    void afterMessage(roomId, user, msg).catch((e) => console.warn('[ws] afterMessage', e.message));
  });
});

/** Mentions + DM notifications + webhooks, off the hot path. */
async function afterMessage(roomId: string, user: SocketUser, msg: { id: string; text: string | null; createdAt: Date }) {
  const room = await prisma.room.findUnique({ where: { id: roomId }, include: { members: { select: { userId: true } } } });
  if (!room) return;
  const preview = (msg.text ?? '📎 attachment').slice(0, 120);
  const notified = new Set<string>();

  const notify = async (userId: string, kind: string, payload: Prisma.InputJsonObject) => {
    if (userId === user.id || notified.has(userId)) return;
    notified.add(userId);
    const n = await prisma.notification.create({ data: { userId, kind, payload } });
    presenceNs.to(`notify:${userId}`).emit('notify', n);
  };

  // DMs: notify the other member unless they're looking at this room right now.
  if (room.kind === 'DM') {
    const watching = new Set((await chatNs.in(roomId).fetchSockets()).map((s) => (s.data.user as SocketUser).id));
    for (const m of room.members) {
      if (!watching.has(m.userId)) await notify(m.userId, 'dm', { title: `New message from @${user.username}`, body: preview, roomId, actor: user.username });
    }
  }

  // @mentions in channels and DMs.
  const names = [...new Set([...(msg.text ?? '').matchAll(/(^|[^\w@.])@([a-zA-Z0-9_]{2,32})\b/g)].map((m) => m[2].toLowerCase()))];
  if (names.length) {
    const users = await prisma.user.findMany({ where: { username: { in: names, mode: 'insensitive' } }, select: { id: true } });
    for (const u of users) {
      await notify(u.id, 'mention', { title: `@${user.username} mentioned you in ${room.kind === 'DM' ? 'a DM' : '#' + room.slug}`, body: preview, roomId, actor: user.username });
    }
  }

  // Outgoing webhooks (same signature scheme as the API).
  const hooks = await prisma.webhook.findMany({ where: { active: true, events: { has: 'message.created' } } });
  if (hooks.length && room.kind === 'CHANNEL') {
    const body = JSON.stringify({ event: 'message.created', data: { id: msg.id, room: room.slug, author: user.username, text: msg.text }, deliveredAt: new Date().toISOString() });
    await Promise.allSettled(hooks.map((h) => fetch(h.url, {
      method: 'POST', body, signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json', 'x-hearth-event': 'message.created', 'x-hearth-signature': 'sha256=' + createHmac('sha256', h.secret).update(body).digest('hex') },
    })));
  }
}

// ---------------------------------------------------------------- /typing ---
typingNs.on('connection', (socket) => {
  const user = socket.data.user as SocketUser;
  socket.on('typing:join', async (roomId: string) => {
    if (typeof roomId === 'string' && (await canAccess(user.id, roomId))) socket.join(roomId);
  });
  socket.on('typing:leave', (roomId: string) => { if (typeof roomId === 'string') socket.leave(roomId); });
  socket.on('typing', ({ roomId, isTyping }: { roomId?: string; isTyping?: boolean } = {}) => {
    if (!roomId || !socket.rooms.has(roomId)) return;
    socket.to(roomId).emit('typing', { roomId, user: { id: user.id, username: user.username, name: user.name }, isTyping: !!isTyping });
  });
});

// ---------------------------------------------------------------- /presence ---
presenceNs.on('connection', async (socket) => {
  const user = socket.data.user as SocketUser;
  socket.join(`notify:${user.id}`);
  const first = await presence.add(user.id);
  if (first) socket.broadcast.emit('presence:update', { userId: user.id, online: true });
  socket.emit('presence:list', await presence.list());

  // Spec-compatible alias: per-room presence groups.
  socket.on('presence:join', (roomId: string) => { if (typeof roomId === 'string') socket.join(`presence:${roomId}`); });

  socket.on('disconnect', async () => {
    const last = await presence.remove(user.id);
    if (last) {
      const lastSeen = new Date().toISOString();
      presenceNs.emit('presence:update', { userId: user.id, online: false, lastSeen });
    }
  });
});

// ---------------------------------------------------------------- boot ---
(async () => {
  await setupRedis();
  await prisma.$connect();
  http.listen(PORT, () => console.log(`[ws] Socket.IO gateway on http://localhost:${PORT} (namespaces: /chat /typing /presence)`));
})();

const shutdown = async () => { io.close(); await prisma.$disconnect(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

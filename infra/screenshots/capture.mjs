#!/usr/bin/env node
/**
 * Captures marketing-quality screenshots of a running Hearth instance (with live presence + typing
 * simulated by bot sockets), then composes social-media cards.
 *
 *   WEB=http://localhost:3000 API=http://localhost:3001 WS=http://localhost:4001 node infra/screenshots/capture.mjs
 *
 * Output: docs/screenshots/*.png (2x desktop, 3x mobile) and docs/social/*.png (Instagram 1080x1350, LinkedIn 1200x627).
 */
import { chromium } from '@playwright/test';
import { io } from 'socket.io-client';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const WEB = process.env.WEB ?? 'http://localhost:3000';
const API = process.env.API ?? 'http://localhost:3001';
const WS = process.env.WS ?? 'http://localhost:4001';
const OUT = join(process.cwd(), 'docs', 'screenshots');
const SOCIAL = join(process.cwd(), 'docs', 'social');
await mkdir(OUT, { recursive: true });
await mkdir(SOCIAL, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async (email) => {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) });
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`);
  return r.json();
};

// ---- bots: make the community feel alive (presence dots + typing indicator) ----
const bots = {};
for (const name of ['priya', 'leo', 'kenji', 'noah', 'marcus', 'sofia']) {
  const { token, user } = await login(`${name}@hearth.dev`);
  const auth = { auth: { token }, transports: ['websocket'] };
  bots[name] = { token, user, presence: io(`${WS}/presence`, auth), chat: io(`${WS}/chat`, auth), typing: io(`${WS}/typing`, auth) };
}
const { token: avaToken } = await login('ava@hearth.dev');
const rooms = await (await fetch(`${API}/rooms`, { headers: { authorization: `Bearer ${avaToken}` } })).json();
const general = rooms.channels.find((c) => c.slug === 'general');
const dmPriya = rooms.dms.find((d) => d.other.username === 'priya');
await sleep(800);

const keepTyping = (bot, roomId) => {
  bot.typing.emit('typing:join', roomId);
  const t = setInterval(() => bot.typing.emit('typing', { roomId, isTyping: true }), 1200);
  bot.typing.emit('typing', { roomId, isTyping: true });
  return () => { clearInterval(t); bot.typing.emit('typing', { roomId, isTyping: false }); };
};
const say = (bot, roomId, text) => new Promise((res) => {
  bot.chat.emit('room:join', roomId, () => bot.chat.emit('message:send', { roomId, text }, res));
});

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });

async function session(viewport, scale) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme: 'dark' });
  await ctx.addInitScript((t) => localStorage.setItem('hearth.token', t), avaToken);
  const page = await ctx.newPage();
  return { ctx, page };
}
const settle = async (page, ms = 1200) => { await page.waitForLoadState('networkidle').catch(() => {}); await sleep(ms); };
const hideDevBadge = (page) => page.addStyleTag({ content: 'nextjs-portal, [data-nextjs-toast], #__next-build-watcher { display:none !important; }' }).catch(() => {});
const shot = async (page, name) => { await hideDevBadge(page); await page.screenshot({ path: join(OUT, `${name}.png`) }); console.log('📸', name); };

// ---- desktop ----
const D = await session({ width: 1440, height: 900 }, 2);
const p = D.page;

await p.goto(`${WEB}/`); await settle(p, 2000); await shot(p, 'feed');

const feed = await (await fetch(`${API}/posts?sort=hot`)).json();
const socketPost = feed.items.find((x) => x.title.startsWith('Scaling Socket.IO'));
await p.goto(`${WEB}/post/${socketPost.id}`); await settle(p); await shot(p, 'thread');

await p.goto(`${WEB}/chat?room=${general.id}`); await settle(p, 1500);
await say(bots.kenji, general.id, 'Just deployed the Redis adapter to all 3 pods — zero dropped messages 🚀');
await sleep(400);
const stopP = keepTyping(bots.priya, general.id); const stopL = keepTyping(bots.leo, general.id);
await sleep(1500); await shot(p, 'chat'); stopP(); stopL();

await p.goto(`${WEB}/chat?room=${dmPriya.id}`); await settle(p, 1200);
const stopDm = keepTyping(bots.priya, dmPriya.id); await sleep(1500); await shot(p, 'chat-dm'); stopDm();

await p.goto(`${WEB}/search?q=redis`); await settle(p); await shot(p, 'search');
await p.goto(`${WEB}/mod`); await settle(p); await shot(p, 'moderation');
await p.goto(`${WEB}/notifications`); await settle(p); await shot(p, 'notifications');
await p.goto(`${WEB}/u/priya`); await settle(p); await shot(p, 'profile');

await p.goto(`${WEB}/new`); await settle(p);
await p.getByPlaceholder("What's on your mind?").fill('How we scaled presence to 50k concurrent users');
await p.locator('textarea').fill('## TL;DR\n\nWe moved presence from an in-memory map to a **Redis hash** with heartbeats.\n\n```ts\nawait redis.hIncrBy("presence", userId, 1);\n```\n\n| Nodes | p99 latency |\n|---|---|\n| 1 | 38 ms |\n| 3 | 41 ms |\n\nThanks @kenji for the review!');
for (const t of ['redis', 'realtime', 'devops']) { await p.locator('input[placeholder*="nextjs"]').fill(t); await p.keyboard.press('Enter'); }
await p.getByRole('button', { name: 'preview' }).click(); await sleep(500); await shot(p, 'new-thread');

// live toast on the feed: a bot mentions ava
await p.goto(`${WEB}/`); await settle(p, 1500);
await say(bots.noah, general.id, 'Hey @ava the new feed ranking feels great!');
await sleep(1200); await shot(p, 'feed-live-toast');

// signed-out login page
const L = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' });
const lp = await L.newPage(); await lp.goto(`${WEB}/login`); await settle(lp); await shot(lp, 'login'); await L.close();

// ---- mobile ----
const M = await session({ width: 390, height: 844 }, 3);
await M.page.goto(`${WEB}/`); await settle(M.page, 1500); await shot(M.page, 'mobile-feed');
await M.page.goto(`${WEB}/chat?room=${general.id}`); await settle(M.page, 1500);
const stopM = keepTyping(bots.sofia, general.id); await sleep(1500); await shot(M.page, 'mobile-chat'); stopM();
await M.page.goto(`${WEB}/post/${socketPost.id}`); await settle(M.page); await shot(M.page, 'mobile-thread');
await M.ctx.close(); await D.ctx.close();

// ---- social cards: render an HTML template around the screenshots ----
const b64 = async (name) => `data:image/png;base64,${(await readFile(join(OUT, `${name}.png`))).toString('base64')}`;
const card = async ({ w, h, file, html }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.setContent(`<!doctype html><html><head>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=Geist:wght@400;500;600&display=swap" rel="stylesheet">
    <style>
      *{box-sizing:border-box;margin:0} body{width:${w}px;height:${h}px;overflow:hidden;background:#0e0c0b;color:#f6efe6;font-family:Geist,system-ui;position:relative}
      .glow{position:absolute;border-radius:50%;filter:blur(90px)} h1{font-family:'Bricolage Grotesque';letter-spacing:-.03em;line-height:1.02}
      .grad{background:linear-gradient(90deg,#ffb347,#ff7a3d);-webkit-background-clip:text;color:transparent}
      .shot{border-radius:22px;box-shadow:0 0 0 1px rgba(255,236,214,.12),0 40px 80px -20px rgba(0,0,0,.8),0 0 120px -30px rgba(255,122,61,.5);display:block}
      .pill{display:inline-flex;align-items:center;gap:8px;padding:8px 16px;border-radius:999px;border:1px solid rgba(255,236,214,.14);background:rgba(255,236,214,.04);font-size:15px;color:#d8cfc3}
      .logo{display:flex;align-items:center;gap:12px;font-family:'Bricolage Grotesque';font-weight:700;font-size:26px}
      .mark{width:44px;height:44px;border-radius:13px;background:linear-gradient(135deg,#ffb347,#ff7a3d);display:flex;align-items:center;justify-content:center}
    </style></head><body>${html}</body></html>`, { waitUntil: 'networkidle' });
  await sleep(500);
  await pg.screenshot({ path: join(SOCIAL, file) }); console.log('🖼 ', file);
  await ctx.close();
};
const logo = `<div class="logo"><span class="mark"><svg viewBox="0 0 24 24" width="24" height="24" fill="#1a0e05"><path d="M12.6 2.2c.4 2.6-.6 4.3-2 5.9-1.4 1.6-3.1 3.2-3.1 6a4.5 4.5 0 0 0 9 .3c0-1.4-.5-2.5-1.2-3.5.1 1.3-.4 2.4-1.5 2.9.4-2.6-.5-4.8-1.2-6.4 2.2 1.1 5.4 3.8 5.4 7.6A7 7 0 0 1 5 15c0-5 4.7-7.3 7.6-12.8Z"/></svg></span>Hearth</div>`;

const ig = async (file, kicker, title, sub, shotName, crop = 'top') => card({
  w: 1080, h: 1350, file, html: `
  <div class="glow" style="width:700px;height:700px;background:rgba(255,122,61,.28);left:-250px;top:-250px"></div>
  <div class="glow" style="width:500px;height:500px;background:rgba(255,179,71,.12);right:-200px;bottom:100px"></div>
  <div style="position:relative;padding:72px 72px 0">
    ${logo}
    <div class="pill" style="margin-top:44px">${kicker}</div>
    <h1 style="font-size:76px;margin-top:22px">${title}</h1>
    <p style="font-size:26px;color:#a4998c;margin-top:20px;line-height:1.4;max-width:860px">${sub}</p>
  </div>
  <div style="position:absolute;left:72px;right:-160px;top:${title.includes('<br>') ? 590 : 520}px;height:900px;overflow:hidden;border-radius:22px">
    <img class="shot" src="${await b64(shotName)}" style="width:1300px;object-fit:cover;object-position:${crop}">
  </div>` });

await ig('instagram-1-cover.png', '🔥 Open-source · Full-stack', 'Forum threads +<br><span class="grad">real-time chat.</span>', 'Next.js · NestJS · Prisma · Postgres · Socket.IO · Redis · Meilisearch · BullMQ', 'feed');
await ig('instagram-2-chat.png', '⚡ Socket.IO + Redis adapter', 'Live chat that<br><span class="grad">feels instant.</span>', 'Channels, DMs, presence dots, typing indicators and optimistic sends — scaled horizontally with Redis pub/sub.', 'chat');
await ig('instagram-3-threads.png', '💬 Markdown · nested replies · votes', 'Threads built for<br><span class="grad">deep answers.</span>', 'Threaded comments, hot/new/top ranking, tags, bookmarks and @mentions that notify in real time.', 'thread');
await ig('instagram-4-moderation.png', '🛡️ Moderation built-in', 'Keep it <span class="grad">healthy.</span>', 'Report queue, toxicity auto-flagging, one-click bans and a BullMQ triage job that escalates the worst content.', 'moderation');
await ig('instagram-5-search.png', '🔎 Meilisearch + Postgres fallback', 'Find anything,<br><span class="grad">instantly.</span>', 'Typo-tolerant search across threads and comments with safe highlighting.', 'search');

// Instagram mobile-first card
await card({ w: 1080, h: 1350, file: 'instagram-6-mobile.png', html: `
  <div class="glow" style="width:800px;height:800px;background:rgba(255,122,61,.25);left:140px;top:300px"></div>
  <div style="position:relative;padding:72px">${logo}
    <h1 style="font-size:70px;margin-top:40px">Installable <span class="grad">PWA.</span></h1>
    <p style="font-size:26px;color:#a4998c;margin-top:16px">Same app, in your pocket. Offline shell + cached feed.</p></div>
  <img class="shot" src="${await b64('mobile-feed')}" style="position:absolute;left:110px;top:440px;width:400px;border-radius:44px">
  <img class="shot" src="${await b64('mobile-chat')}" style="position:absolute;left:570px;top:520px;width:400px;border-radius:44px">` });

// LinkedIn 1200x627 (link/feed image) and 1080x1080 square post
await card({ w: 1200, h: 627, file: 'linkedin-banner.png', html: `
  <div class="glow" style="width:600px;height:600px;background:rgba(255,122,61,.3);left:-200px;top:-200px"></div>
  <div style="position:absolute;left:60px;top:60px;width:470px">${logo}
    <h1 style="font-size:54px;margin-top:34px">Community threads +<br><span class="grad">live chat</span></h1>
    <p style="font-size:19px;color:#a4998c;margin-top:18px;line-height:1.45">A Discourse × Discord-style platform: posts, votes, channels, DMs, presence, search, notifications & moderation.</p>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:26px">${['Next.js', 'NestJS', 'Prisma', 'Socket.IO', 'Redis', 'Meilisearch', 'BullMQ'].map((t) => `<span class="pill" style="font-size:13px;padding:6px 12px">${t}</span>`).join('')}</div>
  </div>
  <img class="shot" src="${await b64('chat')}" style="position:absolute;left:580px;top:70px;width:900px">` });

await card({ w: 1080, h: 1080, file: 'linkedin-square.png', html: `
  <div class="glow" style="width:700px;height:700px;background:rgba(255,122,61,.26);right:-250px;top:-250px"></div>
  <div style="position:relative;padding:64px">${logo}
    <h1 style="font-size:64px;margin-top:36px">I built a full-stack<br><span class="grad">community platform.</span></h1>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:34px;font-size:20px;color:#d8cfc3">
      ${['🧵 Threads, votes & tags', '⚡ Real-time chat & DMs', '🟢 Presence & typing', '🔎 Meilisearch search', '🔔 Live notifications', '🛡️ Auto-moderation'].map((t) => `<div class="pill" style="font-size:19px;padding:12px 18px;border-radius:16px">${t}</div>`).join('')}
    </div></div>
  <img class="shot" src="${await b64('feed')}" style="position:absolute;left:64px;top:600px;width:1200px">` });

await browser.close();
for (const b of Object.values(bots)) { b.presence.close(); b.chat.close(); b.typing.close(); }
console.log('Done.');
process.exit(0);

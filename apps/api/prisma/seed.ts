/**
 * Demo data: 9 users across all roles, 5 categories, 10 tags, 12 threads with nested comments and votes,
 * 5 chat channels with history, a DM, notifications and a moderation queue (manual + auto flags).
 *
 *   npm run db:seed          (idempotent: wipes and re-creates everything)
 *
 * Every demo account uses the password `password123`.
 */
import { PrismaClient, Role, VoteType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { loadEnv } from '../src/common/env';
import { scoreToxicity } from '../src/common/toxicity';

loadEnv();
const prisma = new PrismaClient();
const ago = (mins: number) => new Date(Date.now() - mins * 60_000);
const H = 60;
const D = 24 * H;

async function main() {
  console.log('Seeding Hearth…');
  await prisma.$transaction([
    prisma.notification.deleteMany(), prisma.flag.deleteMany(), prisma.vote.deleteMany(), prisma.bookmark.deleteMany(),
    prisma.comment.deleteMany(), prisma.post.deleteMany(), prisma.tag.deleteMany(), prisma.category.deleteMany(),
    prisma.message.deleteMany(), prisma.roomMember.deleteMany(), prisma.room.deleteMany(), prisma.upload.deleteMany(),
    prisma.webhook.deleteMany(), prisma.user.deleteMany(),
  ]);

  const password = await bcrypt.hash('password123', 10);
  const people: Array<{ username: string; name: string; role?: Role; bio: string }> = [
    { username: 'ava', name: 'Ava Chen', role: 'ADMIN', bio: 'Community lead. Building in public. ☕' },
    { username: 'marcus', name: 'Marcus Reid', role: 'MOD', bio: 'Keeping the lights on. Postgres enjoyer.' },
    { username: 'priya', name: 'Priya Natarajan', bio: 'Full-stack dev · Next.js · design systems' },
    { username: 'leo', name: 'Leo Martins', bio: 'Realtime systems & game servers.' },
    { username: 'sofia', name: 'Sofia Rossi', bio: 'CS student, hackathon addict.' },
    { username: 'kenji', name: 'Kenji Tanaka', bio: 'DevOps · Kubernetes · Redis' },
    { username: 'noah', name: 'Noah Williams', bio: 'Product designer who codes.' },
    { username: 'zara', name: 'Zara Okafor', bio: 'ML engineer exploring moderation models.' },
    { username: 'quickcash99', name: 'Quick Cash', bio: '' },
  ];
  const u: Record<string, { id: string }> = {};
  for (const [i, p] of people.entries()) {
    u[p.username] = await prisma.user.create({
      data: { email: `${p.username}@hearth.dev`, username: p.username, name: p.name, bio: p.bio, role: p.role ?? 'MEMBER', password, createdAt: ago((60 - i) * D) },
    });
  }

  const cats = await Promise.all([
    ['Announcements', 'Product news and community updates', '#f97316'],
    ['Help & Support', 'Stuck? Ask the community', '#22c55e'],
    ['Show & Tell', 'Share what you have built', '#a855f7'],
    ['Feature Requests', 'Ideas to make Hearth better', '#0ea5e9'],
    ['Off-topic', 'Everything else', '#eab308'],
  ].map(([name, desc, color], position) =>
    prisma.category.create({ data: { name, desc, color, position, slug: name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '') } })));
  const cat = Object.fromEntries(cats.map((c) => [c.slug, c.id]));

  const tagNames = ['nextjs', 'nestjs', 'prisma', 'socketio', 'redis', 'postgres', 'design', 'devops', 'beginner', 'realtime'];
  const tag = Object.fromEntries(await Promise.all(tagNames.map(async (n) => [n, (await prisma.tag.create({ data: { name: n, slug: n } })).id])));

  type Seed = { by: string; cat: string; title: string; md: string; tags: string[]; at: number; up: string[]; down?: string[] };
  const threads: Seed[] = [
    {
      by: 'ava', cat: 'announcements', at: 3 * H, tags: ['realtime'],
      title: 'Welcome to Hearth 🔥 — threads and live chat in one place',
      md: `Hey everyone! Hearth is now **open** for the whole community.\n\nWhat you get:\n\n- **Threads** with markdown, tags and nested replies\n- **Live chat** — public channels, DMs, typing indicators and presence\n- **Search** across every post and comment\n- **Notifications** for @mentions, replies and DMs\n\nSay hi in #general and tell us what you're building. Shout-out to @marcus for helping moderate!`,
      up: ['marcus', 'priya', 'leo', 'sofia', 'kenji', 'noah', 'zara'],
    },
    {
      by: 'leo', cat: 'help-support', at: 5 * H, tags: ['socketio', 'redis', 'realtime'],
      title: 'Scaling Socket.IO horizontally — is the Redis adapter enough?',
      md: `I'm running 3 gateway pods behind a load balancer. Messages sometimes arrive on one pod but not the others.\n\n\`\`\`ts\nio.adapter(createAdapter(pub, sub));\n\`\`\`\n\nDo I also need **sticky sessions**? Any gotchas with presence counts when a pod crashes?`,
      up: ['kenji', 'priya', 'ava', 'sofia'],
    },
    {
      by: 'priya', cat: 'show-tell', at: 9 * H, tags: ['nextjs', 'design'],
      title: 'I rebuilt our design system with Tailwind tokens — before/after',
      md: `Spent the weekend moving our component library to **CSS variables + Tailwind**. Dark mode is now one attribute flip.\n\n| Metric | Before | After |\n|---|---|---|\n| CSS bundle | 182 KB | 41 KB |\n| Components | 64 | 38 |\n| Theme switch | reload | instant |\n\nHappy to share the token naming scheme if people are interested.`,
      up: ['noah', 'ava', 'sofia', 'leo', 'zara', 'kenji'],
    },
    {
      by: 'sofia', cat: 'help-support', at: 14 * H, tags: ['prisma', 'postgres', 'beginner'],
      title: 'Prisma: how do I model threaded comments?',
      md: `First time using Prisma. I want Reddit-style replies. Is a self-relation the right call?\n\n\`\`\`prisma\nmodel Comment {\n  id       String    @id @default(cuid())\n  parentId String?\n  parent   Comment?  @relation("Thread", fields: [parentId], references: [id])\n  replies  Comment[] @relation("Thread")\n}\n\`\`\``,
      up: ['marcus', 'priya'],
    },
    {
      by: 'noah', cat: 'feature-requests', at: 20 * H, tags: ['design'],
      title: 'Feature request: emoji reactions on chat messages',
      md: `Reactions would cut down on "+1" noise in busy channels. Slack-style hover bar, max 6 emoji per message?`,
      up: ['priya', 'sofia', 'leo', 'zara', 'ava'], down: ['kenji'],
    },
    {
      by: 'kenji', cat: 'show-tell', at: 1 * D + 2 * H, tags: ['devops', 'redis', 'postgres'],
      title: 'Our docker-compose for local dev: Postgres + Redis + Meilisearch in 30s',
      md: `Sharing the compose file we use. Health checks make \`depends_on\` actually wait for Postgres.\n\n\`\`\`yaml\ndb:\n  image: postgres:16\n  healthcheck:\n    test: ["CMD-SHELL", "pg_isready -U postgres"]\n\`\`\``,
      up: ['leo', 'marcus', 'ava'],
    },
    {
      by: 'zara', cat: 'help-support', at: 1 * D + 8 * H, tags: ['nestjs'],
      title: 'Auto-moderation: threshold vs. human review queue?',
      md: `We score every post with a toxicity model. Should anything above **0.6** be hidden immediately, or always go to a human first? Curious how other communities balance false positives.`,
      up: ['marcus', 'ava', 'noah'],
    },
    {
      by: 'priya', cat: 'help-support', at: 2 * D, tags: ['nextjs', 'beginner'],
      title: 'Next.js App Router: where should auth state live?',
      md: `Context provider in \`layout.tsx\` + JWT in memory, or cookies + server components? Looking for the simplest thing that works with a separate NestJS API.`,
      up: ['sofia', 'leo'],
    },
    {
      by: 'leo', cat: 'show-tell', at: 3 * D, tags: ['realtime', 'socketio'],
      title: 'Built a multiplayer whiteboard in a weekend',
      md: `Canvas + Socket.IO rooms + a tiny CRDT for strokes. Latency is ~40 ms across regions. Demo in #showcase!`,
      up: ['ava', 'priya', 'kenji', 'sofia', 'noah', 'zara', 'marcus'],
    },
    {
      by: 'marcus', cat: 'announcements', at: 4 * D, tags: [],
      title: 'Community guidelines (please read)',
      md: `1. Be kind. Critique ideas, not people.\n2. No spam or self-promo outside #showcase.\n3. Use the **Report** button — moderators review every flag.\n\nRepeated violations lead to a suspension.`,
      up: ['ava', 'priya', 'zara'],
    },
    {
      by: 'sofia', cat: 'off-topic', at: 5 * D, tags: ['beginner'],
      title: 'Hackathon this weekend — who is in?',
      md: `48h, theme is *"tools for communities"*. Looking for a designer and someone who knows Redis. Join #hackathon!`,
      up: ['noah', 'leo'],
    },
    {
      by: 'quickcash99', cat: 'off-topic', at: 40, tags: [],
      title: 'FREE MONEY crypto giveaway click here',
      md: `Buy now!!! click here https://a.example https://b.example https://c.example https://d.example`,
      up: [],
      down: ['marcus', 'priya'],
    },
  ];

  const posts: Record<string, string> = {};
  for (const t of threads) {
    const p = await prisma.post.create({
      data: {
        authorId: u[t.by].id, categoryId: cat[t.cat], title: t.title, contentMd: t.md,
        createdAt: ago(t.at), score: t.up.length - (t.down?.length ?? 0),
        tags: { connect: t.tags.map((n) => ({ id: tag[n] })) },
      },
    });
    posts[t.title.slice(0, 12)] = p.id;
    const votes = [...t.up.map((n) => [n, 'UP'] as const), ...(t.down ?? []).map((n) => [n, 'DOWN'] as const)];
    if (votes.length) await prisma.vote.createMany({ data: votes.map(([n, type]) => ({ userId: u[n].id, postId: p.id, type: type as VoteType })) });

    const tox = scoreToxicity(`${t.title}\n${t.md}`);
    if (tox.score >= 0.6) {
      await prisma.flag.create({ data: { targetPostId: p.id, toxicity: tox.score, reason: `auto: toxicity ${tox.score.toFixed(2)} (${tox.reasons.join(', ')})` } });
    }
  }

  // ----- threaded comments -----
  const comment = async (postKey: string, by: string, md: string, at: number, parentId?: string, score = 0) => {
    const c = await prisma.comment.create({ data: { postId: posts[postKey], authorId: u[by].id, contentMd: md, parentId, createdAt: ago(at), score } });
    await prisma.post.update({ where: { id: posts[postKey] }, data: { commentCount: { increment: 1 } } });
    return c.id;
  };

  const w = 'Welcome to H';
  const c1 = await comment(w, 'priya', 'This is exactly what our cohort needed. Threads for async, chat for office hours 🙌', 2.8 * H, undefined, 9);
  await comment(w, 'ava', 'That was the whole idea! Let us know what is missing @priya.', 2.6 * H, c1, 4);
  await comment(w, 'sofia', 'Is there a mobile app planned?', 2.2 * H, c1, 2);
  await comment(w, 'ava', 'It is a PWA — "Add to home screen" works today. Native later.', 2 * H, undefined, 5);

  const s = 'Scaling Sock';
  const k1 = await comment(s, 'kenji', 'Yes — with the default transports you need **sticky sessions** so the long-polling handshake hits the same pod. Or force `transports: ["websocket"]`.', 4.6 * H, undefined, 12);
  const k2 = await comment(s, 'leo', 'Forcing websocket fixed it. Thank you!! What about presence after a crash?', 4.2 * H, k1, 3);
  await comment(s, 'kenji', 'Store presence with a TTL heartbeat instead of a plain counter, and rebuild on boot.', 4 * H, k2, 6);
  await comment(s, 'marcus', 'Marked as solved ✅', 3.5 * H, undefined, 1);

  const pr = 'I rebuilt ou';
  const n1 = await comment(pr, 'noah', 'The bundle drop is wild. Please share the token naming!', 8 * H, undefined, 7);
  await comment(pr, 'priya', '`--color-{role}-{emphasis}` e.g. `--color-accent-strong`. Writing a post about it.', 7.5 * H, n1, 5);

  const pm = 'Prisma: how ';
  const m1 = await comment(pm, 'marcus', 'Self-relation is right. Add `onDelete: Cascade` on `parent` so deleting a comment removes its subtree.', 13 * H, undefined, 6);
  await comment(pm, 'sofia', 'Perfect, that is what I was missing.', 12 * H, m1, 2);
  const troll = await comment(pm, 'quickcash99', 'this question is stupid, you idiot. pathetic loser.', 11 * H, undefined, -3);
  const tox = scoreToxicity('this question is stupid, you idiot. pathetic loser.');
  await prisma.flag.create({ data: { targetCommentId: troll, toxicity: tox.score, reason: `auto: toxicity ${tox.score.toFixed(2)} (${tox.reasons.join(', ')})` } });
  await prisma.flag.create({ data: { targetCommentId: troll, reporterId: u.sofia.id, reason: 'Personal attack' } });

  await comment('Feature requ', 'leo', 'Strong +1. Reactions also give mods a cheap signal of what resonates.', 19 * H, undefined, 4);
  await comment('Built a mult', 'ava', 'This is so cool. Pinning it in #showcase.', 2.5 * D, undefined, 3);
  await comment('Auto-moderat', 'marcus', 'Our rule: auto-hide only above 0.9, everything else goes to the queue. Humans stay in the loop.', 1 * D + 6 * H, undefined, 5);
  await prisma.flag.create({ data: { targetPostId: posts['FREE MONEY c'], reporterId: u.marcus.id, reason: 'Spam' } });

  // ----- chat -----
  const channels = [
    ['general', 'Say hi 👋 — anything goes'], ['help', 'Quick questions, quick answers'], ['showcase', 'Show what you shipped'],
    ['hackathon', 'Team up for this weekend'], ['random', 'Memes and off-topic'],
  ];
  const rooms: Record<string, string> = {};
  for (const [slug, topic] of channels) {
    const r = await prisma.room.create({ data: { kind: 'CHANNEL', name: slug, slug, topic, createdAt: ago(30 * D) } });
    rooms[slug] = r.id;
    await prisma.roomMember.createMany({ data: Object.values(u).map((x) => ({ roomId: r.id, userId: x.id, lastReadAt: ago(25) })) });
  }
  const chat: Array<[string, string, string, number]> = [
    ['general', 'ava', 'Good morning Hearth! ☀️ Big launch day today.', 95],
    ['general', 'marcus', 'Morning! Mod queue is clear, we are ready.', 92],
    ['general', 'priya', 'Just posted my design-system write-up in Show & Tell 🎨', 70],
    ['general', 'leo', '@priya that table is 🔥 — 182 KB → 41 KB?!', 66],
    ['general', 'priya', 'Yep! Mostly deleting dead variants 😅', 64],
    ['general', 'sofia', 'Anyone around to pair on a Prisma relation?', 40],
    ['general', 'kenji', 'Sure, hop in #help', 38],
    ['general', 'noah', 'Presence dots + typing indicator feel really smooth btw', 12],
    ['general', 'ava', 'Thanks @noah! Redis adapter under the hood so it scales across pods.', 9],
    ['general', 'zara', 'Toxicity filter just caught its first spammer 🛡️', 4],
    ['help', 'sofia', 'How do I cascade deletes on a self-relation?', 39],
    ['help', 'kenji', '`onDelete: Cascade` on the relation that has `fields`. That one side only.', 37],
    ['showcase', 'leo', 'Whiteboard demo: draw together in real time ✏️', 3 * D],
    ['hackathon', 'sofia', 'Team "Campfire" needs one more frontend dev!', 5 * H],
    ['hackathon', 'noah', 'I can do design + React, count me in', 4 * H],
  ];
  for (const [room, by, text, at] of chat) {
    await prisma.message.create({ data: { roomId: rooms[room], authorId: u[by].id, text, createdAt: ago(at) } });
  }

  const key = [u.ava.id, u.priya.id].sort().join(':');
  const dm = await prisma.room.create({ data: { kind: 'DM', dmKey: key, members: { create: [{ userId: u.ava.id, lastReadAt: ago(30) }, { userId: u.priya.id }] } } });
  for (const [by, text, at] of [['priya', 'Hey Ava! Could the design post be featured on the homepage?', 50], ['ava', 'Absolutely — pinning it now 📌', 45], ['priya', 'Amazing, thank you!', 20]] as const) {
    await prisma.message.create({ data: { roomId: dm.id, authorId: u[by].id, text, createdAt: ago(at) } });
  }
  const key2 = [u.ava.id, u.leo.id].sort().join(':');
  const dm2 = await prisma.room.create({ data: { kind: 'DM', dmKey: key2, members: { create: [{ userId: u.ava.id, lastReadAt: ago(300) }, { userId: u.leo.id }] } } });
  await prisma.message.create({ data: { roomId: dm2.id, authorId: u.leo.id, text: 'Got a minute to review my Redis adapter PR?', createdAt: ago(200) } });

  // ----- notifications for the admin demo account -----
  const welcome = posts['Welcome to H'];
  await prisma.notification.createMany({
    data: [
      { userId: u.ava.id, kind: 'reply', payload: { title: '@priya commented on “Welcome to Hearth 🔥”', body: 'This is exactly what our cohort needed…', postId: welcome, actor: 'priya' }, createdAt: ago(2.8 * H) },
      { userId: u.ava.id, kind: 'mention', payload: { title: '@noah mentioned you in #general', body: 'Presence dots + typing indicator feel really smooth', roomId: rooms.general, actor: 'noah' }, createdAt: ago(12) },
      { userId: u.ava.id, kind: 'dm', payload: { title: 'New message from @priya', body: 'Amazing, thank you!', roomId: dm.id, actor: 'priya' }, createdAt: ago(20) },
      { userId: u.ava.id, kind: 'system', payload: { title: 'Triage: 2 item(s) need review', body: 'Open the moderation queue.', href: '/mod' }, createdAt: ago(35), seen: false },
      { userId: u.ava.id, kind: 'digest', payload: { title: 'Your daily digest — 3 top threads', posts: [] }, createdAt: ago(20 * H), seen: true },
      { userId: u.marcus.id, kind: 'mention', payload: { title: '@ava mentioned you in “Welcome to Hearth 🔥”', body: 'Shout-out to @marcus…', postId: welcome, actor: 'ava' }, createdAt: ago(3 * H) },
    ],
  });
  await prisma.bookmark.createMany({ data: [{ userId: u.ava.id, postId: posts['Scaling Sock'] }, { userId: u.ava.id, postId: posts['I rebuilt ou'] }] });

  console.log(`Seeded: ${people.length} users, ${threads.length} threads, ${chat.length + 4} messages.`);
  console.log('Log in as ava@hearth.dev / password123 (ADMIN), marcus@hearth.dev (MOD) or priya@hearth.dev (MEMBER).');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());

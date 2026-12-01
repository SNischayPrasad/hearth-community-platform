/**
 * API e2e: register -> create post -> comment (threaded) -> vote -> flag -> mod resolve -> DM room.
 * Runs against the database in DATABASE_URL (use a throwaway DB). Requires the seed's categories:
 *   npm run db:seed && npm run test:e2e -w apps/api
 */
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { loadEnv } from '../src/common/env';

process.env.NODE_ENV = 'test';
loadEnv();

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';

describe('Hearth API (e2e)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const id = Date.now().toString(36);
  let token = '';
  let userId = '';
  let postId = '';
  let commentId = '';
  let modToken = '';

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication<NestExpressApplication>({ bodyParser: false });
    await configureApp(app);
    await app.init();
    http = request(app.getHttpServer());
  });
  afterAll(async () => { await app.close(); });

  it('rejects invalid registration', async () => {
    const r = await http.post('/auth/register').send({ email: 'nope', username: 'x', password: '1' });
    expect(r.status).toBe(400);
    expect(Array.isArray(r.body.message)).toBe(true);
  });

  it('registers and logs in', async () => {
    const r = await http.post('/auth/register').send({ email: `e2e_${id}@test.dev`, username: `e2e_${id}`, password: 'password123' });
    expect(r.status).toBe(201);
    expect(r.body.user.role).toBe('MEMBER');
    expect(r.body.user.password).toBeUndefined();
    const l = await http.post('/auth/login').send({ email: `e2e_${id}@test.dev`, password: 'password123' });
    expect(l.status).toBe(200);
    token = l.body.token; userId = l.body.user.id;
  });

  it('rejects bad passwords', async () => {
    expect((await http.post('/auth/login').send({ email: `e2e_${id}@test.dev`, password: 'wrong' })).status).toBe(401);
  });

  it('requires auth to post', async () => {
    expect((await http.post('/posts').send({ title: 'Hello', contentMd: 'x', categoryId: 'help-support' })).status).toBe(401);
  });

  it('creates a post with tags', async () => {
    const r = await http.post('/posts').set('authorization', `Bearer ${token}`)
      .send({ title: `E2E thread ${id}`, contentMd: 'Hello **world** @ava', categoryId: 'help-support', tags: ['E2E', 'testing'] });
    expect(r.status).toBe(201);
    expect(r.body.tags.map((t: { slug: string }) => t.slug).sort()).toEqual(['e2e', 'testing']);
    postId = r.body.id;
  });

  it('lists posts filtered by tag', async () => {
    const r = await http.get('/posts?tag=e2e&sort=new');
    expect(r.status).toBe(200);
    expect(r.body.items.some((p: { id: string }) => p.id === postId)).toBe(true);
  });

  it('adds threaded comments', async () => {
    const c = await http.post('/comments').set('authorization', `Bearer ${token}`).send({ postId, contentMd: 'top level' });
    expect(c.status).toBe(201);
    commentId = c.body.id;
    const reply = await http.post('/comments').set('authorization', `Bearer ${token}`).send({ postId, contentMd: 'reply', parentId: commentId });
    expect(reply.body.parentId).toBe(commentId);
    const post = await http.get(`/posts/${postId}`);
    expect(post.body.commentCount).toBe(2);
    expect(post.body.comments).toHaveLength(2);
  });

  it('toggles and switches votes', async () => {
    const auth = { authorization: `Bearer ${token}` };
    expect((await http.post(`/posts/${postId}/vote`).set(auth).send({ type: 'UP' })).body).toEqual({ score: 1, myVote: 'UP' });
    expect((await http.post(`/posts/${postId}/vote`).set(auth).send({ type: 'DOWN' })).body).toEqual({ score: -1, myVote: 'DOWN' });
    expect((await http.post(`/posts/${postId}/vote`).set(auth).send({ type: 'DOWN' })).body).toEqual({ score: 0, myVote: null });
  });

  it('auto-flags toxic comments', async () => {
    await http.post('/comments').set('authorization', `Bearer ${token}`).send({ postId, contentMd: 'you stupid idiot, pathetic loser' });
    const mod = await http.post('/auth/login').send({ email: 'marcus@hearth.dev', password: 'password123' });
    modToken = mod.body.token;
    const q = await http.get('/moderation/queue').set('authorization', `Bearer ${modToken}`);
    expect(q.status).toBe(200);
    expect(q.body.some((f: { reporter: unknown; targetComment: { contentMd: string } | null }) => !f.reporter && f.targetComment?.contentMd.includes('stupid idiot'))).toBe(true);
  });

  it('blocks members from the mod queue', async () => {
    expect((await http.get('/moderation/queue').set('authorization', `Bearer ${token}`)).status).toBe(403);
  });

  it('flag -> approve hides the content', async () => {
    const f = await http.post('/moderation/flag').set('authorization', `Bearer ${token}`).send({ commentId, reason: 'test report' });
    expect(f.status).toBe(201);
    const r = await http.post(`/moderation/resolve/${f.body.id}`).set('authorization', `Bearer ${modToken}`).send({ status: 'APPROVED' });
    expect(r.body.status).toBe('APPROVED');
    const post = await http.get(`/posts/${postId}`);
    expect(post.body.comments.find((c: { id: string }) => c.id === commentId).hidden).toBe(true);
  });

  it('finds the post via search', async () => {
    const r = await http.get(`/search/posts?q=${encodeURIComponent(`E2E thread ${id}`)}`);
    expect(r.body.hits.some((h: { id: string }) => h.id === postId)).toBe(true);
  });

  it('creates a DM room idempotently', async () => {
    const users = await http.get('/users?q=priya');
    const priya = users.body[0];
    const a = await http.post('/rooms/dm').set('authorization', `Bearer ${token}`).send({ userId: priya.id });
    const b = await http.post('/rooms/dm').set('authorization', `Bearer ${token}`).send({ userId: priya.id });
    expect(a.body.id).toBe(b.body.id);
    const rooms = await http.get('/rooms').set('authorization', `Bearer ${token}`);
    expect(rooms.body.dms.some((d: { id: string }) => d.id === a.body.id)).toBe(true);
  });

  it('marks notifications seen', async () => {
    const r = await http.post('/notify/seen').set('authorization', `Bearer ${token}`).send({});
    expect(r.status).toBe(201);
    const c = await http.get('/notify/unread-count').set('authorization', `Bearer ${token}`);
    expect(c.body.count).toBe(0);
  });

  it('bans take effect immediately', async () => {
    const r = await http.post(`/moderation/ban/${userId}`).set('authorization', `Bearer ${modToken}`).send({ reason: 'e2e ban' });
    expect(r.status).toBe(201);
    expect((await http.get('/auth/me').set('authorization', `Bearer ${token}`)).status).toBe(403);
  });
});

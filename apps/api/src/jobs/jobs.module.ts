import { Controller, Get, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit, Post, UseGuards } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { NotifyService } from '../notify/notify.service';
import { RoleGuard } from '../common/auth.guard';

const DIGEST_CRON = process.env.DIGEST_CRON ?? '0 9 * * *'; // 09:00 daily
const TRIAGE_EVERY_MS = 10 * 60_000;

/**
 * Background jobs.
 *   digest  — daily: top posts from the last 24h -> a "digest" notification per opted-in user (email/push stubs).
 *   triage  — every 10 min: auto-hide content with >= 3 pending reports or toxicity >= 0.9, and ping moderators.
 *
 * With REDIS_URL set, both run on BullMQ (repeatable jobs, retries, one execution across many API replicas).
 * Without Redis they fall back to in-process timers so local development needs no extra services.
 */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Jobs');
  private connection?: IORedis;
  private queue?: Queue;
  private worker?: Worker;
  private timers: NodeJS.Timeout[] = [];
  mode: 'bullmq' | 'in-process' | 'disabled' = 'disabled';
  lastRuns: Record<string, { at: string; result: unknown }> = {};

  constructor(private prisma: PrismaService, private notify: NotifyService) {}

  async onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const url = process.env.REDIS_URL;
    if (url) {
      try {
        this.connection = new IORedis(url, { maxRetriesPerRequest: null, lazyConnect: true, connectTimeout: 2000 });
        await this.connection.connect();
        this.queue = new Queue('hearth', { connection: this.connection });
        this.worker = new Worker('hearth', async (job) => this.run(job.name as 'digest' | 'triage'), { connection: this.connection });
        await this.queue.add('digest', {}, { repeat: { pattern: DIGEST_CRON }, jobId: 'digest-daily', removeOnComplete: 50 });
        await this.queue.add('triage', {}, { repeat: { every: TRIAGE_EVERY_MS }, jobId: 'triage', removeOnComplete: 50 });
        this.mode = 'bullmq';
        this.log.log(`BullMQ scheduled: digest "${DIGEST_CRON}", triage every ${TRIAGE_EVERY_MS / 60000}m`);
        return;
      } catch (e) {
        this.log.warn(`Redis unavailable (${(e as Error).message}) — falling back to in-process scheduler`);
        this.connection?.disconnect();
        this.connection = undefined;
      }
    }
    this.mode = 'in-process';
    this.timers.push(setInterval(() => this.run('triage').catch(() => undefined), TRIAGE_EVERY_MS));
    this.scheduleNextDigest();
    this.log.log('In-process scheduler active (set REDIS_URL to use BullMQ)');
  }

  private scheduleNextDigest() {
    const next = new Date(); next.setHours(9, 0, 0, 0);
    if (next <= new Date()) next.setDate(next.getDate() + 1);
    this.timers.push(setTimeout(async () => { await this.run('digest').catch(() => undefined); this.scheduleNextDigest(); }, +next - Date.now()));
  }

  async onModuleDestroy() {
    this.timers.forEach(clearTimeout);
    await this.worker?.close();
    await this.queue?.close();
    this.connection?.disconnect();
  }

  /** Enqueue (BullMQ) or run inline, used by the admin "run now" button. */
  async trigger(name: 'digest' | 'triage') {
    if (this.queue) { const job = await this.queue.add(name, { manual: true }); return { queued: true, jobId: job.id }; }
    return { queued: false, result: await this.run(name) };
  }

  async run(name: 'digest' | 'triage') {
    const result = name === 'digest' ? await this.digest() : await this.triage();
    this.lastRuns[name] = { at: new Date().toISOString(), result };
    this.log.log(`${name} done: ${JSON.stringify(result)}`);
    return result;
  }

  async digest() {
    const since = new Date(Date.now() - 24 * 3600_000);
    const top = await this.prisma.post.findMany({
      where: { hidden: false, createdAt: { gte: since } },
      orderBy: [{ score: 'desc' }, { commentCount: 'desc' }], take: 5,
      select: { id: true, title: true, score: true, commentCount: true },
    });
    if (!top.length) return { users: 0, posts: 0 };
    const users = await this.prisma.user.findMany({ where: { digestOptIn: true, bannedAt: null }, select: { id: true, email: true } });
    for (const u of users) {
      await this.notify.create(u.id, 'digest', { title: `Your daily digest — ${top.length} top threads`, posts: top });
      // Email stub: plug in SES / Resend / SMTP here.
      this.log.debug(`[email-stub] digest -> ${u.email}`);
    }
    return { users: users.length, posts: top.length };
  }

  async triage() {
    const pending = await this.prisma.flag.groupBy({
      by: ['targetPostId', 'targetCommentId'], where: { status: 'PENDING' },
      _count: { _all: true }, _max: { toxicity: true },
    });
    const severe = pending.filter((g) => g._count._all >= 3 || (g._max.toxicity ?? 0) >= 0.9);
    for (const g of severe) {
      if (g.targetPostId) await this.prisma.post.update({ where: { id: g.targetPostId }, data: { hidden: true } }).catch(() => undefined);
      if (g.targetCommentId) await this.prisma.comment.update({ where: { id: g.targetCommentId }, data: { hidden: true } }).catch(() => undefined);
    }
    if (severe.length) {
      const mods = await this.prisma.user.findMany({ where: { role: { in: ['MOD', 'ADMIN'] } }, select: { id: true } });
      await Promise.all(mods.map((m) => this.notify.create(m.id, 'system', {
        title: `Triage: ${severe.length} item(s) auto-hidden pending review`, body: 'Open the moderation queue to approve or restore them.', href: '/mod',
      })));
    }
    return { pendingTargets: pending.length, autoHidden: severe.length };
  }
}

@Controller('jobs')
@UseGuards(RoleGuard('ADMIN'))
export class JobsController {
  constructor(private jobs: JobsService) {}
  @Get() status() { return { mode: this.jobs.mode, digestCron: DIGEST_CRON, lastRuns: this.jobs.lastRuns }; }
  @Post('digest/run') digest() { return this.jobs.trigger('digest'); }
  @Post('triage/run') triage() { return this.jobs.trigger('triage'); }
}

@Module({ providers: [JobsService], controllers: [JobsController], exports: [JobsService] })
export class JobsModule {}

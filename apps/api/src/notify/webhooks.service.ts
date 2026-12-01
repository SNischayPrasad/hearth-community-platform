import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHmac, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export const WEBHOOK_EVENTS = ['post.created', 'comment.created', 'message.created', 'flag.created'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/**
 * Outgoing webhooks. Each delivery is a JSON POST signed with HMAC-SHA256:
 *   X-Hearth-Event: post.created
 *   X-Hearth-Signature: sha256=<hex(hmac(secret, rawBody))>
 */
@Injectable()
export class WebhooksService {
  private readonly log = new Logger('Webhooks');
  constructor(private prisma: PrismaService) {}

  async register(url: string, events: string[]) {
    const bad = events.filter((e) => !(WEBHOOK_EVENTS as readonly string[]).includes(e));
    if (bad.length) throw new BadRequestException(`Unknown events: ${bad.join(', ')}`);
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new BadRequestException('Webhook URL must be http(s)');
    return this.prisma.webhook.create({ data: { url, events, secret: randomBytes(24).toString('hex') } });
  }

  list() { return this.prisma.webhook.findMany({ orderBy: { createdAt: 'desc' } }); }
  remove(id: string) { return this.prisma.webhook.delete({ where: { id } }); }
  toggle(id: string, active: boolean) { return this.prisma.webhook.update({ where: { id }, data: { active } }); }

  static sign(secret: string, body: string) {
    return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
  }

  /** Fire-and-forget fan-out; never blocks or fails the originating request. */
  dispatch(event: WebhookEvent, data: unknown) {
    if (process.env.NODE_ENV === 'test') return;
    void (async () => {
      const hooks = await this.prisma.webhook.findMany({ where: { active: true, events: { has: event } } });
      const body = JSON.stringify({ event, data, deliveredAt: new Date().toISOString() });
      await Promise.allSettled(hooks.map(async (h) => {
        try {
          const res = await fetch(h.url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-hearth-event': event, 'x-hearth-signature': WebhooksService.sign(h.secret, body) },
            body,
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) this.log.warn(`${event} -> ${h.url} responded ${res.status}`);
        } catch (e) {
          this.log.warn(`${event} -> ${h.url} failed: ${(e as Error).message}`);
        }
      }));
    })();
  }
}

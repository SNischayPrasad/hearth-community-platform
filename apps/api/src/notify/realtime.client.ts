import { Injectable, Logger } from '@nestjs/common';

export type RealtimeEvent =
  | { type: 'notify'; userId: string; notification: unknown }
  | { type: 'broadcast'; event: string; data: unknown }
  | { type: 'kick'; userId: string; reason: string };

/**
 * Pushes events from the REST API to the Socket.IO gateway over its internal HTTP endpoint.
 * The gateway fans them out (through the Redis adapter when it runs on several nodes).
 * Failures are logged, never thrown: a missed live push is recovered on the next notifications fetch.
 */
@Injectable()
export class RealtimeClient {
  private readonly log = new Logger('Realtime');
  private readonly url = process.env.WS_INTERNAL_URL ?? 'http://localhost:4001';
  private readonly secret = process.env.INTERNAL_SECRET ?? 'change-me-internal';

  async emit(evt: RealtimeEvent): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const res = await fetch(`${this.url}/internal/emit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-internal-secret': this.secret },
        body: JSON.stringify(evt),
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) this.log.warn(`gateway responded ${res.status}`);
    } catch (e) {
      this.log.debug(`gateway unreachable: ${(e as Error).message}`);
    }
  }
}

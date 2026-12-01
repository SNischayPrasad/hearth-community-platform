import type { RedisClientType } from 'redis';

/**
 * Presence = number of live sockets per user. A user is "online" while count > 0.
 * add() returns true on the 0 -> 1 transition, remove() on 1 -> 0, so we only broadcast real changes.
 */
export interface PresenceStore {
  add(userId: string): Promise<boolean>;
  remove(userId: string): Promise<boolean>;
  list(): Promise<string[]>;
}

export class MemoryPresence implements PresenceStore {
  private counts = new Map<string, number>();
  async add(id: string) { const n = (this.counts.get(id) ?? 0) + 1; this.counts.set(id, n); return n === 1; }
  async remove(id: string) {
    const n = (this.counts.get(id) ?? 1) - 1;
    if (n <= 0) { this.counts.delete(id); return true; }
    this.counts.set(id, n); return false;
  }
  async list() { return [...this.counts.keys()]; }
}

/** Shared across gateway replicas via a Redis hash: HINCRBY presence <userId> ±1. */
export class RedisPresence implements PresenceStore {
  private key = 'hearth:presence';
  constructor(private redis: RedisClientType<any, any, any> | any) {}
  async add(id: string) { return (await this.redis.hIncrBy(this.key, id, 1)) === 1; }
  async remove(id: string) {
    const n = await this.redis.hIncrBy(this.key, id, -1);
    if (n <= 0) { await this.redis.hDel(this.key, id); return true; }
    return false;
  }
  async list() {
    const all: Record<string, string> = await this.redis.hGetAll(this.key);
    return Object.entries(all).filter(([, v]) => Number(v) > 0).map(([k]) => k);
  }
}

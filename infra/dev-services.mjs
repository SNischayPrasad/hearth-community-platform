#!/usr/bin/env node
/**
 * Zero-Docker local backend: boots a real PostgreSQL 17 server from the `embedded-postgres`
 * npm package (binaries ship as an npm dependency, no system install needed).
 *
 *   npm run infra:dev        # starts Postgres on :55432, data kept in ./.data/pg
 *
 * Redis and Meilisearch are optional — the API and gateway fall back to in-memory
 * adapters / Postgres search when they are not configured. Use infra/docker-compose.yml
 * for the full production-like stack.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), '.data', 'pg');
const port = Number(process.env.PGPORT ?? 55432);

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
  onError: (e) => console.error('[postgres]', String(e).trim()),
});

const fresh = !existsSync(join(dir, 'PG_VERSION'));
if (fresh) {
  console.log('[infra] initialising new Postgres cluster in .data/pg …');
  await pg.initialise();
}
await pg.start();
try { await pg.createDatabase('forum'); console.log('[infra] created database "forum"'); }
catch { /* already exists */ }

console.log(`[infra] Postgres ready → postgresql://postgres:postgres@localhost:${port}/forum`);
console.log('[infra] Ctrl+C to stop');

const stop = async () => { console.log('\n[infra] stopping Postgres …'); await pg.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);

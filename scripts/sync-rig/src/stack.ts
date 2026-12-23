// scripts/sync-rig/src/stack.ts
// The local stack a run talks to: Postgres, the PowerSync service container and the web app,
// started by scripts/openemr-test/powersync/up.sh (run.sh sets its ports and names). This
// file only finds it, reads its database, and cuts the sync service off the network.
import { SQL } from 'bun';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface Stack {
  n: number;
  stateDir: string;
  pgPort: number;
  db: string;
  syncPort: number;
  webPort: number;
  container: string;
  apiBase: string;
  syncBase: string;
  databaseUrl: string;
}

export const RIG_DIR = resolve(import.meta.dir, '..');
export const REPO_ROOT = resolve(RIG_DIR, '../..');
export const MOBILE_SRC = join(REPO_ROOT, 'apps/mobile/src');
export const WEB_DIR = join(REPO_ROOT, 'apps/web');

/** Stack number n (1..9) → its ports and names; the same scheme run.sh uses. */
export function stackFor(n: number, stateRoot: string): Stack {
  if (!Number.isInteger(n) || n < 1 || n > 9) throw new Error('stack number must be 1..9');
  const pgPort = Number(process.env.RIG_PG_PORT_BASE ?? 5610) + n;
  const syncPort = Number(process.env.RIG_SYNC_PORT_BASE ?? 6610) + n;
  const webPort = Number(process.env.RIG_WEB_PORT_BASE ?? 3610) + n;
  const db = `syncrig_${n}`;
  return {
    n,
    stateDir: join(stateRoot, `stack${n}`),
    pgPort,
    db,
    syncPort,
    webPort,
    container: `${process.env.RIG_CONTAINER_PREFIX ?? 'fl-syncrig-'}${n}`,
    apiBase: `http://localhost:${webPort}`,
    syncBase: `http://localhost:${syncPort}`,
    databaseUrl: `postgres://postgres@127.0.0.1:${pgPort}/${db}`,
  };
}

let pool: { url: string; sql: SQL } | null = null;

/** Rows from the stack's database (the truth the invariants compare against). */
export async function pg<T = Record<string, any>>(stack: Stack, text: string, params: unknown[] = []): Promise<T[]> {
  if (!pool || pool.url !== stack.databaseUrl) {
    pool = { url: stack.databaseUrl, sql: new SQL(stack.databaseUrl, { max: 4 }) };
  }
  return (await pool.sql.unsafe(text, params as any[])) as T[];
}

export async function closePg(): Promise<void> {
  if (pool) await pool.sql.close().catch(() => undefined);
  pool = null;
}

async function docker(args: string[]): Promise<{ code: number; out: string }> {
  const proc = Bun.spawn(['docker', ...args], { stdout: 'pipe', stderr: 'pipe' });
  const out = (await new Response(proc.stdout).text()) + (await new Response(proc.stderr).text());
  return { code: await proc.exited, out: out.trim() };
}

/** Cut the sync service off the network (every phone loses its stream), or let it back. */
export async function syncServiceNetwork(stack: Stack, state: 'cut' | 'back'): Promise<void> {
  const res = await docker(['network', state === 'cut' ? 'disconnect' : 'connect', 'bridge', stack.container]);
  // "is not connected" / "already exists": the state asked for is the state it is in.
  if (res.code !== 0 && !/is not connected|already exists/i.test(res.out)) {
    throw new Error(`docker network ${state} failed: ${res.out}`);
  }
}

export async function waitForStack(stack: Stack, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const web = await fetch(`${stack.apiBase}/api/health`);
      const sync = await fetch(`${stack.syncBase}/probes/liveness`);
      if (web.ok && sync.ok) return;
      last = `web ${web.status}, sync ${sync.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`The stack on ${stack.apiBase} / ${stack.syncBase} did not answer: ${last}`);
}

export function stackExists(stack: Stack): boolean {
  return existsSync(join(stack.stateDir, 'web.env'));
}

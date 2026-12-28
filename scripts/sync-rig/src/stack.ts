// scripts/sync-rig/src/stack.ts
// The local stack a run talks to: Postgres, the PowerSync service container and the web app,
// started by scripts/openemr-test/powersync/up.sh (run.sh sets its ports and names). This
// file only finds it, reads its database, and cuts the sync service off the network.
import { SQL } from 'bun';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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

/**
 * Cut the sync service off the network (every phone loses its stream), or let it back.
 *
 * The cut also takes the service's own replication link to Postgres. Mostly it comes back by
 * itself; on a busy machine it sometimes does not (the replication slot stays inactive and
 * the service waits on its own stale lock), and every later scenario on the stack then fails
 * as if phones had lost data. So after "back" the rig waits for the slot to be active again;
 * if it is not within 20 s it restarts the container and says so (the returned note goes into
 * run.log). The phones' side of the cut is what the rig tests; the service's link is not.
 */
export async function syncServiceNetwork(stack: Stack, state: 'cut' | 'back'): Promise<string | null> {
  const res = await docker(['network', state === 'cut' ? 'disconnect' : 'connect', 'bridge', stack.container]);
  // "is not connected" / "already exists": the state asked for is the state it is in.
  if (res.code !== 0 && !/is not connected|already exists/i.test(res.out)) {
    throw new Error(`docker network ${state} failed: ${res.out}`);
  }
  if (state === 'cut' || /already exists/i.test(res.out)) return null;
  return ensureReplication(stack, 20_000);
}

/**
 * Make sure the stack's sync service streams from Postgres; restart it if not. "back" calls it
 * right away; each scenario calls it before its first step, because a dead link is often seen
 * only later (Postgres drops the old stream after wal_sender_timeout, a minute). Returns a note
 * for run.log when it restarted the service.
 */
export async function ensureReplication(stack: Stack, waitMs = 5_000): Promise<string | null> {
  if (await replicating(stack, waitMs)) return null;
  const restart = await docker(['restart', stack.container]);
  if (restart.code !== 0) throw new Error(`docker restart failed: ${restart.out}`);
  if (await replicating(stack, 120_000)) return 'replication was not running: the rig restarted the sync service';
  throw new Error('replication did not resume, not even after a restart of the sync service');
}

/** Is the stack's replication slot active (the service streams from Postgres)? Waits up to `ms`. */
async function replicating(stack: Stack, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  for (;;) {
    const rows = await pg<{ n: number }>(stack, 'select count(*)::int as n from pg_replication_slots where active').catch(() => [{ n: 0 }]);
    if ((rows[0]?.n ?? 0) > 0) return true;
    if (Date.now() > until) return false;
    await Bun.sleep(500);
  }
}

const WIDE_BUCKET = `
  # RIG BREAK (widen-bucket): every note to every phone. Never in the repo's sync rules.
  rig_break_wide:
    data:
      - SELECT * FROM notes
`;

/**
 * The widen-bucket break: add a bucket that sends every note to every phone to the stack's
 * own copy of the sync rules (up.sh copies them into the state folder), or put the
 * checkout's rules back; then restart the stack's sync container and wait for the new rules.
 */
export async function setSyncRules(stack: Stack, mode: 'widened' | 'checkout'): Promise<void> {
  const source = readFileSync(join(REPO_ROOT, 'apps/powersync-server/config/sync-rules.yaml'), 'utf8');
  const target = join(stack.stateDir, 'psconf', 'sync-rules.yaml');
  if (!existsSync(target)) throw new Error(`no sync rules copy at ${target}: is this a stack made by run.sh?`);
  writeFileSync(target, mode === 'widened' ? `${source.trimEnd()}\n${WIDE_BUCKET}` : source);
  const since = new Date().toISOString();
  const res = await docker(['restart', stack.container]);
  if (res.code !== 0) throw new Error(`docker restart failed: ${res.out}`);
  await waitForStack(stack);
  // The service copies every table again for new rules; phones get them when that is done.
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const logs = await docker(['logs', '--since', since, stack.container]);
    if (/sync rules? .*(error|invalid)/i.test(logs.out)) throw new Error(`the sync service refused the rules: ${logs.out.slice(-400)}`);
    if (/Activated new replication stream/i.test(logs.out)) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  await new Promise((r) => setTimeout(r, 5000));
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

// Every route a scenario can reach. A `next dev` server compiles a route on its first request
// and drops it again after a minute without one; on a busy machine each compile takes many
// seconds and a scenario then waits on compiles instead of on sync. A request without a
// session (answered 401 or 405) is enough to keep a route compiled.
const ZERO = [8, 4, 4, 4, 12].map((n) => '0'.repeat(n)).join('-'); // a well-formed id nobody has
const ROUTES = [
  '/health', '/auth/mobile-login', '/auth/signup', '/auth/refresh-powersync', `/user/${ZERO}`, '/user/check-authorization',
  '/patient', `/patient/${ZERO}`, `/patient/${ZERO}/notes/doctor-notes`, `/patient/${ZERO}/list-items`,
  `/patient/${ZERO}/list-items/${ZERO}`, `/patient/${ZERO}/encounters`, `/patient/${ZERO}/encounters/${ZERO}`,
  `/patient/${ZERO}/observations`, `/patient/${ZERO}/observations/${ZERO}`, '/patient/care-team',
  `/patient/${ZERO}/chart-look`, `/patient/${ZERO}/medications/med-order`, `/patient/${ZERO}/medications/rx-order`,
  `/patient/${ZERO}/generate-telegram-link-code`, '/internal-messages/direct', `/internal-messages/${ZERO}`,
  `/user-settings/${ZERO}`, '/admin/POST/approve-users', '/admin/POST/deny-existing-users', '/admin/POST/re-approve-users',
  '/admin/POST/sign-out-phones', '/admin/POST/admin-mgmt-add', '/admin/patients/delete',
  // The anesthesia record (only scenarios with it reach these; a request without a session is cheap).
  '/admin/POST/beta-features', '/anesthesia/cases', `/anesthesia/cases/${ZERO}`, '/anesthesia/assessments',
  ...['staff', 'events', 'doses', 'fluids', 'readings', 'checklist', 'controlled-drugs'].flatMap((s) => [`/anesthesia/${s}`, `/anesthesia/${s}/${ZERO}`]),
];

/** One request per route, a few at a time. Answers are not looked at. */
export async function warmRoutes(stack: Stack): Promise<void> {
  for (let i = 0; i < ROUTES.length; i += 6) {
    await Promise.all(
      ROUTES.slice(i, i + 6).map((path) =>
        fetch(`${stack.apiBase}/api${path}`, { signal: AbortSignal.timeout(120_000) })
          .then((res) => res.arrayBuffer())
          .catch(() => undefined),
      ),
    );
  }
}

/** Keep the routes compiled until the returned function is called. */
export function keepRoutesWarm(stack: Stack, everyMs = 20_000): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void warmRoutes(stack).finally(() => (busy = false));
  }, everyMs);
  return () => clearInterval(timer);
}

export function stackExists(stack: Stack): boolean {
  return existsSync(join(stack.stateDir, 'web.env'));
}

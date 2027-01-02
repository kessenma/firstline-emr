// scripts/sync-rig/src/phone/net.ts
// The headless phone's network: every request the phone's code makes goes through here, so a
// scenario can take the phone offline, lose an answer, or answer with a status of its own, and
// so the rig has a log of what the phone sent and what came back.
//
// The log holds the method, the path, the status and the uuids named in the body. Never values.

export type NetState = 'up' | 'down';

export interface Fault {
  /** loseAnswer: the server gets the request and answers, the phone never sees the answer.
   *  status: the phone gets this status and the server never sees the request. */
  kind: 'loseAnswer' | 'status';
  status?: number;
  method?: string;
  /** Substring of the path; absent = any upload. */
  path?: string;
  /** How many requests it applies to. */
  left: number;
  /** loseAnswer only: the web API is unreachable from that answer on (until `setNet` says up). */
  thenOffline?: boolean;
}

export interface HttpLog {
  n: number;
  at: number;
  method: string;
  path: string;
  /** 0 = no answer reached the phone. */
  status: number;
  /** The status the server really gave, when the answer was lost on purpose. */
  realStatus?: number;
  injected?: boolean;
  lost?: boolean;
  offline?: boolean;
  ids: string[];
  ms: number;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Requests the phone tried to send somewhere other than the rig's own stack (refused). */
export interface StrayRequest {
  at: number;
  url: string;
}

export const net = {
  api: 'up' as NetState,
  sync: 'up' as NetState,
  apiBase: '',
  syncBase: '',
  faults: [] as Fault[],
  log: [] as HttpLog[],
  strays: [] as StrayRequest[],
  sockets: new Set<{ close?: () => void; terminate?: () => void }>(),
  seq: 0,
};

/** host:port of an http(s)/ws(s) address, or null. */
function hostPort(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/**
 * The phone may talk to the rig's own stack only. Anything else (another program's PowerSync
 * on this machine, a built-in production address) is refused and remembered, so a wrong
 * address is a loud error instead of a quiet fallback.
 */
export function refuseStray(url: string): Error {
  net.strays.push({ at: Date.now(), url: url.replace(/[?#].*$/, '') });
  return new Error(`sync rig: this phone tried to reach ${url.replace(/[?#].*$/, '')}, which is not the rig's own stack (${net.apiBase} / ${net.syncBase})`);
}

/** True when a sync stream address points at the rig's own sync service. */
export function isRigSyncAddress(url: string): boolean {
  const h = hostPort(url);
  return !!h && !!net.syncBase && h === hostPort(net.syncBase);
}

function networkError(): TypeError {
  // What React Native's fetch throws without a connection.
  return new TypeError('Network request failed');
}

function target(url: string): 'api' | 'sync' | 'other' {
  if (net.syncBase && url.startsWith(net.syncBase)) return 'sync';
  if (net.apiBase && url.startsWith(net.apiBase)) return 'api';
  return 'other';
}

function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + (u.search ? u.search.replace(/=[^&]*/g, '=…') : '');
  } catch {
    return url;
  }
}

function takeFault(method: string, path: string): Fault | null {
  // Reads are never faulted: a fault is about an upload.
  if (method === 'GET') return null;
  const i = net.faults.findIndex(
    (f) => f.left > 0 && (!f.method || f.method === method) && (!f.path || path.includes(f.path)),
  );
  if (i < 0) return null;
  const f = net.faults[i];
  f.left -= 1;
  if (f.left <= 0) net.faults.splice(i, 1);
  return f;
}

const realFetch = globalThis.fetch.bind(globalThis);

async function riggedFetch(input: any, init?: any): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url ?? input);
  const kind = target(url);
  if (kind === 'other') throw refuseStray(url);
  if (kind === 'sync') {
    if (net.sync === 'down') throw networkError();
    return realFetch(input, init);
  }

  const method = String(init?.method ?? (typeof input === 'object' && input?.method) ?? 'GET').toUpperCase();
  const path = pathOf(url);
  const body = typeof init?.body === 'string' ? init.body : '';
  const ids = [...new Set(`${path} ${body}`.match(UUID) ?? [])].slice(0, 30);
  const entry: HttpLog = { n: ++net.seq, at: Date.now(), method, path, status: 0, ids, ms: 0 };
  net.log.push(entry);
  const t0 = Date.now();

  if (net.api === 'down') {
    entry.offline = true;
    throw networkError();
  }
  // The sign-in and token routes are not uploads; faults leave them alone.
  const fault = path.includes('/api/auth/') ? null : takeFault(method, path);
  if (fault?.kind === 'status') {
    entry.injected = true;
    entry.status = fault.status ?? 503;
    entry.ms = Date.now() - t0;
    return new Response(JSON.stringify({ error: 'Answer made by the sync rig' }), {
      status: entry.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  try {
    const res = await realFetch(input, init);
    entry.ms = Date.now() - t0;
    if (fault?.kind === 'loseAnswer') {
      // Let the server finish, then drop its answer.
      await res.arrayBuffer().catch(() => undefined);
      entry.lost = true;
      entry.realStatus = res.status;
      if (fault.thenOffline) net.api = 'down';
      throw networkError();
    }
    entry.status = res.status;
    return res;
  } catch (error) {
    entry.ms = Date.now() - t0;
    throw error;
  }
}

export function installNet(): void {
  (globalThis as any).fetch = riggedFetch;
}

/** Take the sync stream down (or let it back): open sockets are cut, new ones are refused. */
export function setNet(next: { api?: NetState; sync?: NetState }): void {
  if (next.api) net.api = next.api;
  if (next.sync) {
    net.sync = next.sync;
    if (next.sync === 'down') {
      for (const s of net.sockets) {
        try {
          if (s.terminate) s.terminate();
          else s.close?.();
        } catch {
          // already closed
        }
      }
      net.sockets.clear();
    }
  }
}

export function drainLog(): HttpLog[] {
  const out = net.log;
  net.log = [];
  return out;
}

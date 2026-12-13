// Shared helpers for the local test OpenEMR scripts (test stack only, made-up data only).
// Run the scripts with bun from the repo root, e.g. `bun scripts/openemr-test/seed.ts`.
import { createPrivateKey, createSign, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const DIR = import.meta.dir;
// OPENEMR_TEST_STATE keeps a second stack's state apart (.state/<name>/), used by v8-old-image.sh.
export const STATE_DIR = join(DIR, '.state', process.env.OPENEMR_TEST_STATE ?? '');
export const HTTPS_PORT = process.env.OPENEMR_TEST_HTTPS_PORT ?? '9380';
export const BASE = `https://localhost:${HTTPS_PORT}`;
export const FHIR = `${BASE}/apis/default/fhir`;
export const API = `${BASE}/apis/default/api`;
export const OAUTH = `${BASE}/oauth2/default`;
export const TOKEN_URL = `${OAUTH}/token`;
// Nothing listens here: the authorization code is read from the redirect's Location header.
export const REDIRECT_URI = 'http://localhost:9381/callback';
export const IMAGE_VERSION = '8.6.0';

/** The test container's admin login, read from docker-compose.yml (test-only value). */
export function adminLogin(): { username: string; password: string } {
  const compose = readFileSync(join(DIR, 'docker-compose.yml'), 'utf8');
  const user = compose.match(/^\s*OE_USER:\s*(\S+)/m)?.[1];
  const pass = compose.match(/^\s*OE_PASS:\s*(\S+)/m)?.[1];
  if (!user || !pass) throw new Error('OE_USER / OE_PASS not found in docker-compose.yml');
  return { username: user, password: pass };
}

// ---------- state ----------

export function readState<T>(name: string): T | null {
  const p = join(STATE_DIR, `${name}.json`);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, 'utf8')) as T;
}

export function writeState(name: string, value: unknown): void {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(join(STATE_DIR, `${name}.json`), JSON.stringify(value, null, 2), { mode: 0o600 });
}

// ---------- database (test container only) ----------

/** Runs SQL in the test MariaDB through db.sh and returns tab-separated rows. */
export function db(sql: string): string[][] {
  const r = spawnSync(join(DIR, 'db.sh'), [sql], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`db.sh failed: ${r.stderr.split('\n').filter((l) => !l.includes('Warning')).join(' ')}`);
  return r.stdout
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => l.split('\t'));
}

export function sqlString(v: string): string {
  return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

// ---------- HTTP ----------

export type Res = { status: number; headers: Headers; text: string; json: any };

export async function http(
  method: string,
  url: string,
  opts: { token?: string; body?: unknown; form?: Record<string, string>; multipart?: FormData; headers?: Record<string, string>; cookies?: CookieJar; redirect?: 'manual' | 'follow' } = {},
): Promise<Res> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: BodyInit | undefined;
  if (opts.form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(opts.form).toString();
  } else if (opts.multipart) {
    body = opts.multipart;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] ??= 'application/json';
    body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  }
  if (opts.cookies) {
    const c = opts.cookies.header();
    if (c) headers.Cookie = c;
  }
  const res = await fetch(url, {
    method,
    headers,
    body,
    redirect: opts.redirect ?? 'manual',
    // The test container uses a self-signed certificate.
    tls: { rejectUnauthorized: false },
  } as RequestInit);
  opts.cookies?.store(res.headers);
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

export class CookieJar {
  private jar = new Map<string, string>();
  store(h: Headers) {
    for (const c of h.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) this.jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  header(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

// ---------- tokens ----------

type BackendClient = { client_id: string; kid: string; private_jwk: JsonWebKey; scope: string };
type UserClient = { client_id: string; client_secret: string; scope: string };
export type Clients = { backend: BackendClient; user: UserClient };
export type UserToken = { refresh_token: string; obtained_at: string; scope: string };

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signAssertion(client: BackendClient): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS384', kid: client.kid, typ: 'JWT' };
  const claims = { iss: client.client_id, sub: client.client_id, aud: TOKEN_URL, iat: now, exp: now + 240, jti: randomUUID() };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const key = createPrivateKey({ key: client.private_jwk as any, format: 'jwk' });
  const sig = createSign('RSA-SHA384').update(input).sign(key);
  return `${input}.${b64url(sig)}`;
}

/** client_credentials token for the backend-services client (system/ scopes). */
export async function backendToken(scope?: string): Promise<Res & { token?: string }> {
  const clients = readState<Clients>('clients');
  if (!clients) throw new Error('No .state/clients.json: run register-clients.ts first');
  const res = await http('POST', TOKEN_URL, {
    form: {
      grant_type: 'client_credentials',
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: signAssertion(clients.backend),
      scope: scope ?? clients.backend.scope,
    },
  });
  return { ...res, token: res.json?.access_token };
}

let cachedUserToken: string | null = null;

/** Access token from the stored refresh token (authorization-code client). Rotates the refresh token. */
export async function userToken(): Promise<string> {
  if (cachedUserToken) return cachedUserToken;
  const clients = readState<Clients>('clients');
  const stored = readState<UserToken>('user-token');
  if (!clients || !stored) throw new Error('No stored user token: run register-clients.ts first');
  const res = await refreshUserToken(clients.user, stored.refresh_token);
  if (res.status !== 200 || !res.json?.access_token) {
    throw new Error(`Refresh failed (${res.status} ${res.json?.error ?? ''}): run register-clients.ts again`);
  }
  writeState('user-token', { ...stored, refresh_token: res.json.refresh_token ?? stored.refresh_token, last_refreshed_at: new Date().toISOString() });
  cachedUserToken = res.json.access_token as string;
  return cachedUserToken;
}

export async function refreshUserToken(client: UserClient, refreshToken: string): Promise<Res> {
  return http('POST', TOKEN_URL, {
    form: {
      grant_type: 'refresh_token',
      client_id: client.client_id,
      client_secret: client.client_secret,
      refresh_token: refreshToken,
    },
  });
}

// ---------- small helpers ----------

/** OpenEMR's own API answers lists as a bare array or as { data: [...] }; 404 means empty. */
export function rows(r: Res): any[] {
  if (r.status === 404) return [];
  if (Array.isArray(r.json)) return r.json;
  return Array.isArray(r.json?.data) ? r.json.data : [];
}

/** Short description of an error body without patient text (status + error codes / issue codes). */
export function errorShape(r: Res): string {
  const j = r.json;
  if (j?.resourceType === 'OperationOutcome') {
    return `OperationOutcome[${(j.issue ?? []).map((i: any) => `${i.severity}/${i.code}`).join(',')}]`;
  }
  if (j && typeof j === 'object') return `json{${Object.keys(j).join(',')}}`;
  return r.text ? `text(${r.text.length} chars)` : 'empty';
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// ---------- bulk export ----------

export type ExportInfo = { ok: boolean; status: string; files: Record<string, any[]>; raw: Record<string, string>; types: string[] };

/** System-level $export with the backend client; returns parsed NDJSON per resource type. */
export async function bulkExport(path = '$export'): Promise<ExportInfo> {
  let t = await backendToken();
  const kick = await http('GET', `${FHIR}/${path}`, { token: t.token, headers: { Accept: 'application/fhir+json', Prefer: 'respond-async' } });
  const statusUrl = kick.headers.get('content-location');
  if (kick.status !== 202 || !statusUrl) return { ok: false, status: `kick-off ${kick.status}`, files: {}, raw: {}, types: [] };
  const started = Date.now();
  let manifest: any = null;
  while (Date.now() - started < 180_000) {
    t = await backendToken();
    const st = await http('GET', statusUrl, { token: t.token });
    if (st.status === 200) { manifest = st.json; break; }
    if (st.status !== 202) return { ok: false, status: `status ${st.status}`, files: {}, raw: {}, types: [] };
    await Bun.sleep(Number(st.headers.get('retry-after') ?? 2) * 1000);
  }
  if (!manifest) return { ok: false, status: 'timed out', files: {}, raw: {}, types: [] };
  const files: Record<string, any[]> = {};
  const raw: Record<string, string> = {};
  for (const o of manifest.output ?? []) {
    t = await backendToken();
    const f = await http('GET', o.url, { token: t.token, headers: { Accept: 'application/fhir+ndjson' } });
    raw[o.type] = (raw[o.type] ?? '') + f.text;
    files[o.type] = [...(files[o.type] ?? []), ...f.text.split('\n').filter(Boolean).map((l) => JSON.parse(l))];
  }
  return { ok: true, status: `202→200, ${Object.keys(files).length} types`, files, raw, types: Object.keys(files).sort() };
}

/** Writes the export as a fixture, keeping only the seeded patients (FLT-*) and shared resources. */
export function writeFixture(info: ExportInfo, folder: string, image: string) {
  const FIXTURE_DIR = join(DIR, '../../apps/web/lib/fhir/__fixtures__', folder);
  const seeded = new Set((info.files.Patient ?? [])
    .filter((p: any) => (p.identifier ?? []).some((i: any) => String(i.value ?? '').startsWith('FLT-')))
    .map((p: any) => p.id));
  const refOf = (r: any) => r.subject?.reference ?? r.patient?.reference ?? r.beneficiary?.reference ?? null;
  mkdirSync(FIXTURE_DIR, { recursive: true });
  // Replace the data files; keep anything else in the folder (README.md).
  for (const f of readdirSync(FIXTURE_DIR)) if (f.endsWith('.ndjson') || f === 'manifest.json') rmSync(join(FIXTURE_DIR, f));
  const counts: Record<string, number> = {};
  for (const [type, list] of Object.entries(info.files)) {
    const kept = list.filter((r: any) => {
      if (type === 'Patient') return seeded.has(r.id);
      const ref = refOf(r);
      if (!ref) return true; // not patient-bound (Organization, Practitioner, Location, ...)
      return seeded.has(String(ref).replace(/^Patient\//, ''));
    });
    if (!kept.length) continue;
    counts[type] = kept.length;
    writeFileSync(join(FIXTURE_DIR, `${type}.ndjson`), kept.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  writeFileSync(join(FIXTURE_DIR, 'manifest.json'), JSON.stringify({
    source: `${image} (local test server, made-up data from scripts/openemr-test/seed.ts)`,
    exported: today(),
    request: 'GET /fhir/$export (system level, backend-services client)',
    exportedTypes: info.types,
    counts,
  }, null, 2) + '\n');
  console.log(`Fixture: ${readdirSync(FIXTURE_DIR).filter((f) => f !== 'README.md').length} files in apps/web/lib/fhir/__fixtures__/${folder}/ (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')})`);
}


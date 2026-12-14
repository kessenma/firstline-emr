// Phase 6 end-to-end check: automatic sending to OpenEMR with the real notifications server (Go)
// knocking on the web app's tick route, against a scratch stack and the test OpenEMR. Made-up
// data only.
//
//   BASE_URL=http://localhost:3466 DATABASE_URL=postgres://… FHIR_CONNECTION_KEY=… \
//     FIRSTLINE_SERVICE_KEY=… E2E_TICKER_BIN=<built apps/notifications-server> \
//     bun scripts/openemr-test/e2e/phase-6.ts
//
// What it does, in order: turns automatic sending on through the admin routes for one new
// mission and answers the question about existing patients both ways (send them now → the
// never-sent ready patients reach OpenEMR through a run the notifications server steps; only
// changes → nothing old is sent), changes patients and waits for the notifications server to send
// them after the quiet time (and at the cap when the changes don't stop), a record changed in
// OpenEMR and then here (Needs attention, nothing overwritten; Send by hand clears it), a manual
// send racing automatic sending on one patient (sent once), an expired access token (refreshed),
// OpenEMR unreachable (backoff, then recovery by itself), a backup restore (paused; resume asks
// the question again), the notifications server stopped (the admin page's tick takes over), and
// turning it off (waiting rows dropped, nothing sent after).
//
// THE QUIET TIME AND CAP ARE SHORTENED FOR THE RUN: the settings row gets quiet_seconds = 5 and
// max_wait_seconds = 20 (the app's defaults are 900 and 3600, Q113; the admin screen can't edit
// them). The last steps put 900 / 3600 back and leave automatic sending off.
//
// Settings (environment):
//   BASE_URL              the Firstline server.
//   DATABASE_URL          that server's database (required: the settings row, queue rows and links
//                         are checked there).
//   E2E_EMAIL / E2E_PASSWORD   the admin sign-in (mobile login), as phase-4.ts.
//   E2E_OTHER_EMAIL       a non-admin for the 403 check (default huda@demo.firstline.local).
//   E2E_TICKER_BIN        a built notifications server (`go build` in apps/notifications-server).
//                         The script starts it with API_BASE_URL = BASE_URL, the server's
//                         FIRSTLINE_SERVICE_KEY and no bot tokens, stops it with SIGTERM for the
//                         "stopped" step and starts it again. Unset: a notifications server that
//                         already ticks this web app is used (a test install), and the steps that
//                         stop it or read its /health are skipped (said in the output).
//   E2E_TICKER_PORT       its health port (default 3467); E2E_TICKER_LOG its log file.
//   FIRSTLINE_SERVICE_KEY the web app's service key, handed to the started notifications server.
//   E2E_DOWN_FLAG         a file that makes OpenEMR unreachable for the web server only while it
//                         exists (a NODE_OPTIONS preload in that server, test harness only; the
//                         shared OpenEMR keeps running). Unset: the unreachable step is skipped.
//   E2E_SERVER_LOG        the web server's log, checked for made-up patient names.
//
// The script never resets OpenEMR: its patients' names carry the run id (last names starting
// "Zzp6d"), it counts only those in OpenEMR, and it puts them in two new missions it makes, so
// nothing else on the server is sent. Prints one PASS/FAIL line per step and a total; exits 1 on
// failure.

import { SQL } from "bun";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";

const { BASE, db: oeDb, sqlString } = await import("../lib");
const { completeOpenEmrSignIn } = await import("../p3-sign-in");
const { TLS_CERT } = await import("../p3-reset");

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3466").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL ?? "";
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const OTHER = process.env.E2E_OTHER_EMAIL ?? "huda@demo.firstline.local";
const TICKER_BIN = process.env.E2E_TICKER_BIN ?? "";
const TICKER_PORT = process.env.E2E_TICKER_PORT ?? "3467";
const TICKER_LOG = process.env.E2E_TICKER_LOG ?? "";
const SERVICE_KEY = process.env.FIRSTLINE_SERVICE_KEY ?? "";
const DOWN_FLAG = process.env.E2E_DOWN_FLAG ?? "";
const SERVER_LOG = process.env.E2E_SERVER_LOG ?? "";
const LOCAL_OPENEMR = /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE);
const CONN = "/api/admin/data-exchange/connection";
const JOBS = "/api/admin/data-exchange/jobs";
const AUTO = "/api/admin/data-exchange/auto-send";
const TICK = "/api/data-exchange/internal/auto-send/tick";
const QUIET_S = 5;
const CAP_S = 20;

if (!DATABASE_URL) {
  console.log("FAIL  phase-6 needs DATABASE_URL (the settings row and queue are checked there)");
  process.exit(1);
}
const sql = new SQL(DATABASE_URL);
const run = Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
let passed = 0;
let failed = 0;
const skipped: string[] = [];
const timings: Array<[string, number]> = [];
const serverLogStart = SERVER_LOG && existsSync(SERVER_LOG) ? statSync(SERVER_LOG).size : 0;
const tickerLogStart = TICKER_LOG && existsSync(TICKER_LOG) ? statSync(TICKER_LOG).size : 0;

// ---------- helpers ----------

class Check extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Check(msg);
}
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
}
function eq<T>(actual: T, expected: T, what: string) {
  const a = canon(actual);
  const e = canon(expected);
  if (a !== e) throw new Check(`${what}: expected ${e}, got ${a}`);
}
function need<T>(value: T | null | undefined | "", what: string): T {
  if (value === null || value === undefined || value === "") throw new Check(`needs ${what} (an earlier step failed)`);
  return value as T;
}
async function step(name: string, fn: () => Promise<void>) {
  const t0 = performance.now();
  try {
    await fn();
    passed++;
    const ms = Math.round(performance.now() - t0);
    timings.push([name, ms]);
    console.log(`PASS  ${name} (${(ms / 1000).toFixed(1)} s)`);
  } catch (err) {
    failed++;
    const ms = Math.round(performance.now() - t0);
    timings.push([name, ms]);
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`FAIL  ${name} (${(ms / 1000).toFixed(1)} s): ${msg}`);
  }
}
function skip(name: string, why: string) {
  skipped.push(`${name} (${why})`);
  console.log(`SKIP  ${name}: ${why}`);
}
const sleep = (ms: number) => Bun.sleep(ms);
/**
 * The database server's clock (measured once at the start): times compared with timestamps the
 * server wrote (queue rows, ticks) use it, so a test install whose clock differs from this
 * machine's doesn't shift the checks.
 */
let skewMs = 0;
const nowMs = () => Date.now() + skewMs;
const serverNow = () => new Date(nowMs());
{
  const a = Date.now();
  const [r] = await sql`SELECT (extract(epoch from clock_timestamp()) * 1000)::float8 AS ms`;
  const b = Date.now();
  skewMs = Math.round(Number(r.ms) - (a + b) / 2);
}
/** Polls until `fn` gives a value (not null/undefined/false); fails after `timeoutMs`. */
async function waitFor<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs: number, everyMs = 500): Promise<T> {
  const end = Date.now() + timeoutMs;
  let last: unknown = null;
  for (;;) {
    const v = await fn();
    if (v !== null && v !== undefined && v !== false) return v as T;
    last = v;
    if (Date.now() > end) throw new Check(`${what}: still not there after ${Math.round(timeoutMs / 1000)} s${last === false ? "" : ` (${canon(last)})`}`);
    await sleep(everyMs);
  }
}

interface ApiRes {
  status: number;
  json: any;
  text: string;
  headers: Headers;
}
let adminToken = process.env.E2E_TOKEN ?? "";
async function call(
  method: string,
  path: string,
  opts: { body?: unknown; auth?: string | null; cookie?: string; redirect?: RequestRedirect; headers?: Record<string, string> } = {},
): Promise<ApiRes> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  const auth = opts.auth === undefined ? adminToken : opts.auth;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(path.startsWith("http") ? path : `${BASE_URL}${path}`, { method, headers, body, redirect: opts.redirect ?? "follow" });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}
async function login(email: string): Promise<{ token: string; userId: string }> {
  const res = await call("POST", "/api/auth/mobile-login", { body: { email, password: PASSWORD }, auth: null });
  expect(res.status === 200 && res.json?.authToken, `mobile login for ${email} answered ${res.status}`);
  return { token: res.json.authToken, userId: res.json.user?.id ?? "" };
}

interface JobView {
  id: string;
  kind: string;
  status: string;
  counts: Record<string, number>;
  report: any;
  error: string | null;
}
async function stepUntil(id: string, until: string[], max = 600): Promise<JobView> {
  let job: JobView | null = null;
  for (let i = 0; i < max; i++) {
    const res = await call("POST", `${JOBS}/${id}/step`);
    expect(res.status === 200, `step answered ${res.status} ${res.json?.error ?? ""}`);
    job = res.json.job as JobView;
    if (until.includes(job.status)) return job;
    if (["failed", "cancelled", "undone", "done"].includes(job.status)) throw new Check(`job ended as ${job.status}${job.error ? ` (${job.error})` : ""}`);
    const retry = Number(res.headers.get("Retry-After") ?? 0);
    if (retry > 0) await sleep(Math.min(retry, 5) * 1000);
  }
  throw new Check(`job still ${job?.status} after ${max} steps`);
}
type Item = { kind: string; localId: string; outcome: string; reason?: string };
const itemsOf = (job: JobView): Item[] => (job.report?.send ?? []).flatMap((p: any) => p.items as Item[]);

// ---------- automatic sending: status, settings row, queue rows ----------

interface Status {
  state: string;
  mode: string;
  pausedReason: string | null;
  retryAt: string | null;
  stuckSince?: string | null;
  counts: Record<string, number>;
  tickerSeenAt: string | null;
  tickerSilent: boolean;
  startChoice: string | null;
  startPrompt: { neverSent: number; notReady: number; fromFile: number } | null;
  startJobId: string | null;
  serverName: string | null;
}
async function status(): Promise<Status> {
  const res = await call("GET", AUTO);
  expect(res.status === 200, `GET auto-send answered ${res.status} ${res.json?.error ?? ""}`);
  return res.json as Status;
}
async function settingsRow(): Promise<any> {
  const [row] = await sql`SELECT a.* FROM fhir_auto_send a JOIN fhir_connections c ON c.id = a.connection_id LIMIT 1`;
  return row ?? null;
}
interface OutboxRow {
  state: string;
  due_at: Date;
  changed_at: Date;
  first_changed_at: Date;
  last_sent_at: Date | null;
  last_source: string | null;
  locked_until: Date | null;
  attempts: number;
  updated_at: Date;
}
async function outbox(patientId: string): Promise<OutboxRow | null> {
  const [row] = await sql`SELECT state, due_at, changed_at, first_changed_at, last_sent_at, last_source, locked_until, attempts, updated_at
    FROM fhir_outbox WHERE patient_id = ${patientId}`;
  return (row as OutboxRow) ?? null;
}
const unlocked = (r: OutboxRow | null) => !!r && (!r.locked_until || new Date(r.locked_until).getTime() < nowMs());
/** Waits for the row to reach `state` (unlocked), sent after `after` when given. */
async function waitRow(patientId: string, state: string, timeoutMs: number, after?: Date): Promise<OutboxRow> {
  return waitFor(
    `queue row ${state}`,
    async () => {
      const r = await outbox(patientId);
      if (!r || r.state !== state || !unlocked(r)) return null;
      if (after && (!r.last_sent_at || new Date(r.last_sent_at).getTime() < after.getTime()) && state === "sent") return null;
      if (after && new Date(r.updated_at).getTime() < after.getTime()) return null;
      return r;
    },
    timeoutMs,
  );
}
/** Waits until a whole tick started after `t` has finished (by the notifications server unless `anyTick`). */
async function tickAfter(t: Date, timeoutMs = 40_000, anyTick = false): Promise<void> {
  await waitFor(
    "a tick after the change",
    async () => {
      const r = await settingsRow();
      const seen = anyTick ? r?.last_tick_at : r?.ticker_seen_at;
      if (!r || !seen || new Date(seen).getTime() <= t.getTime()) return null;
      return !r.lease_until || new Date(r.lease_until).getTime() < nowMs() ? true : null;
    },
    timeoutMs,
    250,
  );
}
async function setTiming(quiet: number, cap: number) {
  await sql`UPDATE fhir_auto_send SET quiet_seconds = ${quiet}, max_wait_seconds = ${cap}`;
}

// ---------- Firstline side ----------

interface Made {
  id: string;
  first: string;
  last: string;
  allergy: string;
  allergyText: string;
}
const made: Record<string, Made> = {};
const missions = { a: "", b: "" };

async function makeMission(name: string): Promise<string> {
  const res = await call("POST", "/api/admin/POST/create-mission", { body: { name, country: "Exampleland", city: "Sampletown", status: "active" } });
  expect(res.status === 201, `create mission answered ${res.status}`);
  return res.json.mission.id as string;
}
async function makePatient(key: string, p: { first: string; last: string; gender: string; dob: string; missionId: string; allergy: string }): Promise<Made> {
  const res = await call("POST", "/api/patient", {
    body: { firstName: p.first, lastName: p.last, dob: p.dob, gender: p.gender, city: "Sampletown", country: "Exampleland", language: "Arabic", email: "made-up@example.org", missionId: p.missionId },
  });
  expect(res.status === 201, `create patient answered ${res.status}`);
  const id = res.json.patient.id as string;
  const li = await call("POST", `/api/patient/${id}/list-items`, { body: { items: [{ kind: "allergy", text: p.allergy }] } });
  expect(li.status === 201, `list items answered ${li.status}`);
  const m: Made = { id, first: p.first, last: p.last, allergy: li.json.items[0].id, allergyText: p.allergy };
  made[key] = m;
  return m;
}
async function addAllergy(m: Made, text: string): Promise<string> {
  const li = await call("POST", `/api/patient/${m.id}/list-items`, { body: { items: [{ kind: "allergy", text }] } });
  expect(li.status === 201, `add allergy answered ${li.status}`);
  return li.json.items[0].id as string;
}
async function editAllergy(m: Made, text: string, itemId = m.allergy) {
  const res = await call("PATCH", `/api/patient/${m.id}/list-items/${itemId}`, { body: { text } });
  expect(res.status === 200, `edit allergy answered ${res.status}`);
  if (itemId === m.allergy) m.allergyText = text;
}
/** The OpenEMR id a send wrote for a local row (a link made by a send job, not a pending one). */
async function sentId(resourceType: string, localId: string): Promise<string | null> {
  const rows = await sql`SELECT e.external_id FROM external_identifiers e JOIN fhir_jobs j ON j.id = e.created_by_job_id AND j.kind = 'send'
    WHERE e.resource_type = ${resourceType} AND e.local_id = ${localId} AND e.external_id NOT LIKE 'pending:%'`;
  return rows.length === 1 ? (rows[0].external_id as string) : rows.length > 1 ? `more than one (${rows.length})` : null;
}

// ---------- OpenEMR side (SQL through lib.ts: docker locally, SSH for the test server) ----------

function oeRunPatients(): Array<{ fname: string; lname: string; pid: number }> {
  return oeDb(`SELECT fname, lname, pid FROM patient_data WHERE lname LIKE ${sqlString(`%${run}%`)} OR fname LIKE ${sqlString(`%${run}%`)} ORDER BY pid`).map((r) => ({
    fname: r[0],
    lname: r[1],
    pid: Number(r[2]),
  }));
}
function oePid(m: Made): number {
  const hit = oeRunPatients().filter((p) => p.lname === m.last && p.fname === m.first);
  expect(hit.length === 1, `${m.first} ${m.last.replace(run, "<run>")} in OpenEMR ${hit.length} times`);
  return hit[0].pid;
}
function oeAllergies(pid: number): string[] {
  return oeDb(`SELECT title FROM lists WHERE pid = ${pid} AND type = 'allergy' ORDER BY id`).map((r) => r[0]);
}
const label = (m: Made) => m.last.replace(` ${run}`, "");

// ---------- the notifications server (Go) ----------

let ticker: ChildProcess | null = null;
let tickerExit: Promise<{ code: number | null; signal: string | null }> | null = null;
function startTicker() {
  const fd = TICKER_LOG ? openSync(TICKER_LOG, "a") : "ignore";
  ticker = spawn(TICKER_BIN, [], {
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      API_BASE_URL: BASE_URL,
      FIRSTLINE_SERVICE_KEY: SERVICE_KEY,
      NOTIFICATIONS_PORT: TICKER_PORT,
      NODE_ENV: "development",
    },
    stdio: ["ignore", fd, fd],
  });
  if (typeof fd === "number") closeSync(fd);
  const child = ticker;
  tickerExit = new Promise((resolve) => child.on("exit", (code, signal) => resolve({ code, signal })));
}
process.on("exit", () => {
  if (ticker && ticker.exitCode === null) ticker.kill("SIGTERM");
});
async function health(): Promise<any> {
  const res = await fetch(`http://127.0.0.1:${TICKER_PORT}/health`);
  return { httpStatus: res.status, ...(await res.json()) };
}
const tickerLogText = () => (TICKER_LOG && existsSync(TICKER_LOG) ? readFileSync(TICKER_LOG).subarray(tickerLogStart).toString("utf8") : "");

// ---------- connection ----------

const OWN_CA = LOCAL_OPENEMR && existsSync(TLS_CERT) ? readFileSync(TLS_CERT, "utf8") : null;
let sendClientId = "";
let connectionOk = false;

async function signIn() {
  const start = await call("GET", `${CONN}/sign-in`, { redirect: "manual" });
  eq(start.status, 302, "sign-in status");
  const authorizeUrl = start.headers.get("location") ?? "";
  const cookie = (start.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("fl_openemr_signin="));
  expect(cookie, "the sign-in cookie is set");
  const redirectUri = new URL(authorizeUrl).searchParams.get("redirect_uri") ?? "";
  const back = await completeOpenEmrSignIn(authorizeUrl, redirectUri);
  const done = await call("GET", `${CONN}/callback${new URL(back).search}`, { cookie, redirect: "manual" });
  eq(done.status, 302, "callback status");
  expect((done.headers.get("location") ?? "").includes("signedIn=1"), "callback says signed in");
}

// ---------- steps ----------

let otherToken = "";
await step("sign in: admin; a non-admin gets 403, nobody 401; the tick route refuses a wrong key", async () => {
  if (!adminToken) adminToken = (await login(EMAIL)).token;
  if (OTHER) otherToken = (await login(OTHER)).token;
  eq((await call("GET", AUTO, { auth: null })).status, 401, "GET auto-send signed out");
  if (otherToken) {
    eq((await call("GET", AUTO, { auth: otherToken })).status, 403, "GET auto-send as a non-admin");
    eq((await call("POST", `${AUTO}/tick`, { auth: otherToken })).status, 403, "page tick as a non-admin");
  }
  eq((await call("POST", TICK, { auth: "made-up-wrong-service-key-000000" })).status, 401, "internal tick with a wrong key");
});

await step("connection: reuse a working one, else connect, enable the clients, sign in for sending; automatic sending off", async () => {
  let view = (await call("GET", CONN)).json?.connection;
  if (view && view.baseUrl !== `${BASE}/apis/default/fhir`) {
    eq((await call("DELETE", CONN)).status, 204, "remove a connection to another server");
    view = null;
  }
  if (view) {
    const test = await call("POST", `${CONN}/test`, { body: { what: "pull" } });
    if (test.json?.ok !== true) {
      console.log(`      the old connection fails ("${test.json?.message ?? ""}"): connecting again`);
      for (const j of (await call("GET", `${JOBS}?limit=100`)).json?.jobs ?? []) {
        if (["queued", "running", "awaiting_confirmation"].includes(j.status)) await call("POST", `${JOBS}/${j.id}/cancel`);
      }
      eq((await call("DELETE", CONN)).status, 204, "disconnect");
      const sys = `${BASE}/apis/default/fhir`;
      await sql`DELETE FROM external_identifiers WHERE system = ${sys} OR system LIKE ${`${sys}#%`}`;
      view = null;
    }
  }
  if (!view) {
    const res = await call("POST", CONN, { body: { baseUrl: BASE, ...(OWN_CA ? { caCertificate: OWN_CA } : {}) } });
    expect(res.status === 201, `connect answered ${res.status} ${res.json?.error ?? ""} ${(res.json?.details ?? []).join(" ")}`);
    view = res.json.connection;
    const ids = [view.pull.clientId, view.send.clientId].map(sqlString).join(", ");
    oeDb(`UPDATE oauth_clients SET is_enabled = 1 WHERE client_id IN (${ids})`);
    const test = await call("POST", `${CONN}/test`, { body: { what: "pull" } });
    expect(test.json?.ok === true, `pull test: ${test.json?.message}`);
    console.log(`      connected to ${view.serverSoftware} ${view.serverVersion ?? ""}`.trimEnd());
  }
  sendClientId = need(view.send?.clientId, "the send client id");
  const sendTest = await call("POST", `${CONN}/test`, { body: { what: "send" } });
  if (sendTest.json?.ok !== true) {
    await signIn();
    const again = await call("POST", `${CONN}/test`, { body: { what: "send" } });
    expect(again.json?.ok === true, `send test after signing in: ${again.json?.message}`);
    console.log("      signed in for sending");
  }
  const off = await call("PUT", AUTO, { body: { mode: "off" } });
  expect(off.status === 200, `PUT off answered ${off.status} ${off.json?.error ?? ""}`);
  eq(off.json.state, "off", "state");
  connectionOk = true;
});

await step("the notifications server (Go, no bot tokens) knocks on the tick route; /health lists openemr_auto_send", async () => {
  const t = serverNow();
  if (TICKER_BIN) {
    expect(existsSync(TICKER_BIN), `no notifications server binary at ${TICKER_BIN}`);
    expect(SERVICE_KEY.length >= 16, "FIRSTLINE_SERVICE_KEY (the web app's) is needed to start the notifications server");
    startTicker();
  }
  if (await settingsRow()) {
    // Ticks while off come every 15 s; the first one comes at start.
    await tickAfter(t, 40_000);
    const row = await settingsRow();
    console.log(`      ticker seen ${((nowMs() - new Date(row.ticker_seen_at).getTime()) / 1000).toFixed(1)} s ago`);
  } else {
    // No settings row yet (never turned on): a tick leaves no trace in the database; the
    // ticks are checked in the database once it is on.
    console.log("      no settings row yet: the ticks are checked in the database after turning on");
  }
  if (TICKER_BIN) {
    // "not_configured" comes only from a 2xx tick answer saying off ("down" before any).
    const h = await waitFor("a tick answered (health)", async () => {
      const x = await health().catch(() => null);
      return x?.components?.openemr_auto_send === "not_configured" ? x : null;
    }, 20_000);
    eq([h.httpStatus, h.status, h.components?.openemr_auto_send], [200, "healthy", "not_configured"], "health while off");
    expect(/Automatic sending ticker started/.test(tickerLogText()), "the ticker's start line in its log");
  } else {
    console.log("      (the install's own notifications server; its /health is checked by the wrapper script)");
  }
});

await step("made-up patients in two new missions: A (2 ready, 1 not ready, 1 from a file), B (1 ready)", async () => {
  missions.a = await makeMission(`Zzp6d mission A ${run}`);
  missions.b = await makeMission(`Zzp6d mission B ${run}`);
  await makePatient("a1", { first: "Salma", last: `Zzp6d Haddad ${run}`, gender: "Female", dob: "1984-03-02", missionId: missions.a, allergy: "Made-up penicillin allergy" });
  await makePatient("a2", { first: "Karim", last: `Zzp6d Nasser ${run}`, gender: "Male", dob: "1971-08-19", missionId: missions.a, allergy: "Made-up sulfa allergy" });
  await makePatient("an", { first: `Zzp6dNotready${run}`, last: "Z", gender: "Female", dob: "1999-12-01", missionId: missions.a, allergy: "Made-up latex allergy" });
  const af = await makePatient("af", { first: "Rana", last: `Zzp6d Fromfile ${run}`, gender: "Female", dob: "1990-05-05", missionId: missions.a, allergy: "Made-up egg allergy" });
  await makePatient("b1", { first: "Omar", last: `Zzp6d Saleh ${run}`, gender: "Male", dob: "1965-01-30", missionId: missions.b, allergy: "Made-up aspirin allergy" });
  // "Came from a file": a patient linked to another system (as an import makes it), not to this
  // OpenEMR. Written by SQL here; the import itself is covered by phase-2/phase-4.
  await sql`INSERT INTO external_identifiers (resource_type, local_id, system, external_id) VALUES ('Patient', ${af.id}, ${`urn:example:made-up-file:${run}`}, ${`file-${run}`})`;
  eq(oeRunPatients().length, 0, "this run's patients in OpenEMR before turning on");
});

await step("turn on for mission A: the address must be confirmed; the question counts 2 to send, 1 not ready, 1 from a file", async () => {
  expect(connectionOk, "needs the connection");
  const s0 = await status();
  const server = need(s0.serverName, "the connection's address");
  eq((await call("PUT", AUTO, { body: { mode: "missions", missionIds: [missions.a] } })).status, 400, "turning on without confirming the server");
  eq((await call("PUT", AUTO, { body: { mode: "missions", missionIds: [missions.a], confirmServer: "https://made-up.example.org" } })).status, 400, "turning on with another address");
  const on = await call("PUT", AUTO, { body: { mode: "missions", missionIds: [missions.a], confirmServer: server } });
  expect(on.status === 200, `PUT on answered ${on.status} ${on.json?.error ?? ""}`);
  eq([on.json.mode, on.json.state, on.json.startChoice], ["missions", "on", null], "mode, state, answer");
  eq(on.json.startPrompt, { neverSent: 2, notReady: 1, fromFile: 1 }, "the question's counts");
  await setTiming(QUIET_S, CAP_S);
  console.log(`      settings row: quiet ${QUIET_S} s, cap ${CAP_S} s for this run (defaults 900 / 3600, put back at the end)`);
  const s = await status();
  eq([s.state, s.counts.waiting], ["on", 0], "nothing waiting right after turning on");
  // The notifications server's ticks reach the route: ticker_seen_at moves (only its ticks set it).
  await tickAfter(serverNow(), 25_000);
});

let startJob = "";
await step("answer \"send the existing patients now\": a normal send run the notifications server steps to the end; only the 2 ready ones reach OpenEMR", async () => {
  const res = await call("POST", `${AUTO}/start`, { body: { choice: "send_existing" } });
  expect(res.status === 200, `start answered ${res.status} ${res.json?.error ?? ""}`);
  startJob = need(res.json.jobId, "the run's job id");
  eq(res.json.status.startChoice, "send_existing", "answer stored");
  // Nobody steps the job here: the ticks do (Q127).
  const job = await waitFor(
    "the run done",
    async () => {
      const j = (await call("GET", `${JOBS}/${startJob}`)).json?.job as JobView | undefined;
      if (j && ["failed", "cancelled"].includes(j.status)) throw new Check(`the run ended as ${j.status} (${j.error ?? ""})`);
      return j?.status === "done" ? j : null;
    },
    120_000,
    1000,
  );
  eq(job.kind, "send", "job kind");
  const patients = (job.report?.send ?? []) as Array<{ patientId: string; externalId: string | null }>;
  eq(patients.map((p) => p.patientId).sort(), [made.a1.id, made.a2.id].sort(), "patients in the run");
  eq(itemsOf(job).filter((i) => i.kind === "patient").map((i) => i.outcome), ["created", "created"], "patients created");
  const oe = oeRunPatients();
  eq(oe.map((p) => p.lname).sort(), [made.a1.last, made.a2.last].sort(), "this run's patients in OpenEMR");
  eq(oeAllergies(oePid(made.a1)), [made.a1.allergyText], "A1's allergy in OpenEMR");
  const row = await settingsRow();
  expect(row.ticker_seen_at && new Date(row.ticker_seen_at).getTime() > nowMs() - 30_000, "the notifications server ticked meanwhile");
});

await step("widen to A and B: the question again (1 to send); \"only changes from now on\" → nothing old is sent", async () => {
  const s0 = await status();
  const res = await call("PUT", AUTO, { body: { mode: "missions", missionIds: [missions.a, missions.b], confirmServer: s0.serverName } });
  expect(res.status === 200, `PUT widen answered ${res.status} ${res.json?.error ?? ""}`);
  eq(res.json.startChoice, null, "question open again");
  eq(res.json.startPrompt, { neverSent: 1, notReady: 1, fromFile: 1 }, "the question's counts");
  const start = await call("POST", `${AUTO}/start`, { body: { choice: "changes_only" } });
  expect(start.status === 200, `start answered ${start.status}`);
  eq([start.json.jobId, start.json.status.startChoice], [null, "changes_only"], "no run for changes only");
  const t = serverNow();
  await tickAfter(t);
  await tickAfter(serverNow());
  eq(oeRunPatients().length, 2, "this run's patients in OpenEMR (B1 not sent)");
  eq(await outbox(made.b1.id), null, "B1 queued");
});

await step(`change three patients: B1 (never sent) created after the ${QUIET_S} s quiet time by the ticks alone; not ready waits; the file one is never created`, async () => {
  const t0 = serverNow();
  await addAllergy(made.b1, "Made-up shellfish allergy");
  await addAllergy(made.an, "Made-up peanut allergy");
  await addAllergy(made.af, "Made-up dust allergy");
  const b1 = await waitRow(made.b1.id, "sent", 60_000, t0);
  const an = await waitRow(made.an.id, "not_ready", 30_000);
  const af = await waitRow(made.af.id, "from_file", 30_000);
  const waited = (new Date(b1.last_sent_at!).getTime() - new Date(b1.changed_at).getTime()) / 1000;
  console.log(`      B1 sent ${waited.toFixed(1)} s after its change (quiet ${QUIET_S} s); not ready: ${an.state}; from a file: ${af.state}`);
  expect(waited >= QUIET_S - 0.5, `sent ${waited.toFixed(1)} s after the change, before the quiet time`);
  eq(b1.last_source, "auto", "B1 sent by");
  const pid = oePid(made.b1);
  eq(oeAllergies(pid).sort(), ["Made-up aspirin allergy", "Made-up shellfish allergy"], "B1's allergies in OpenEMR");
  eq(oeRunPatients().length, 3, "this run's patients in OpenEMR (A1, A2, B1)");
  const [log] = await sql`SELECT count(*)::int AS n FROM data_exchange_log WHERE action = 'send' AND detail = ${`patient ${made.b1.id}: automatic`} AND created_at >= ${t0}`;
  eq(log.n, 1, "send log rows (automatic) for B1");
});

await step(`changes that don't stop: B1 edited about every 3 s is sent at the ${CAP_S} s cap, not later`, async () => {
  // A 10 s quiet time for this step, so a slow request (a remote install) can't leave a gap
  // long enough to send before the cap.
  await setTiming(10, CAP_S);
  const t0 = serverNow();
  let n = 0;
  let sentAt: Date | null = null;
  let lastEdit = 0;
  let maxGap = 0;
  // The cap runs from the row's first unsent change; when the scan window still holds the last
  // send's changes, that is the last send's mark, a little before the first edit here (rules.ts
  // mergeChange: "the cap then comes a little early, never late").
  let firstChanged: Date | null = null;
  try {
    while (nowMs() - t0.getTime() < (CAP_S + 25) * 1000) {
      await editAllergy(made.b1, `Made-up aspirin allergy (edit ${++n})`);
      if (lastEdit) maxGap = Math.max(maxGap, Date.now() - lastEdit);
      lastEdit = Date.now();
      const r = await outbox(made.b1.id);
      if (!firstChanged && r?.state === "waiting" && new Date(r.changed_at).getTime() >= t0.getTime() - 1000) firstChanged = new Date(r.first_changed_at);
      // Sent once since the first edit (later edits make the row wait again; the send time stays).
      if (r?.last_sent_at && new Date(r.last_sent_at).getTime() > t0.getTime()) {
        sentAt = new Date(r.last_sent_at);
        break;
      }
      await sleep(Math.max(0, lastEdit + 3000 - Date.now()));
    }
  } finally {
    await setTiming(QUIET_S, CAP_S);
  }
  expect(sentAt, `not sent within ${CAP_S + 25} s of edits every 3 s`);
  const first = need(firstChanged, "the row's first change (seen while waiting)");
  const afterFirst = (sentAt.getTime() - t0.getTime()) / 1000;
  const afterRowFirst = (sentAt.getTime() - first.getTime()) / 1000;
  console.log(
    `      ${n} edits, at most ${(maxGap / 1000).toFixed(1)} s apart; sent ${afterFirst.toFixed(1)} s after the first edit, ${afterRowFirst.toFixed(1)} s after the row's first change (quiet 10 s for this step, cap ${CAP_S} s, ticks every ≤15 s)`,
  );
  expect(maxGap < 9_000, `edits ${(maxGap / 1000).toFixed(1)} s apart: the quiet time could pass`);
  expect(afterRowFirst >= CAP_S - 1, `sent ${afterRowFirst.toFixed(1)} s after the row's first change, before the cap`);
  expect(afterFirst <= CAP_S + 17, `sent after ${afterFirst.toFixed(1)} s, well past the cap`);
  // One more edit after the stream stops goes out after the quiet time.
  const t1 = serverNow();
  await editAllergy(made.b1, "Made-up aspirin allergy (last edit)");
  await waitRow(made.b1.id, "sent", 45_000, t1);
  const titles = oeAllergies(oePid(made.b1));
  expect(titles.includes(made.b1.allergyText), `OpenEMR has the last edit (${titles.length} allergies)`);
});

let oeEdited = "";
await step("a record changed in OpenEMR, then here: Needs attention; OpenEMR's change kept", async () => {
  const a1 = made.a1;
  const fhirId = need(await sentId("AllergyIntolerance", a1.allergy), "A1's allergy link");
  expect(!fhirId.startsWith("more"), `A1's allergy links: ${fhirId}`);
  oeEdited = "Made-up penicillin allergy (edited in OpenEMR)";
  oeDb(`UPDATE lists SET title = ${sqlString(oeEdited)}, modifydate = NOW() WHERE uuid = UNHEX(REPLACE(${sqlString(fhirId)}, '-', ''))`);
  await sleep(1100); // OpenEMR keeps seconds
  const t0 = serverNow();
  await editAllergy(a1, "Made-up penicillin allergy (edited in Firstline)");
  const row = await waitRow(a1.id, "needs_attention", 60_000, t0);
  eq(row.last_source, "auto", "found by");
  eq(oeAllergies(oePid(a1)), [oeEdited], "OpenEMR's title kept");
  const list = await call("GET", `${AUTO}/patients?state=needs_attention`);
  eq(list.status, 200, "list status");
  const mine = (list.json.rows as any[]).find((r) => r.patientId === a1.id);
  expect(mine, "A1 in the Needs attention list");
  expect(mine.reasons.length > 0 && mine.reasons.every((r: string) => !r.includes(a1.last) && !r.includes("penicillin")), `content-free reasons: ${mine.reasons.length}`);
  console.log(`      reasons: ${mine.reasons.join(" | ")}`);
  expect((await status()).counts.needs_attention >= 1, "the card's Needs attention count");
});

await step("Send by hand with overwrite: Firstline's version in OpenEMR, the row leaves Needs attention", async () => {
  const a1 = made.a1;
  const res = await call("POST", `${CONN}/send`, { body: { selection: { patientIds: [a1.id] }, overwrite: true } });
  expect(res.status === 201, `send answered ${res.status} ${res.json?.error ?? ""}`);
  const job = await stepUntil(res.json.job.id, ["done"]);
  const it = itemsOf(job).find((i) => i.localId === a1.allergy);
  eq(it?.outcome, "updated", "the allergy's outcome");
  const row = need(await outbox(a1.id), "A1's row");
  eq([row.state, row.last_source], ["sent", "manual"], "A1's row");
  eq(oeAllergies(oePid(a1)), [a1.allergyText], "OpenEMR has Firstline's title");
});

for (const order of ["automatic first", "manual first"] as const) {
  await step(`manual send racing automatic sending on one patient (${order}): sent once, no duplicate in OpenEMR`, async () => {
    const a2 = made.a2;
    const text = `Made-up race allergy (${order})`;
    const t0 = serverNow();
    const itemId = await addAllergy(a2, text);
    let during = "";
    if (order === "automatic first") {
      // Wait until a tick holds the patient (or has just sent it), then start the manual run
      // and two page ticks at once.
      const r = await waitFor(
        "A2 taken by automatic sending",
        async () => {
          const x = await outbox(a2.id);
          if (!x || new Date(x.changed_at).getTime() < t0.getTime() - 1000) return null;
          if (x.locked_until && new Date(x.locked_until).getTime() > nowMs()) return x;
          return x.state === "sent" ? x : null;
        },
        40_000,
        50,
      );
      during = r.state === "waiting" ? "while automatic sending held the patient" : "just after automatic sending finished";
    }
    const manual = (async () => {
      const res = await call("POST", `${CONN}/send`, { body: { selection: { patientIds: [a2.id] } } });
      expect(res.status === 201, `manual send answered ${res.status} ${res.json?.error ?? ""}`);
      return stepUntil(res.json.job.id, ["done"]);
    })();
    // Manual first: the page ticks come once the change is due, while the run is on it.
    const ticks = (async () => {
      if (order === "manual first") await sleep(Math.max(0, t0.getTime() + QUIET_S * 1000 - nowMs()));
      return Promise.all([call("POST", `${AUTO}/tick`), call("POST", `${AUTO}/tick`)]);
    })();
    const [job, tickRes] = await Promise.all([manual, ticks]);
    for (const t of tickRes) eq(t.status, 200, "page tick");
    // Let any tick that saw the change finish before counting.
    await tickAfter(serverNow(), 40_000, true);
    const row = await waitRow(a2.id, "sent", 40_000);
    const manualOutcome = itemsOf(job).find((i) => i.localId === itemId)?.outcome ?? "-";
    console.log(
      `      manual run${during ? ` (started ${during})` : ""}: ${manualOutcome}; row last sent by ${row.last_source}; page ticks: ${tickRes.map((t) => `${t.json?.sentThisTick ?? "?"} sent`).join(", ")}`,
    );
    if (order === "manual first") eq(manualOutcome, "created", "manual outcome");
    else expect(["created", "unchanged"].includes(manualOutcome), `manual outcome ${manualOutcome}`);
    const titles = oeAllergies(oePid(a2)).filter((t) => t === text);
    eq(titles.length, 1, `"${text}" in OpenEMR`);
    const link = need(await sentId("AllergyIntolerance", itemId), "the new allergy's link");
    expect(!link.startsWith("more"), `links for the new allergy: ${link}`);
  });
}

await step("the send sign-in's access token expires in OpenEMR: refreshed, the change goes, no pause", async () => {
  const b1 = made.b1;
  const [c0] = await sql`SELECT refresh_token_enc FROM fhir_connections LIMIT 1`;
  const before = createHash("sha256").update(String(c0.refresh_token_enc)).digest("hex");
  oeDb(`UPDATE api_token SET expiry = NOW() - INTERVAL 1 MINUTE WHERE client_id = ${sqlString(need(sendClientId, "the send client"))}`);
  const t0 = serverNow();
  await editAllergy(b1, "Made-up aspirin allergy (after the token expired)");
  await waitRow(b1.id, "sent", 60_000, t0);
  const s = await status();
  eq([s.state, s.pausedReason], ["on", null], "state after the send");
  const [c1] = await sql`SELECT refresh_token_enc FROM fhir_connections LIMIT 1`;
  expect(createHash("sha256").update(String(c1.refresh_token_enc)).digest("hex") !== before, "the stored refresh token rotated");
  expect(oeAllergies(oePid(b1)).includes(b1.allergyText), "the change in OpenEMR");
});

if (DOWN_FLAG) {
  await step("OpenEMR unreachable (for this web server only): \"Waiting for OpenEMR\" with a 30 s backoff, the change waits; back → sent by itself", async () => {
    const b1 = made.b1;
    writeFileSync(DOWN_FLAG, "down\n");
    try {
      const t0 = serverNow();
      await editAllergy(b1, "Made-up aspirin allergy (while OpenEMR was down)");
      const s = await waitFor("backing off", async () => {
        const st = await status();
        return st.state === "backing_off" ? st : null;
      }, 60_000, 500);
      const row = await settingsRow();
      const wait = (new Date(need(s.retryAt, "retryAt")).getTime() - nowMs()) / 1000;
      console.log(`      backing off: failures ${row.failures}, next try in ${wait.toFixed(0)} s, stuck since ${s.stuckSince ? `${((nowMs() - Date.parse(s.stuckSince)) / 1000).toFixed(0)} s` : "-"}`);
      eq(row.failures, 1, "failures");
      expect(wait > 0 && wait <= 31, `next try in ${wait.toFixed(1)} s (30 s backoff)`);
      expect(s.stuckSince && Date.parse(s.stuckSince) >= t0.getTime() - 1000, "the card's stuckSince");
      const r = need(await outbox(b1.id), "B1's row");
      eq([r.state, r.attempts], ["waiting", 0], "B1's row while OpenEMR is down (not counted against the patient)");
    } finally {
      rmSync(DOWN_FLAG, { force: true });
    }
    const t1 = serverNow();
    await waitRow(b1.id, "sent", 75_000, t1);
    const s2 = await status();
    const row2 = await settingsRow();
    eq([s2.state, s2.retryAt, s2.stuckSince ?? null, row2.failures], ["on", null, null, 0], "after recovery");
    expect(oeAllergies(oePid(b1)).includes(b1.allergyText), "the change in OpenEMR");
  });
} else {
  skip("OpenEMR unreachable → backoff, then recovery", "E2E_DOWN_FLAG not set (needs the web server's test preload)");
}

await step("a backup restore pauses it (Q117): the change waits; Resume asks the question again (Q128), then it goes", async () => {
  const b1 = made.b1;
  const bk = await call("POST", "/api/admin/POST/backups/create-server", { body: { backupMode: "clinical", selectedTables: ["missions"] } });
  expect(bk.status === 200 || bk.status === 201, `backup answered ${bk.status} ${bk.json?.message ?? ""}`);
  const backupId = need(bk.json?.backup?.id ?? bk.json?.id, "the backup id");
  try {
    const rs = await call("POST", "/api/admin/POST/backups/restore", { body: { backupId, selectedTables: ["missions"], conflictStrategy: "skip" } });
    expect(rs.status === 200, `restore answered ${rs.status} ${rs.json?.message ?? ""}`);
    console.log(`      restored missions with \"skip\": ${canon(rs.json?.totals ?? {})}`);
    const s = await status();
    eq([s.state, s.pausedReason], ["paused", "restore"], "after the restore");
    const t0 = serverNow();
    await editAllergy(b1, "Made-up aspirin allergy (after the restore)");
    const queued = await waitFor("B1 queued while paused", async () => {
      const r = await outbox(b1.id);
      return r && r.state === "waiting" && new Date(r.changed_at).getTime() >= t0.getTime() - 1000 ? r : null;
    }, 40_000);
    // A tick after it came due: still waiting.
    await sleep(Math.max(0, new Date(queued.due_at).getTime() - nowMs()));
    await tickAfter(serverNow());
    eq((await outbox(b1.id))?.state, "waiting", "B1 while paused");
    const res = await call("POST", `${AUTO}/resume`);
    expect(res.status === 200, `resume answered ${res.status} ${res.json?.error ?? ""}`);
    eq([res.json.state, res.json.startChoice], ["on", null], "after resume");
    eq(res.json.startPrompt, { neverSent: 0, notReady: 1, fromFile: 1 }, "the question again");
    eq((await call("POST", `${AUTO}/start`, { body: { choice: "changes_only" } })).status, 200, "answer");
    await waitRow(b1.id, "sent", 45_000, t0);
    expect(oeAllergies(oePid(b1)).includes(b1.allergyText), "the change in OpenEMR");
  } finally {
    await call("POST", `/api/admin/POST/backups/${backupId}/delete`);
  }
});

if (TICKER_BIN) {
  await step("notifications server stopped with SIGTERM (exits cleanly); the open admin page's tick sends instead; started again", async () => {
    const b1 = made.b1;
    const child = need(ticker, "the running notifications server");
    const t = Date.now();
    child.kill("SIGTERM");
    const exit = await Promise.race([need(tickerExit, "exit"), sleep(10_000).then(() => null)]);
    expect(exit, "the notifications server didn't stop within 10 s of SIGTERM");
    const log = tickerLogText();
    console.log(`      stopped in ${((Date.now() - t) / 1000).toFixed(1)} s, exit ${exit.code ?? exit.signal}`);
    eq(exit.code, 0, "exit code after SIGTERM");
    expect(/Automatic sending ticker stopped/.test(log) && /shutting down gracefully/.test(log), "the graceful stop lines in its log");
    ticker = null;
    // Instead of waiting the 2 minutes after which the card calls the ticker silent:
    await sql`UPDATE fhir_auto_send SET ticker_seen_at = now() - interval '3 minutes'`;
    const seenBefore = (await settingsRow()).ticker_seen_at;
    expect((await status()).tickerSilent, "the card says the background sender isn't running");
    const t0 = serverNow();
    await editAllergy(b1, "Made-up aspirin allergy (page tick)");
    // The page ticks every few seconds while the ticker is silent.
    let pageTicks = 0;
    await waitFor("B1 sent by the page's ticks", async () => {
      const r = await call("POST", `${AUTO}/tick`);
      pageTicks++;
      eq(r.status, 200, "page tick");
      const row = await outbox(b1.id);
      return row?.state === "sent" && row.last_sent_at && new Date(row.last_sent_at).getTime() > t0.getTime() ? row : null;
    }, 60_000, 3000);
    const after = await settingsRow();
    eq(new Date(after.ticker_seen_at).toISOString(), new Date(seenBefore).toISOString(), "ticker_seen_at untouched by the page");
    expect(new Date(after.last_tick_at).getTime() > t0.getTime(), "last tick moved");
    console.log(`      ${pageTicks} page ticks`);
    const t1 = serverNow();
    startTicker();
    await tickAfter(t1);
    const s = await status();
    eq(s.tickerSilent, false, "ticker silent after the restart");
    const h = await health();
    eq([h.httpStatus, h.status, h.components?.openemr_auto_send], [200, "healthy", "ok"], "health while on");
  });
} else {
  skip("notifications server stopped → the page ticks", "E2E_TICKER_BIN not set (the install's own server isn't stopped)");
}

await step("turning off drops the waiting row; nothing is sent after", async () => {
  const b1 = made.b1;
  const pid = oePid(b1);
  const before = oeAllergies(pid);
  await setTiming(300, 3600); // so the change waits
  const t0 = serverNow();
  await editAllergy(b1, "Made-up aspirin allergy (changed before turning off)");
  await waitFor("B1 waiting", async () => {
    const r = await outbox(b1.id);
    return r && r.state === "waiting" && new Date(r.changed_at).getTime() >= t0.getTime() - 1000 ? r : null;
  }, 40_000);
  const off = await call("PUT", AUTO, { body: { mode: "off" } });
  expect(off.status === 200, `PUT off answered ${off.status}`);
  eq([off.json.state, off.json.counts.waiting], ["off", 0], "state and waiting count");
  eq(await outbox(b1.id), null, "B1's waiting row");
  await setTiming(QUIET_S, CAP_S);
  await tickAfter(serverNow());
  eq(oeAllergies(pid), before, "B1's allergies in OpenEMR after turning off");
  if (TICKER_BIN) eq((await health()).components?.openemr_auto_send, "not_configured", "health while off");
});

await step("server and notifications server logs: no made-up patient name", async () => {
  // Full names and the last names (they carry the run id); bare first names are common words.
  const names = Object.values(made).flatMap((m) => [m.last, `${m.first} ${m.last}`, ...(m.first.includes(run) ? [m.first] : [])]).filter((n) => n.length >= 4);
  const texts: Array<[string, string]> = [];
  if (SERVER_LOG && existsSync(SERVER_LOG)) texts.push(["web", readFileSync(SERVER_LOG).subarray(serverLogStart).toString("utf8")]);
  if (TICKER_LOG) texts.push(["notifications", tickerLogText()]);
  if (!texts.length) {
    console.log("      (skipped: E2E_SERVER_LOG and E2E_TICKER_LOG not set)");
    return;
  }
  const hits: string[] = [];
  for (const [what, text] of texts) {
    for (const line of text.split("\n")) if (names.some((n) => line.includes(n))) hits.push(`${what}: ${names.reduce((l, n) => l.split(n).join("<name>"), line).slice(0, 90)}`);
  }
  console.log(`      ${texts.map(([w, t]) => `${w} ${t.length} bytes`).join(", ")}; ${names.length} names; hits ${hits.length}`);
  for (const l of [...new Set(hits)].slice(0, 5)) console.log(`        ${l}`);
  eq(hits.length, 0, "log lines with a patient name");
});

await step("put the settings row back (quiet 900 s, cap 3600 s); automatic sending off; notifications server stopped", async () => {
  await sql`UPDATE fhir_auto_send SET quiet_seconds = 900, max_wait_seconds = 3600`;
  const s = await status();
  eq([s.mode, s.state], ["off", "off"], "off");
  const row = await settingsRow();
  eq([row.quiet_seconds, row.max_wait_seconds], [900, 3600], "quiet and cap");
  if (ticker && ticker.exitCode === null) {
    ticker.kill("SIGTERM");
    await Promise.race([tickerExit, sleep(10_000)]);
  }
});

// ---------- total ----------

await sql.close();
if (skipped.length) console.log(`\n(skipped: ${skipped.join("; ")})`);
console.log(`(database server clock ${skewMs >= 0 ? "+" : ""}${(skewMs / 1000).toFixed(1)} s from this machine's; checks use the server's)`);
console.log(`(run ${run}: patients ${Object.values(made).map(label).join(", ")}; quiet ${QUIET_S} s / cap ${CAP_S} s during the run, 900 / 3600 after)`);
const total = timings.reduce((n, [, ms]) => n + ms, 0);
console.log(`(time: ${(total / 1000).toFixed(1)} s in steps; slowest: ${[...timings].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, ms]) => `${n.slice(0, 40)} ${(ms / 1000).toFixed(1)} s`).join("; ")})`);
console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-6: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);

// Phase 4 end-to-end check: visits, vitals, labs, prescriptions and notes through the app's own
// routes, then export, import into another server's database, send to the test OpenEMR, send
// again, change and remove, pull back. Made-up data only; scratch stacks and the test OpenEMR.
//
//   BASE_URL=http://localhost:3453 DATABASE_URL=postgres://… FHIR_CONNECTION_KEY=… \
//     LIVEKIT_API_KEY=… LIVEKIT_API_SECRET=… bun scripts/openemr-test/e2e/phase-4.ts
//
// The test OpenEMR: the local one by default (https://localhost:9380); run through remote-run.sh
// (`scripts/openemr-test/remote-run.sh e2e/phase-4.ts`, or phase-4-test-install.sh) for the one on
// the test server. The script never resets OpenEMR: it makes its own patient (last name starting
// "Zzp4g") and counts only that patient's records there, so it can run beside other users of the
// shared local OpenEMR. `register-clients.ts` must have run in this checkout (the Phase 0 user
// client reads OpenEMR back).
//
// Settings (environment):
//   BASE_URL              the Firstline server.
//   DATABASE_URL          that server's database, for the database checks. Optional: without it
//                         the API-level checks run and the database checks are listed as skipped.
//   E2E_EMAIL / E2E_PASSWORD   the admin sign-in (mobile login), as phase-3.ts.
//   E2E_DOCTOR_EMAIL      the clinician who records the visits; switched to US units for the run
//                         and put back at the end (default omar@demo.firstline.local).
//   E2E_OTHER_EMAIL       a non-admin who didn't remove the visit, for the undo 403
//                         (default huda@demo.firstline.local; "" skips).
//   LIVEKIT_API_KEY / LIVEKIT_API_SECRET   the server's LiveKit pair: the call's webhook events
//                         are signed with it. Without them the call is started, the webhook's
//                         401 for an unsigned call is checked, and the call's visit is finished
//                         through the visit route instead (said in the output).
//   E2E_FRESH_DATABASE_URL  an empty server's database (migrations + seed): the exported chart
//                         is imported there with the import steps (in a child process with that
//                         DATABASE_URL), compared, re-imported (nothing new) and undone. Unset:
//                         skipped.
//   E2E_SERVER_LOG        the Firstline server's log file: checked for any made-up patient name
//                         written while sending and pulling.
//
// PDFs and images from OpenEMR as patient files belong to `openemr-p4-files` (not merged when this
// was written); the pull here checks only that nothing Firstline sent comes back as new.
//
// Safe to run again: each run makes a new patient, reuses the connection when it still works
// (else removes it and its links and connects again), and undoes its pulls at the end. Prints one
// PASS/FAIL line per step with its time and a total; exits 1 on failure.

import { SQL } from "bun";
import { spawnSync } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const WEB = join(REPO, "apps/web");

// ---------- child mode: import a chart into another server's database ----------

if (process.argv[2] === "--import-into") {
  await importIntoFreshDatabase(process.argv[3]);
  process.exit(0);
}

const { API, BASE, FHIR, db: oeDb, http, rows, sqlString, userToken } = await import("../lib");
const { completeOpenEmrSignIn } = await import("../p3-sign-in");
const { TLS_CERT } = await import("../p3-reset");

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3453").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL ?? "";
const FRESH_URL = process.env.E2E_FRESH_DATABASE_URL ?? "";
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const DOCTOR = process.env.E2E_DOCTOR_EMAIL ?? "omar@demo.firstline.local";
const OTHER = process.env.E2E_OTHER_EMAIL ?? "huda@demo.firstline.local";
const LK_KEY = process.env.LIVEKIT_API_KEY ?? "";
const LK_SECRET = process.env.LIVEKIT_API_SECRET ?? "";
const SERVER_LOG = process.env.E2E_SERVER_LOG ?? "";
const LOCAL_OPENEMR = /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE);
const LOINC = "http://loinc.org";
const CONN = "/api/admin/data-exchange/connection";
const JOBS = "/api/admin/data-exchange/jobs";

const sql = DATABASE_URL ? new SQL(DATABASE_URL) : null;
const run = Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
const LAST = `Zzp4g Visits ${run}`;
const FIRST = "Mariam";
let passed = 0;
let failed = 0;
const skippedDbChecks: string[] = [];
const timings: Array<[string, number]> = [];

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
async function dbCheck(what: string, fn: (s: SQL) => Promise<void>) {
  if (!sql) {
    skippedDbChecks.push(what);
    return;
  }
  await fn(sql);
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
  opts: { body?: unknown; auth?: string | null; cookie?: string; redirect?: RequestRedirect; headers?: Record<string, string>; raw?: string } = {},
): Promise<ApiRes> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  const auth = opts.auth === undefined ? adminToken : opts.auth;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  let body: BodyInit | undefined;
  if (opts.raw !== undefined) body = opts.raw;
  else if (opts.body !== undefined) {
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
    if (retry > 0) await Bun.sleep(Math.min(retry, 5) * 1000);
  }
  throw new Check(`job still ${job?.status} after ${max} steps`);
}
type Item = { kind: string; localId: string; outcome: string; reason?: string };
const itemsOf = (job: JobView): Item[] => (job.report?.send ?? []).flatMap((p: any) => p.items as Item[]);
function tally(list: Item[]): Record<string, number> {
  const t: Record<string, number> = {};
  for (const i of list) t[`${i.kind}:${i.outcome}`] = (t[`${i.kind}:${i.outcome}`] ?? 0) + 1;
  return t;
}
const changed = (job: JobView) => itemsOf(job).filter((i) => i.outcome === "created" || i.outcome === "updated");

/** A LiveKit webhook Authorization header: HS256 JWT with the body's sha256, as LiveKit signs it. */
function signWebhook(body: string): string {
  const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64u(JSON.stringify({ iss: LK_KEY, nbf: now - 5, exp: now + 300, sha256: createHash("sha256").update(body).digest("base64") }));
  const sig = createHmac("sha256", LK_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}
async function webhook(event: Record<string, unknown>): Promise<number> {
  const body = JSON.stringify(event);
  const res = await fetch(`${BASE_URL}/api/video-call/webhook`, {
    method: "POST",
    headers: { Authorization: signWebhook(body), "Content-Type": "application/webhook+json" },
    body,
  });
  await res.text();
  return res.status;
}

// ---------- OpenEMR side (SQL through lib.ts: docker locally, SSH for the test server) ----------

function oePidOf(uuid: string): number {
  const r = oeDb(`SELECT pid FROM patient_data WHERE uuid = UNHEX(REPLACE(${sqlString(uuid)}, '-', ''))`);
  const pid = Number(r[0]?.[0]);
  expect(pid > 0, "the sent patient isn't in OpenEMR's patient_data");
  return pid;
}
interface OeState {
  visits: Array<{ eid: string; cls: string; date: string; reason: string }>;
  vitals: Array<{ eid: string; bps: string; bpd: string; temp: number; height: number; weight: number; pulse: number; resp: number; spo2: number; bmi: number }>;
  documents: Array<{ name: string; eid: string }>;
  prescriptions: Array<{ drug: string; eid: string; category: string; active: string; dosage: string }>;
}
function oeState(pid: number): OeState {
  const visits = oeDb(`SELECT encounter, class_code, date, reason FROM form_encounter WHERE pid = ${pid} ORDER BY date, encounter`).map((r) => ({
    eid: r[0],
    cls: r[1],
    date: r[2],
    reason: r[3],
  }));
  const vitals = oeDb(
    `SELECT f.encounter, v.bps, v.bpd, v.temperature, v.height, v.weight, v.pulse, v.respiration, v.oxygen_saturation, v.BMI
     FROM form_vitals v JOIN forms f ON f.form_id = v.id AND f.formdir = 'vitals' AND f.deleted = 0 WHERE v.pid = ${pid} ORDER BY f.encounter, v.id`,
  ).map((r) => ({ eid: r[0], bps: r[1], bpd: r[2], temp: Number(r[3]), height: Number(r[4]), weight: Number(r[5]), pulse: Number(r[6]), resp: Number(r[7]), spo2: Number(r[8]), bmi: Number(r[9]) }));
  const documents = oeDb(`SELECT name, encounter_id FROM documents WHERE foreign_id = ${pid} AND deleted = 0 ORDER BY name`).map((r) => ({ name: r[0], eid: r[1] }));
  const prescriptions = oeDb(`SELECT drug, encounter, usage_category, active, dosage FROM prescriptions WHERE patient_id = ${pid} ORDER BY drug, id`).map((r) => ({
    drug: r[0],
    eid: r[1],
    category: r[2],
    active: r[3],
    dosage: r[4],
  }));
  return { visits, vitals, documents, prescriptions };
}
const oeCounts = (s: OeState) => ({ visits: s.visits.length, vitalForms: s.vitals.length, documents: s.documents.length, prescriptions: s.prescriptions.length });

// ---------- server log (privacy) ----------

const logMark = () => (SERVER_LOG && existsSync(SERVER_LOG) ? statSync(SERVER_LOG).size : 0);
const exchangeWindows: Array<[number, number]> = [];
async function exchange<T>(fn: () => Promise<T>): Promise<T> {
  const start = logMark();
  try {
    return await fn();
  } finally {
    await Bun.sleep(300);
    exchangeWindows.push([start, logMark()]);
  }
}

// ---------- state ----------

let adminId = "";
let doctorToken = "";
let doctorId = "";
let otherToken = "";
let unitsBefore: string | null = null;
let patientId = "";
let externalId = "";
let oePid = 0;
const visit = { amb: "", call: "", today: "" };
const obs: Record<string, string> = {};
let rxOrderId = "";
let rxLink = "";
let noteId = "";
let transcriptId = "";
let callSession = "";
let callRoom = "";
let callFinishedBy = "";
let bundleText = "";
let afterFirstSend: OeState | null = null;
let connectionOk = false;
const pullJobs: string[] = [];

const today = new Date();
const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const utcOffsetMinutes = -today.getTimezoneOffset();
// The in-person visit: three days ago, 10:00–10:40 UTC.
const ambStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 3, 10, 0, 0));
const ambEnd = new Date(ambStart.getTime() + 40 * 60_000);
const ambAt = new Date(ambStart.getTime() + 10 * 60_000).toISOString();

const pt = (path: string) => `/api/patient/${need(patientId, "the test patient")}${path}`;

// ---------- steps ----------

await step("sign in: admin, the clinician (switched to US units), another non-admin", async () => {
  if (!adminToken) {
    const a = await login(EMAIL);
    adminToken = a.token;
    adminId = a.userId;
  }
  const d = await login(DOCTOR);
  doctorToken = d.token;
  doctorId = need(d.userId, "the clinician's user id");
  if (OTHER) otherToken = (await login(OTHER)).token;
  const before = await call("GET", `/api/user-settings/${doctorId}`, { auth: doctorToken });
  unitsBefore = before.status === 200 ? (before.json?.unitSystem ?? before.json?.settings?.unitSystem ?? "metric") : "metric";
  eq((await call("PATCH", `/api/user-settings/${doctorId}`, { auth: doctorToken, body: { settings: { unitSystem: "imperial" } } })).status, 400, "an unknown unit system");
  const set = await call("PATCH", `/api/user-settings/${doctorId}`, { auth: doctorToken, body: { settings: { unitSystem: "us" } } });
  expect(set.status === 200, `units PATCH answered ${set.status} ${set.json?.error ?? ""}`);
  const after = await call("GET", `/api/user-settings/${doctorId}`, { auth: doctorToken });
  eq(after.json?.unitSystem ?? after.json?.settings?.unitSystem, "us", "the clinician's unit system");
  console.log(`      ${DOCTOR}: units ${unitsBefore} → us (put back at the end)`);
});

await step("visit routes: 401 without a sign-in", async () => {
  const fake = randomUUID();
  const p = `/api/patient/${fake}`;
  for (const [m, path] of [
    ["GET", `${p}/encounters`],
    ["POST", `${p}/encounters`],
    ["PATCH", `${p}/encounters/${fake}`],
    ["POST", `${p}/encounters/${fake}/restore`],
    ["GET", `${p}/observations`],
    ["POST", `${p}/observations`],
    ["PATCH", `${p}/observations/${fake}`],
    ["DELETE", `${p}/observations/${fake}`],
    ["GET", `${p}/export/fhir`],
  ] as const) {
    eq((await call(m, path, { auth: null, body: m === "GET" || m === "DELETE" ? undefined : {} })).status, 401, `${m} ${path.replace(fake, ":id").replace(fake, ":x")}`);
  }
});

await step("make a made-up patient", async () => {
  const res = await call("POST", "/api/patient", {
    body: { firstName: FIRST, lastName: LAST, dob: "1979-06-21", gender: "Female", city: "Sampletown", country: "Exampleland", language: "Arabic", phone: "+100****0000", email: "made-up@example.org" },
  });
  expect(res.status === 201, `create patient answered ${res.status}`);
  patientId = res.json.patient.id;
});

await step("in-person visit through the route; the same client id again gives the same visit", async () => {
  const id = randomUUID();
  const body = { id, class: "AMB", status: "finished", startAt: ambStart.toISOString(), endAt: ambEnd.toISOString(), reasonText: "Made-up cough and fever" };
  const c1 = await call("POST", pt("/encounters"), { auth: doctorToken, body });
  expect(c1.status === 201, `POST encounter answered ${c1.status} ${canon(c1.json?.details ?? c1.json?.error ?? "")}`);
  eq([c1.json.encounter.id, c1.json.encounter.class, c1.json.encounter.status], [id, "AMB", "finished"], "visit");
  const c2 = await call("POST", pt("/encounters"), { auth: doctorToken, body: { ...body, class: "VR" } });
  eq([c2.json?.encounter?.id, c2.json?.encounter?.class], [id, "AMB"], "retry with the same id");
  eq((await call("POST", pt("/encounters"), { auth: doctorToken, body: { class: "XX", startAt: ambStart.toISOString() } })).status, 400, "an unknown class");
  visit.amb = id;
});

await step("vitals by the US-units clinician (°F, in, lb, BP as one reading) and labs: stored as entered", async () => {
  const v = need(visit.amb, "the in-person visit");
  const mk = (key: string, extra: Record<string, unknown>) => {
    obs[key] = randomUUID();
    return { id: obs[key], encounterId: v, category: "vital_signs", codeSystem: LOINC, effectiveAt: ambAt, ...extra };
  };
  const res = await call("POST", pt("/observations"), {
    auth: doctorToken,
    body: {
      localDate,
      utcOffsetMinutes,
      items: [
        mk("bp", { code: "85354-9", text: "Blood pressure", components: [{ code: "8480-6", value: 132, unit: "mm[Hg]" }, { code: "8462-4", value: 84, unit: "mm[Hg]" }] }),
        mk("temp", { code: "8310-5", text: "Temperature", valueNum: 100.4, unit: "[degF]" }),
        mk("height", { code: "8302-2", text: "Height", valueNum: 64.5, unit: "[in_i]" }),
        mk("weight", { code: "29463-7", text: "Weight", valueNum: 151, unit: "[lb_av]" }),
        mk("pulse", { code: "8867-4", text: "Pulse", valueNum: 76, unit: "/min" }),
        mk("hba1c", { category: "laboratory", code: "4548-4", text: "HbA1c", valueNum: 5.6, unit: "%" }),
        mk("ua", { category: "laboratory", code: "24356-8", text: "Urinalysis", valueText: "Made-up: normal" }),
      ],
    },
  });
  expect(res.status === 201, `POST observations answered ${res.status} ${canon(res.json?.details ?? res.json?.error ?? "")}`);
  eq(res.json.observations.length, 7, "rows");
  eq(res.json.encounters.map((e: any) => e.id), [v], "visit used");
  const byId = new Map<string, any>(res.json.observations.map((o: any) => [o.id, o]));
  eq([byId.get(obs.temp).valueNum, byId.get(obs.temp).unit], [100.4, "[degF]"], "temperature as entered (°F, not converted)");
  eq([byId.get(obs.height).unit, byId.get(obs.weight).unit], ["[in_i]", "[lb_av]"], "height and weight units as entered");
  eq(byId.get(obs.bp).components.map((c: any) => c.value), [132, 84], "blood pressure components");
  await dbCheck("observation rows in the database", async (s) => {
    const r = await s`SELECT code, value_num::text AS v, unit FROM patient_observations WHERE encounter_id = ${v} AND code = '8310-5'`;
    eq(r.map((x: any) => [x.v, x.unit]), [["100.4", "[degF]"]], "stored temperature");
  });
});

await step("a vital without a visit goes into the day's visit (a new in-person one), a second into the same", async () => {
  obs.resp = randomUUID();
  const first = await call("POST", pt("/observations"), {
    auth: doctorToken,
    body: { localDate, utcOffsetMinutes, items: [{ id: obs.resp, category: "vital_signs", codeSystem: LOINC, code: "9279-1", text: "Respiration", valueNum: 16, unit: "/min", effectiveAt: new Date().toISOString() }] },
  });
  expect(first.status === 201, `POST answered ${first.status} ${canon(first.json?.details ?? first.json?.error ?? "")}`);
  const made = first.json.encounters[0];
  eq([made?.class, made?.status, made?.id !== visit.amb], ["AMB", "in_progress", true], "the day's visit made for it");
  visit.today = made.id;
  obs.spo2Today = randomUUID();
  const second = await call("POST", pt("/observations"), {
    auth: doctorToken,
    body: { localDate, utcOffsetMinutes, items: [{ id: obs.spo2Today, category: "vital_signs", codeSystem: LOINC, code: "59408-5", text: "SpO2", valueNum: 97, unit: "%", effectiveAt: new Date().toISOString() }] },
  });
  eq(second.json?.encounters?.map((e: any) => e.id), [visit.today], "the second vital's visit");
});

await step("remove the day's visit and undo it: its vitals go and come back; another non-admin gets 403", async () => {
  const v = need(visit.today, "the day's visit");
  const rm = await call("PATCH", pt(`/encounters/${v}`), { auth: doctorToken, body: { status: "entered_in_error" } });
  eq(rm.status, 200, "remove");
  const list = await call("GET", pt("/encounters"), { auth: doctorToken });
  expect(!list.json.encounters.some((e: any) => e.id === v), "the removed visit is left out of the list");
  const all = await call("GET", pt("/encounters?all=1"), { auth: doctorToken });
  const removed = all.json.encounters.find((e: any) => e.id === v);
  eq([removed?.status, !!removed?.removedAt], ["entered_in_error", true], "the removed visit with all=1");
  const vitalsGone = await call("GET", pt(`/observations?encounter=${v}`), { auth: doctorToken });
  eq(vitalsGone.json.observations.length, 0, "its vitals while removed");
  if (otherToken) eq((await call("POST", pt(`/encounters/${v}/restore`), { auth: otherToken })).status, 403, "undo by someone else");
  const back = await call("POST", pt(`/encounters/${v}/restore`), { auth: doctorToken });
  eq(back.status, 200, "undo");
  eq([back.json.encounter.status, back.json.observations.length], ["in_progress", 2], "visit and vitals back");
  const again = await call("POST", pt(`/encounters/${v}/restore`), { auth: doctorToken });
  eq([again.status, again.json?.encounter?.status], [200, "in_progress"], "a second undo leaves it as it is");
});

await step("a call's visit: start → planned video visit; signed webhook joins → in progress; room finished → finished", async () => {
  const st = await call("POST", "/api/video-call/start", { auth: doctorToken, body: { patientId } });
  if (st.status !== 200 && (!LK_KEY || !LK_SECRET)) {
    // A server without LiveKit (the test install) can't start calls: the video visit is made
    // through the visit route instead, so the rest of the run still has one.
    console.log(`      (call start answered ${st.status} "${st.json?.error ?? ""}": no LiveKit here; the video visit is made through the visit route)`);
    const v = await call("POST", pt("/encounters"), {
      auth: doctorToken,
      body: { id: randomUUID(), class: "VR", status: "finished", startAt: new Date(Date.now() - 5 * 60_000).toISOString(), endAt: new Date().toISOString() },
    });
    eq(v.status, 201, "video visit through the visit route");
    visit.call = v.json.encounter.id;
    callFinishedBy = "visit route (no LiveKit on this server)";
    return;
  }
  expect(st.status === 200 && st.json?.sessionId, `call start answered ${st.status} ${st.json?.error ?? ""}`);
  callSession = st.json.sessionId;
  callRoom = st.json.roomName;
  const visitOf = async () => (await call("GET", pt("/encounters"), { auth: doctorToken })).json.encounters.find((e: any) => e.videoCallSessionId === callSession);
  const planned = await visitOf();
  eq([planned?.class, planned?.status, planned?.source], ["VR", "planned", "video_call"], "visit when the call starts");
  visit.call = planned.id;
  const unsigned = await fetch(`${BASE_URL}/api/video-call/webhook`, { method: "POST", body: "{}" });
  await unsigned.text();
  eq(unsigned.status, 401, "unsigned webhook");
  if (!LK_KEY || !LK_SECRET) {
    console.log("      (no LIVEKIT_API_KEY/SECRET: the visit is finished through the visit route instead of the webhook)");
    const fin = await call("PATCH", pt(`/encounters/${visit.call}`), { auth: doctorToken, body: { status: "finished", endAt: new Date().toISOString() } });
    eq(fin.status, 200, "finish the call's visit");
    callFinishedBy = "visit route";
    return;
  }
  eq(await webhook({ event: "participant_joined", room: { name: callRoom }, participant: { identity: `staff-${doctorId}` } }), 200, "staff joins");
  eq(await webhook({ event: "participant_joined", room: { name: callRoom }, participant: { identity: `patient-${patientId}` } }), 200, "patient joins");
  eq((await visitOf())?.status, "in_progress", "visit after the joins");
  eq(await webhook({ event: "room_finished", room: { name: callRoom } }), 200, "room finished");
  const fin = await visitOf();
  eq([fin?.status, !!fin?.endAt], ["finished", true], "visit after the call");
  callFinishedBy = "webhook";
  await dbCheck("the call completed", async (s) => {
    const [c] = await s`SELECT status FROM video_call_sessions WHERE id = ${callSession}`;
    eq(c?.status, "completed", "call status");
  });
});

await step("the call's transcript (the phone's note upload) is tied to the call's visit; SpO2 in that visit", async () => {
  const v = need(visit.call, "the call's visit");
  transcriptId = randomUUID();
  const tn = await call("PATCH", pt("/notes/doctor-notes"), {
    auth: doctorToken,
    body: {
      noteId: transcriptId,
      noteType: "patient_call",
      email: DOCTOR,
      draft: false,
      ...(callSession ? {} : { encounterId: v }),
      content: {
        ...(callSession ? { videoCallSessionId: callSession } : {}),
        callStartedAt: new Date().toISOString(), durationSeconds: 120, mode: "post_call", doctorLocale: "en-US", patientLocale: "ar-JO",
        languageSupported: true, engine: "made-up engine", droppedFrames: 0,
        segments: [
          { speaker: "doctor", text: "Made-up: how is the cough today?", startMs: 0 },
          { speaker: "patient", text: "Made-up: better, no fever since yesterday.", startMs: 3800 },
        ],
      },
    },
  });
  expect(tn.status === 201 || tn.status === 200, `transcript upload answered ${tn.status} ${tn.json?.error ?? ""}`);
  obs.spo2Call = randomUUID();
  const o = await call("POST", pt("/observations"), {
    auth: doctorToken,
    body: { items: [{ id: obs.spo2Call, encounterId: v, category: "vital_signs", codeSystem: LOINC, code: "59408-5", text: "SpO2", valueNum: 98, unit: "%", effectiveAt: new Date().toISOString() }] },
  });
  eq(o.status, 201, "SpO2 in the call's visit");
  const list = await call("GET", pt("/encounters"), { auth: doctorToken });
  const callVisit = list.json.encounters.find((e: any) => e.id === v);
  expect(callVisit?.noteIds?.includes(transcriptId), "the visit lists the transcript");
});

await step("a 2-line prescription and a note, both tied to the in-person visit; the patient link opens", async () => {
  const v = need(visit.amb, "the in-person visit");
  const rx = await call("POST", pt("/medications/rx-order"), {
    auth: doctorToken,
    body: {
      doctorSpecialty: "General Medicine", prescribingDr: "Dr Made-up Example", drEmail: DOCTOR, drId: doctorId,
      validTill: new Date(Date.now() + 14 * 86_400_000).toISOString(), city: "Sampletown", encounterId: v,
      prescriptions: [
        { diagnosis: "Made-up bronchitis", medication: "Made-up amoxicillin 500 mg", dosage: "1 capsule", frequency: "three times a day" },
        { diagnosis: "Made-up fever", medication: "Made-up paracetamol 500 mg", dosage: "1 tablet", frequency: "every 6 hours as needed" },
      ],
    },
  });
  expect(rx.status === 201, `rx-order answered ${rx.status} ${rx.json?.error ?? ""}`);
  rxOrderId = rx.json.rxOrder.id;
  rxLink = String(rx.json.rxOrder.patientRxUrl ?? "").split("/").pop() ?? "";
  eq([rx.json.rxOrder.encounterId, rx.json.rxOrder.prescriptions.length], [v, 2], "order");
  await dbCheck("two item rows in order", async (s) => {
    const r = await s`SELECT position, medication_text FROM rx_order_items WHERE rx_order_id = ${rxOrderId} ORDER BY position`;
    eq(r.map((x: any) => [x.position, x.medication_text]), [[0, "Made-up amoxicillin 500 mg"], [1, "Made-up paracetamol 500 mg"]], "rx_order_items");
  });
  if (rxLink) {
    const page = await fetch(`${BASE_URL}/rx-order/patient/${rxLink}`);
    await page.text();
    eq(page.status, 200, "patient link page");
  }
  const n = await call("POST", pt("/notes/doctor-notes"), {
    auth: doctorToken,
    body: {
      noteType: "subjective", draft: false, email: DOCTOR, authorName: "Dr Made-up Example", authorID: doctorId, encounterId: v,
      content: { subjective: "Made-up: cough for 5 days, fever.", objective: "Made-up: T 100.4 °F, chest clear.", assessment: "Made-up: viral bronchitis.", plan: "Made-up: fluids, paracetamol, review if worse." },
    },
  });
  expect(n.status === 201, `note answered ${n.status} ${n.json?.error ?? ""}`);
  noteId = n.json.id;
  eq(n.json.encounterId, v, "note's visit");
  const list = await call("GET", pt("/encounters"), { auth: doctorToken });
  const amb = list.json.encounters.find((e: any) => e.id === v);
  eq([amb?.observationCount, amb?.noteIds?.includes(noteId)], [7, true], "in-person visit summary (7 vitals and labs, the note)");
  eq(list.json.encounters.length, 3, "visits on the chart");
});

const SOURCE: { visits: any[]; observations: any[] } = { visits: [], observations: [] };

await step("export the chart (FHIR): 3 Encounters, vitals in °F as entered, BMI, labs, 2 prescription lines, notes in their visits", async () => {
  const res = await call("GET", pt("/export/fhir"));
  eq(res.status, 200, "export status");
  bundleText = res.text;
  const entries = (res.json.entry ?? []).map((e: any) => e.resource);
  const of = (t: string) => entries.filter((r: any) => r.resourceType === t);
  const encs = of("Encounter");
  eq(encs.map((e: any) => e.class?.code).sort(), ["AMB", "AMB", "VR"], "Encounter classes");
  const o = of("Observation");
  const temp = o.find((x: any) => x.code?.coding?.some((c: any) => c.code === "8310-5"));
  eq([temp?.valueQuantity?.value, temp?.valueQuantity?.code], [100.4, "[degF]"], "temperature as entered");
  expect(temp?.encounter?.reference?.endsWith(visit.amb), "temperature names its visit");
  const bp = o.find((x: any) => x.code?.coding?.some((c: any) => c.code === "85354-9"));
  eq((bp?.component ?? []).map((c: any) => [c.code?.coding?.[0]?.code, c.valueQuantity?.value]), [["8480-6", 132], ["8462-4", 84]], "blood pressure components");
  const bmi = o.filter((x: any) => x.code?.coding?.some((c: any) => c.code === "39156-5"));
  eq(bmi.length, 1, "one BMI (the visit with height and weight)");
  console.log(`      BMI ${bmi[0]?.valueQuantity?.value} ${bmi[0]?.valueQuantity?.code} (64.5 in, 151 lb)`);
  eq(o.filter((x: any) => x.category?.some((c: any) => c.coding?.some((cc: any) => cc.code === "laboratory"))).length, 2, "lab Observations");
  eq(o.length, 11, "Observations (8 vitals + 2 labs + BMI)");
  const rx = of("MedicationRequest");
  eq(rx.length, 2, "prescription lines");
  expect(rx.every((m: any) => m.encounter?.reference?.endsWith(visit.amb)), "prescription lines name the in-person visit");
  const docs = of("DocumentReference");
  const docVisit = (id: string) => docs.find((d: any) => d.id === id)?.context?.encounter?.[0]?.reference ?? "";
  expect(docVisit(noteId).endsWith(visit.amb), "the note names the in-person visit");
  expect(docVisit(transcriptId).endsWith(visit.call), "the transcript names the call's visit");
  SOURCE.visits = (await call("GET", pt("/encounters"), { auth: doctorToken })).json.encounters;
  SOURCE.observations = (await call("GET", pt("/observations"), { auth: doctorToken })).json.observations;
  console.log(`      ${entries.length} resources, ${(bundleText.length / 1024).toFixed(1)} KB`);
});

await step("import the exported chart into an empty server's database: visits, vitals, labs, notes match; again adds nothing; undo", async () => {
  if (!FRESH_URL) {
    console.log("      (skipped: E2E_FRESH_DATABASE_URL not set)");
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), "phase4-e2e-"));
  try {
    const file = join(dir, "chart.json");
    writeFileSync(file, need(bundleText, "the export"));
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--import-into", file], {
      cwd: WEB,
      env: { ...process.env, DATABASE_URL: FRESH_URL, NODE_ENV: "development" },
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    const line = (child.stdout ?? "").split("\n").find((l) => l.startsWith("RESULT "));
    expect(line, `the import process gave no result (exit ${child.status}): ${(child.stderr ?? "").trim().split("\n").slice(-3).join(" | ")}`);
    const r = JSON.parse(line.slice(7));
    console.log(`      first import: new ${canon(r.first)}; skipped ${canon(r.skipped)}`);
    eq(r.first.Patient, 1, "new patients");
    eq([r.first.Encounter, r.first.Observation, r.first.DocumentReference, r.first.MedicationRequest], [3, 10, 1, 2], "new visits, vitals+labs (BMI computed there), notes (the transcript is never imported), prescription lines (as medicines, Q78)");
    expect(String(r.skipped.DocumentReference ?? "").includes("transcript:1"), "the call transcript skipped as a transcript");
    eq(r.failed, 0, "failed rows");
    // Visits: class, start, end, reason.
    const key = (v: any) => `${v.class}|${Date.parse(v.startAt)}|${v.reasonText ?? ""}`;
    eq(r.visits.map(key).sort(), SOURCE.visits.map(key).sort(), "visits (class, start, reason)");
    // Observations: code, value, unit, text value, components, time, and which visit (by its start).
    const startOf = new Map<string, number>(SOURCE.visits.map((v: any) => [v.id, Date.parse(v.startAt)]));
    const okey = (o: any, start: number | null) =>
      canon([o.category, o.code, o.valueNum ?? null, o.unit ?? null, o.valueText ?? null, (o.components ?? []).map((c: any) => [c.code, c.value, c.unit]), Date.parse(o.effectiveAt), start]);
    eq(r.observations.map((o: any) => okey(o, o.visitStart)).sort(), SOURCE.observations.map((o: any) => okey(o, startOf.get(o.encounterId) ?? null)).sort(), "observations");
    eq(r.notes.map((n: any) => [n.noteType, n.draft, n.visitStart]), [["blank", false, startOf.get(visit.amb)]], "the SOAP note becomes a finished note in its visit (Q79)");
    eq(r.medicines.sort(), ["Made-up amoxicillin 500 mg", "Made-up paracetamol 500 mg"], "prescription lines as medicines");
    eq([r.second.new, r.second.Encounter, r.second.Observation], [0, 3, 10], "re-import: nothing new, visits and vitals matched");
    eq(r.unchangedByReimport, true, "database unchanged by the re-import");
    eq([r.undo.Patient, r.undo.Encounter, r.undo.Observation, r.undo.kept], [1, 3, 10, 0], "undo removed the patient, visits, vitals");
    eq(r.backToBefore, true, "database back to before the import");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- connection ----------

const OWN_CA = LOCAL_OPENEMR && existsSync(TLS_CERT) ? readFileSync(TLS_CERT, "utf8") : null;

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

await step("connection: reuse a working one, else connect, enable the clients, sign in for sending", async () => {
  let view = (await call("GET", CONN)).json?.connection;
  if (view && view.baseUrl !== `${BASE}/apis/default/fhir`) {
    eq((await call("DELETE", CONN)).status, 204, "remove a connection to another server");
    view = null;
  }
  if (view) {
    const test = await call("POST", `${CONN}/test`, { body: { what: "pull" } });
    if (test.json?.ok !== true) {
      // OpenEMR was reset since (its clients are gone): start over, links included.
      console.log(`      the old connection fails ("${test.json?.message ?? ""}"): connecting again`);
      for (const j of (await call("GET", `${JOBS}?limit=100`)).json?.jobs ?? []) {
        if (j.kind === "pull" && ["queued", "running", "awaiting_confirmation"].includes(j.status)) await call("POST", `${JOBS}/${j.id}/cancel`);
      }
      eq((await call("DELETE", CONN)).status, 204, "disconnect");
      await dbCheck("links to the reset OpenEMR deleted", async (s) => {
        const sys = `${BASE}/apis/default/fhir`;
        await s`DELETE FROM external_identifiers WHERE system = ${sys} OR system LIKE ${`${sys}#%`}`;
      });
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
  const sendTest = await call("POST", `${CONN}/test`, { body: { what: "send" } });
  if (sendTest.json?.ok !== true) {
    await signIn();
    const again = await call("POST", `${CONN}/test`, { body: { what: "send" } });
    expect(again.json?.ok === true, `send test after signing in: ${again.json?.message}`);
    console.log("      signed in for sending");
  }
  connectionOk = true;
});

async function send(): Promise<JobView> {
  return exchange(async () => {
    const res = await call("POST", `${CONN}/send`, { body: { selection: { patientIds: [need(patientId, "the patient")] } } });
    expect(res.status === 201, `send answered ${res.status} ${res.json?.error ?? ""}`);
    return stepUntil(res.json.job.id, ["done"]);
  });
}

await step("readiness: the patient is ready", async () => {
  expect(connectionOk, "needs the connection");
  const res = await call("POST", `${CONN}/readiness`, { body: { patientIds: [patientId] } });
  eq(res.status, 200, "readiness status");
  const row = res.json.rows.find((r: any) => r.patientId === patientId);
  expect(row?.ready === true, `not ready: ${(row?.reasons ?? []).join("; ")}`);
});

await step("send: 3 visits, 8 vitals (no BMI), 2 prescription lines, 2 notes and the labs document in OpenEMR, in their visits", async () => {
  expect(connectionOk, "needs the connection");
  const job = await send();
  const t = tally(itemsOf(job));
  console.log(`      outcomes ${canon(t)}`);
  for (const i of itemsOf(job).filter((x) => ["refused", "failed"].includes(x.outcome))) console.log(`      ${i.kind} ${i.outcome}: ${i.reason}`);
  eq(
    [t["patient:created"], t["visit:created"], t["vital_sign:created"], t["prescription:created"], t["note:created"], t["lab_results:created"]],
    [1, 3, 8, 2, 2, 1],
    "created",
  );
  eq(itemsOf(job).filter((x) => ["refused", "failed"].includes(x.outcome)).length, 0, "refused or failed");
  externalId = need(job.report.send[0]?.externalId, "the OpenEMR id");
  oePid = oePidOf(externalId);
  const s = oeState(oePid);
  afterFirstSend = s;
  console.log(`      OpenEMR pid ${oePid}: ${canon(oeCounts(s))}`);
  eq(s.visits.map((v) => v.cls).sort(), ["AMB", "AMB", "VR"], "OpenEMR visit classes");
  const amb = s.visits.find((v) => v.date.startsWith(ambStart.toISOString().slice(0, 10)));
  expect(amb, `the in-person visit on ${ambStart.toISOString().slice(0, 10)} (${s.visits.map((v) => v.date).join(", ")})`);
  expect(amb.date.startsWith(ambStart.toISOString().slice(0, 16).replace("T", " ")), `in-person visit time ${amb.date}`);
  expect(amb.reason.startsWith("Made-up cough and fever") && /recorded in Firstline by/.test(amb.reason), `visit reason "${amb.reason}"`);
  const callEid = s.visits.find((v) => v.cls === "VR")!.eid;
  const todayEid = s.visits.find((v) => v.cls === "AMB" && v.eid !== amb.eid)!.eid;
  const vAmb = s.vitals.filter((v) => v.eid === amb.eid);
  eq(vAmb.length, 1, "one vitals form in the in-person visit (same time)");
  eq([vAmb[0].bps, vAmb[0].bpd, vAmb[0].temp, vAmb[0].height, vAmb[0].weight, vAmb[0].pulse], ["132", "84", 100.4, 64.5, 151, 76], "in-person vitals (°F, in, lb as entered)");
  eq(vAmb[0].bmi, 0, "no BMI sent");
  expect(s.vitals.some((v) => v.eid === callEid && v.spo2 === 98), "SpO2 98 in the call's visit");
  expect(s.vitals.some((v) => v.eid === todayEid && v.resp === 16) && s.vitals.some((v) => v.eid === todayEid && v.spo2 === 97), "respiration and SpO2 in the day's visit");
  const labs = s.documents.filter((d) => d.name.startsWith("Firstline labs "));
  eq(labs.map((d) => d.eid), [amb.eid], "one labs document, in the in-person visit");
  expect(s.documents.some((d) => d.name.startsWith("Firstline soap ") && d.eid === amb.eid), "the note in the in-person visit");
  expect(s.documents.some((d) => d.name.startsWith("Firstline transcript ") && d.eid === callEid), "the transcript in the call's visit");
  eq(s.documents.length, 3, "documents (note, transcript, labs)");
  eq(s.prescriptions.map((p) => [p.drug, p.eid, p.category]), [["Made-up amoxicillin 500 mg", amb.eid, "community"], ["Made-up paracetamol 500 mg", amb.eid, "community"]], "prescriptions in the in-person visit");
  // Q109: through OpenEMR's prescription API, so its Prescriptions card shows the dose (V29).
  eq(s.prescriptions.map((p) => [p.dosage, p.active]), [["1 capsule, three times a day", "1"], ["1 tablet, every 6 hours as needed", "1"]], "dose and frequency in OpenEMR's dose column");
  expect([...s.documents.map((d) => d.name)].every((n) => !n.includes(FIRST) && !n.includes("Zzp4g")), "file names carry no patient name");
});

await step("send again: nothing created or updated, nothing new in OpenEMR", async () => {
  const before = need(afterFirstSend, "the first send");
  const job = await send();
  console.log(`      outcomes ${canon(tally(itemsOf(job)))}`);
  eq(changed(job).length, 0, "created or updated items");
  eq(oeCounts(oeState(oePid)), oeCounts(before), "OpenEMR counts");
});

await step("change a prescription's frequency (Q109): the old one stopped in OpenEMR, one new with the new dose; then quiet", async () => {
  const before = need(afterFirstSend, "the first send");
  const p = await call("PATCH", pt("/medications/rx-order"), {
    auth: doctorToken,
    body: {
      uuid: need(rxLink, "the prescription's link"),
      updatedRxOrder: {
        prescriptions: [
          { diagnosis: "Made-up bronchitis", medication: "Made-up amoxicillin 500 mg", dosage: "1 capsule", frequency: "twice a day" },
          { diagnosis: "Made-up fever", medication: "Made-up paracetamol 500 mg", dosage: "1 tablet", frequency: "every 6 hours as needed" },
        ],
      },
    },
  });
  eq(p.status, 200, "edit");
  const job = await send();
  console.log(`      outcomes ${canon(tally(itemsOf(job)))}`);
  // The whole order is saved again, so both lines are sent; only the changed one is replaced.
  const rxChanged = changed(job).filter((i) => i.kind === "prescription");
  eq(rxChanged.map((i) => i.outcome), ["updated", "updated"], "prescription lines updated");
  eq(rxChanged.filter((i) => /stopped/.test(i.reason ?? "")).length, 1, "lines replaced (old one stopped)");
  const s = oeState(oePid);
  eq(s.prescriptions.length, before.prescriptions.length + 1, "OpenEMR prescriptions (one stopped, one new)");
  const amox = s.prescriptions.filter((x) => x.drug === "Made-up amoxicillin 500 mg");
  eq(amox.map((x) => [x.active, x.dosage]), [["0", "1 capsule, three times a day"], ["1", "1 capsule, twice a day"]], "amoxicillin: old stopped, new active");
  eq(s.prescriptions.filter((x) => x.active === "1").length, 2, "active prescriptions");
  eq(changed(await send()).length, 0, "the next send");
  eq(oeCounts(oeState(oePid)), oeCounts(s), "OpenEMR counts after the next send");
  afterFirstSend = s;
});

await step("change the temperature (99.1 °F): updated in place in OpenEMR, no second form", async () => {
  const before = need(afterFirstSend, "the first send");
  const p = await call("PATCH", pt(`/observations/${obs.temp}`), { auth: doctorToken, body: { valueNum: 99.1 } });
  eq([p.status, p.json?.observation?.status], [200, "amended"], "edit");
  const job = await send();
  console.log(`      outcomes ${canon(tally(itemsOf(job)))}`);
  eq(changed(job).map((i) => [i.kind, i.localId, i.outcome]), [["vital_sign", obs.temp, "updated"]], "only the temperature updated");
  const s = oeState(oePid);
  eq(oeCounts(s), oeCounts(before), "OpenEMR counts");
  const amb = s.visits.find((v) => v.date.startsWith(ambStart.toISOString().slice(0, 10)))!;
  eq(s.vitals.find((v) => v.eid === amb.eid)?.temp, 99.1, "temperature in OpenEMR");
});

await step("remove the weight: reported \"can't be removed in OpenEMR\", it stays there; the next send is quiet", async () => {
  const d = await call("DELETE", pt(`/observations/${obs.weight}`), { auth: doctorToken });
  eq([d.status, d.json?.observation?.status], [200, "entered_in_error"], "remove");
  const job = await send();
  const w = itemsOf(job).find((i) => i.localId === obs.weight);
  console.log(`      weight: ${w?.outcome} "${w?.reason ?? ""}"`);
  eq(w?.outcome, "not_sent", "outcome");
  expect(/can't remove/i.test(w?.reason ?? ""), "the reason says OpenEMR can't remove it");
  eq(changed(job).length, 0, "created or updated items");
  const s = oeState(oePid);
  const amb = s.visits.find((v) => v.date.startsWith(ambStart.toISOString().slice(0, 10)))!;
  eq(s.vitals.find((v) => v.eid === amb.eid)?.weight, 151, "weight still in OpenEMR");
  eq(changed(await send()).length, 0, "the next send");
});

await step("remove the temperature, undo it (Q108): written over the same vital in OpenEMR, nothing new", async () => {
  const before = oeState(oePid);
  const d = await call("DELETE", pt(`/observations/${obs.temp}`), { auth: doctorToken });
  eq([d.status, d.json?.observation?.status, typeof d.json?.observation?.removedAt], [200, "entered_in_error", "string"], "remove");
  const removed = await send();
  eq(itemsOf(removed).find((i) => i.localId === obs.temp)?.outcome, "not_sent", "while removed");
  const back = await call("POST", pt(`/observations/${obs.temp}/restore`), { auth: doctorToken });
  eq([back.status, back.json?.observation?.status], [200, "amended"], "undo");
  eq((await call("POST", pt(`/observations/${obs.temp}/restore`), { auth: doctorToken })).status, 409, "undo again");
  const job = await send();
  console.log(`      after the undo: ${canon(tally(itemsOf(job)))}`);
  eq(changed(job).map((i) => [i.kind, i.localId, i.outcome]), [["vital_sign", obs.temp, "updated"]], "only the temperature updated");
  const s = oeState(oePid);
  eq(oeCounts(s), oeCounts(before), "OpenEMR counts");
  const amb = s.visits.find((v) => v.date.startsWith(ambStart.toISOString().slice(0, 10)))!;
  eq(s.vitals.find((v) => v.eid === amb.eid)?.temp, 99.1, "temperature in OpenEMR");
  eq(changed(await send()).length, 0, "the next send");
});

await step("remove a sent visit: renamed in OpenEMR, not deleted; undo it: renamed back, still one record", async () => {
  const before = need(afterFirstSend, "the first send");
  const v = need(visit.today, "the day's visit");
  eq((await call("PATCH", pt(`/encounters/${v}`), { auth: doctorToken, body: { status: "entered_in_error" } })).status, 200, "remove");
  const job = await send();
  console.log(`      after removing: ${canon(tally(itemsOf(job)))}`);
  eq(itemsOf(job).find((i) => i.localId === v)?.outcome, "updated", "visit outcome");
  let s = oeState(oePid);
  eq(oeCounts(s), oeCounts(before), "OpenEMR counts after the removal");
  const renamed = s.visits.find((x) => x.reason.startsWith("Removed in Firstline (entered in error): "));
  expect(renamed && renamed.cls === "AMB", `a visit renamed (reasons: ${s.visits.map((x) => x.reason.slice(0, 40)).join(" | ")})`);
  const back = await call("POST", pt(`/encounters/${v}/restore`), { auth: doctorToken });
  eq(back.status, 200, "undo");
  const job2 = await send();
  console.log(`      after the undo: ${canon(tally(itemsOf(job2)))}`);
  eq(itemsOf(job2).filter((i) => i.outcome === "created").length, 0, "created items");
  eq(itemsOf(job2).find((i) => i.localId === v)?.outcome, "updated", "visit outcome after the undo");
  s = oeState(oePid);
  eq(oeCounts(s), oeCounts(before), "OpenEMR counts after the undo");
  const same = s.visits.find((x) => x.eid === renamed!.eid);
  expect(same && !same.reason.startsWith("Removed in Firstline"), `the same visit, renamed back ("${same?.reason ?? ""}")`);
  eq(changed(await send()).length, 0, "the next send");
});

async function myRows() {
  const enc = (await call("GET", pt("/encounters?all=1"), { auth: doctorToken })).json?.encounters ?? [];
  const o = (await call("GET", pt("/observations"), { auth: doctorToken })).json?.observations ?? [];
  const li = (await call("GET", pt("/list-items"), { auth: doctorToken })).json?.items ?? [];
  const out: Record<string, number> = { visits: enc.length, observations: o.length, listItems: li.length };
  if (sql) {
    const [r] = await sql`SELECT (SELECT count(*) FROM notes WHERE patient_id = ${patientId})::int AS notes,
      (SELECT count(*) FROM rx_order_items WHERE patient_id = ${patientId})::int AS rx_items,
      (SELECT count(*) FROM patients WHERE last_name = ${LAST})::int AS copies`;
    Object.assign(out, r);
  }
  return out;
}

await step("pull back: the sent patient matched, its visits, vitals, notes and prescriptions not duplicated", async () => {
  expect(externalId, "needs the send");
  for (const j of (await call("GET", `${JOBS}?limit=100`)).json?.jobs ?? []) {
    if (j.kind === "pull" && j.status === "awaiting_confirmation") await call("POST", `${JOBS}/${j.id}/cancel`);
  }
  const before = await myRows();
  const done = await exchange(async () => {
    const created = await call("POST", `${CONN}/pull`, { body: {} });
    expect(created.status === 201, `pull answered ${created.status} ${created.json?.error ?? ""}`);
    const id = created.json.job.id as string;
    pullJobs.push(id);
    const planned = await stepUntil(id, ["awaiting_confirmation", "done"]);
    const by = planned.report?.byType ?? {};
    const brief = Object.fromEntries(Object.entries(by).map(([t, v]: [string, any]) => [t, `${v.new}/${v.matched}/${(v.skipped ?? []).map((x: any) => `${x.code}:${x.count}`).join(",")}`]));
    console.log(`      preview new/matched/skipped ${canon(brief)}`);
    if (planned.status === "done") return planned;
    eq((await call("POST", `${JOBS}/${id}/confirm`, { body: {} })).status, 200, "confirm");
    return stepUntil(id, ["done"]);
  });
  console.log(`      applied: ${canon(done.counts ?? {})}`);
  const after = await myRows();
  if (after.observations !== before.observations) {
    const o = (await call("GET", pt("/observations"), { auth: doctorToken })).json?.observations ?? [];
    const extra = o.filter((x: any) => x.source === "import").map((x: any) => `${x.code} ${x.valueNum ?? x.valueText ?? ""}`);
    console.log(`      observations the pull added to the sent patient: ${extra.join(", ")}`);
  }
  eq(after, before, "the sent patient's rows after the pull");
  await dbCheck("the patient's link is the send's, not the pull's", async (s) => {
    const r = await s`SELECT j.kind FROM external_identifiers e JOIN fhir_jobs j ON j.id = e.created_by_job_id WHERE e.local_id = ${patientId} AND e.resource_type = 'Patient'`;
    expect(r.length >= 1 && r.every((x: any) => x.kind === "send"), `links: ${r.map((x: any) => x.kind).join(", ")}`);
  });
});

await step("server log: no made-up patient name while sending and pulling", async () => {
  if (!SERVER_LOG) {
    console.log("      (skipped: E2E_SERVER_LOG not set)");
    return;
  }
  const buf = readFileSync(SERVER_LOG);
  const names = [`${FIRST} ${LAST}`, LAST, ...oeDb("SELECT fname, lname FROM patient_data").flatMap(([f, l]) => [`${f} ${l}`, l])].filter((n) => n.length >= 4);
  const hits: string[] = [];
  for (const [s, e] of exchangeWindows) {
    for (const line of buf.subarray(s, e).toString("utf8").split("\n")) if (names.some((n) => line.includes(n))) hits.push(names.reduce((l, n) => l.split(n).join("<name>"), line).slice(0, 90));
  }
  console.log(`      ${exchangeWindows.reduce((n, [s, e]) => n + e - s, 0)} bytes in ${exchangeWindows.length} send/pull windows, ${names.length} names; hits ${hits.length}`);
  for (const l of [...new Set(hits)].slice(0, 5)) console.log(`        ${l}`);
  eq(hits.length, 0, "log lines with a patient name");
});

await step("clean up: undo this run's pulls, put the clinician's units back", async () => {
  let undone = 0;
  for (const id of pullJobs) {
    const u = await call("POST", `${JOBS}/${id}/undo`);
    expect(u.status === 200 || u.status === 409, `undo pull answered ${u.status} ${u.json?.error ?? ""}`);
    if (u.status === 200) {
      undone++;
      eq(u.json?.job?.report?.undo?.kept ?? [], [], "nothing kept by the undo");
    }
  }
  if (doctorId && unitsBefore) {
    eq((await call("PATCH", `/api/user-settings/${doctorId}`, { auth: doctorToken, body: { settings: { unitSystem: unitsBefore } } })).status, 200, "units back");
  }
  console.log(`      undid ${undone} pull(s); the sent patient stays in OpenEMR`);
});

// ---------- total ----------

await sql?.close();
if (skippedDbChecks.length) console.log(`\n(database checks skipped, no DATABASE_URL: ${skippedDbChecks.join("; ")})`);
console.log(`(call's visit finished by: ${callFinishedBy || "-"}; sent patient "${LAST}", OpenEMR pid ${oePid || "-"})`);
const total = timings.reduce((n, [, ms]) => n + ms, 0);
console.log(`(time: ${(total / 1000).toFixed(1)} s in steps; slowest: ${[...timings].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, ms]) => `${n.split(":")[0].slice(0, 40)} ${(ms / 1000).toFixed(1)} s`).join("; ")})`);
console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-4: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);

// ---------- the child process: import into another database ----------

async function importIntoFreshDatabase(file: string | undefined) {
  if (!file) throw new Error("usage: phase-4.ts --import-into <bundle.json>");
  const freshUrl = process.env.DATABASE_URL;
  if (!freshUrl) throw new Error("DATABASE_URL (the empty server's database) is required");
  const { db } = await import(join(WEB, "db"));
  const steps = await import(join(WEB, "lib/fhir/import/steps"));
  const { folderImportStore } = await import(join(WEB, "lib/fhir/import/store"));
  const { undoImportJob } = await import(join(WEB, "lib/fhir/import/undo"));
  const s = new SQL(freshUrl);
  const dir = mkdtempSync(join(tmpdir(), "phase4-import-"));
  const store = folderImportStore(join(dir, "bucket"));
  const ctx = { budgetMs: 60_000, now: () => new Date(), serverUrl: "http://localhost:3999" };
  const counts = async () => {
    const [c] = await s`SELECT (SELECT count(*) FROM patients)::int AS patients, (SELECT count(*) FROM patient_list_items)::int AS items,
      (SELECT count(*) FROM patient_encounters)::int AS visits, (SELECT count(*) FROM patient_observations)::int AS observations,
      (SELECT count(*) FROM notes)::int AS notes, (SELECT count(*) FROM external_identifiers)::int AS links`;
    return canon(c);
  };
  const loadJob = (id: string) => db.query.fhirJobs.findFirst({ where: (t: any, { eq: e }: any) => e(t.id, id) });
  async function runImport(name: string) {
    const key = `phase4-e2e/${name}`;
    await store.upload(key, file!, "application/json");
    const [m] = await s`SELECT id FROM missions ORDER BY created_at, id LIMIT 1`;
    const [row] = await s`INSERT INTO fhir_jobs (kind, status, file_key, file_name, options) VALUES ('import_file', 'running', ${key}, ${`phase4-e2e-${name}`}, ${JSON.stringify({ missionId: m?.id ?? null })}::jsonb) RETURNING id`;
    let job = await loadJob(row.id);
    const save = async (r: any, status?: string) => {
      const j = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));
      await s`UPDATE fhir_jobs SET cursor = ${j(r.cursor)}::jsonb, counts = ${j(r.counts ?? {})}::jsonb, report = ${j(r.report ?? job.report)}::jsonb, status = ${status ?? r.nextStatus ?? job.status} WHERE id = ${row.id}`;
      job = await loadJob(row.id);
    };
    const planned = await steps.runImportPlan(db, job, ctx, store);
    await save(planned, "applying");
    let result: any = planned;
    for (let i = 0; i < 50; i++) {
      result = await steps.runImportApply(db, job, ctx, store);
      await save(result);
      if (result.done) break;
    }
    return { id: row.id as string, report: result.report };
  }
  const newOf = (rep: any) => Object.fromEntries(Object.entries(rep.byType ?? {}).map(([t, v]: [string, any]) => [t, v.new]));
  const before = await counts();
  const first = await runImport("first.json");
  const failedRows = Object.values(first.report.byType ?? {}).reduce((n: number, t: any) => n + (t.failed?.length ?? 0), 0);
  const [link] = await s`SELECT local_id FROM external_identifiers WHERE created_by_job_id = ${first.id} AND resource_type = 'Patient' AND system NOT LIKE '%#identifier:%' LIMIT 1`;
  const pid = link?.local_id;
  const visits = await s`SELECT id, class, status, start_at, end_at, reason_text FROM patient_encounters WHERE patient_id = ${pid}`;
  const startOf = new Map<string, number>(visits.map((v: any) => [v.id, new Date(v.start_at).getTime()]));
  const observations = await s`SELECT category, code, value_num::float8 AS value_num, unit, value_text, components, effective_at, encounter_id FROM patient_observations WHERE patient_id = ${pid}`;
  const notes = await s`SELECT note_type, draft, encounter_id FROM notes WHERE patient_id = ${pid}`;
  const medicines = await s`SELECT text FROM patient_list_items WHERE patient_id = ${pid} AND kind = 'medication'`;
  const mid = await counts();
  const second = await runImport("second.json");
  const unchangedByReimport = (await counts()) === mid;
  const u2 = await undoImportJob(db, second.id);
  const u1 = await undoImportJob(db, first.id);
  void u2;
  const backToBefore = (await counts()) === before;
  await s`DELETE FROM fhir_jobs WHERE id IN (${first.id}, ${second.id})`;
  rmSync(dir, { recursive: true, force: true });
  const out = {
    first: newOf(first.report),
    skipped: Object.fromEntries(
      Object.entries(first.report.byType ?? {})
        .filter(([, v]: [string, any]) => (v.skipped ?? []).length)
        .map(([t, v]: [string, any]) => [t, v.skipped.map((x: any) => `${x.code}:${x.count}`).join(",")]),
    ),
    failed: failedRows,
    visits: visits.map((v: any) => ({ class: v.class, status: v.status, startAt: new Date(v.start_at).toISOString(), reasonText: v.reason_text })),
    observations: observations.map((o: any) => ({
      category: o.category,
      code: o.code,
      valueNum: o.value_num,
      unit: o.unit,
      valueText: o.value_text,
      components: typeof o.components === "string" ? JSON.parse(o.components) : o.components,
      effectiveAt: new Date(o.effective_at).toISOString(),
      visitStart: o.encounter_id ? (startOf.get(o.encounter_id) ?? null) : null,
    })),
    notes: notes.map((n: any) => ({ noteType: n.note_type, draft: n.draft, visitStart: n.encounter_id ? (startOf.get(n.encounter_id) ?? null) : null })),
    medicines: medicines.map((m: any) => m.text),
    second: { new: Object.values(newOf(second.report)).reduce((a: number, b: any) => a + Number(b ?? 0), 0), Encounter: second.report.byType?.Encounter?.matched ?? 0, Observation: second.report.byType?.Observation?.matched ?? 0 },
    unchangedByReimport,
    undo: { Patient: u1.removed.Patient ?? 0, Encounter: u1.removed.Encounter ?? 0, Observation: u1.removed.Observation ?? 0, kept: u1.kept.length },
    backToBefore,
  };
  console.log(`RESULT ${JSON.stringify(out)}`);
  await s.close();
}

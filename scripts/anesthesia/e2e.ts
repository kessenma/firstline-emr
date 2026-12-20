// End-to-end check of the anesthesia record's server side against a local dev server and its
// scratch database. Made-up data only. Safe to run again and again: every run makes its own
// patient and cases with new ids, and leaves the feature switched off.
//
//   cd apps/web
//   BASE_URL=http://localhost:3547 DATABASE_URL=postgres://… bun ../../scripts/anesthesia/e2e.ts
//
// What it does, in order: with the feature off, every anesthesia write is refused plainly and
// the organization profile lists no beta feature; only an admin can switch it; switched on, the
// switch records who and when and the profile lists it; a case is made in each staffing mode
// (sent twice, made once); rounds, doses, fluids, a checklist pause, a controlled-drug line,
// staff and an assessment are stored, in the shapes a web form and a phone row send; the same
// entry sent again changes nothing; a correction keeps the old entry, marked entered in error;
// an entry can't be edited or deleted; a handover and a take-over each leave one event on the
// timeline; triage reads and can't write, a doctor outside the chart gets nothing, a signed-out
// or refused account gets nothing; a signed case refuses a normal entry and a strike and takes
// an addendum; the organization's templates, drug list and choice of limit table are saved by
// an admin only; an assessment sets "Anesthesia: ready" and a correction replaces it; the
// clearance setting is saved by an admin only and, in each of its three values, decides whether
// a patient can be set to "Pre-Op / Cleared" (asked plainly with a 409, or, for a phone that
// does not ask, the status left as it was); no reply anywhere carries a suggested dose; the
// patient's export carries the record; with the feature off again every write is refused, the
// record still reads, the saved clearance setting is not applied, and
// the rest of the product answers as before. At the end it counts the rows in the database: no
// entry was removed.
//
// Settings (environment):
//   BASE_URL        the Firstline dev server.
//   DATABASE_URL    that server's database (the made-up patient, and the row counts).
//   E2E_PASSWORD    the seed accounts' password (`pnpm db:seed-demo`); default as the seed's.
//   E2E_KEEP=1      keep the run's made-up patient and cases (default: removed with the patient).
//
// Accounts (seed): amira (Triage, admin), omar (Doctor, admin), james (Doctor), huda (Triage),
// sara (Doctor, outside the chart), tom (refused account), nadia (waiting for approval).
//
// Prints one PASS/FAIL line per step and a total; exits 1 on failure.

import { SQL } from "bun";
import { randomUUID } from "node:crypto";
import { ENTRY_ROUTE_SEGMENTS } from "../../packages/shared/src/anesthesia/api";
import { ANESTHESIA_RECORD_FEATURE, FEATURE_OFF_CODE } from "../../packages/shared/src/beta-features";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3547").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL ?? "";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const KEEP = process.env.E2E_KEEP === "1";
const DOMAIN = "demo.firstline.local";

if (!DATABASE_URL) {
  console.log("FAIL  the run needs DATABASE_URL (the made-up patient and the row counts)");
  process.exit(1);
}
const sql = new SQL(DATABASE_URL);
let passed = 0;
let failed = 0;

// ---------- helpers ----------

class Check extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Check(msg);
}
function eq<T>(actual: T, expected: T, what: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Check(`${what}: expected ${e}, got ${a}`);
}
async function step(name: string, fn: () => Promise<void>) {
  const t0 = performance.now();
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name} (${((performance.now() - t0) / 1000).toFixed(1)} s): ${err instanceof Error ? err.message : String(err)}`);
  }
}

interface ApiRes {
  status: number;
  json: any;
}
/** Every reply body of an anesthesia route, kept for the "no suggested dose" check. */
const replies: string[] = [];
async function call(
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<ApiRes> {
  const headers: Record<string, string> = { ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (path.startsWith("/api/anesthesia")) replies.push(text);
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json };
}
function is(res: ApiRes, status: number, what: string, code?: string) {
  const got = `${res.status}${res.json?.code ? ` ${res.json.code}` : ""}${res.json?.error ? ` "${res.json.error}"` : ""}${res.json?.details ? ` ${JSON.stringify(res.json.details)}` : ""}`;
  expect(res.status === status, `${what}: expected ${status}, got ${got}`);
  if (code) expect(res.json?.code === code, `${what}: expected code ${code}, got ${got}`);
}

const tokens: Record<string, string> = {};
const userIds: Record<string, string> = {};
async function login(name: string): Promise<ApiRes> {
  return call("POST", "/api/auth/mobile-login", null, { email: `${name}@${DOMAIN}`, password: PASSWORD });
}

// A fixed made-up day, so times read the same on every run. Entries are sent as typed then.
const T = (clock: string) => `2026-12-10T${clock}:00.000Z`;
const run = randomUUID().slice(0, 8);
const DEVICE_A = `e2e-device-a-${run}`;
const DEVICE_B = `e2e-device-b-${run}`;
const MONITORS = {
  pulse_oximeter: { inUse: true },
  bp_cuff: { inUse: true },
  ecg: { inUse: false, reason: "None in this theatre" },
  capnography: { inUse: false, reason: "None in this theatre" },
  temperature: { inUse: false, reason: "Short case" },
};

let patientId = "";
const cases: Record<"provider" | "surgeon_led" | "local_only", string> = {
  provider: randomUUID(),
  surgeon_led: randomUUID(),
  local_only: randomUUID(),
};
const main = () => cases.provider;
const A = "/api/anesthesia";

const caseBody = (staffingMode: keyof typeof cases, over: Record<string, unknown> = {}) => ({
  id: cases[staffingMode],
  patientId,
  operation: `Made-up operation ${run} (${staffingMode})`,
  staffingMode,
  technique: staffingMode === "local_only" ? "Local infiltration" : "Spinal",
  templateKey: staffingMode === "local_only" ? "local" : "spinal",
  monitors: MONITORS,
  skippedSteps: [],
  noSeparateWatcher: staffingMode === "surgeon_led",
  createdAt: T("08:00"),
  deviceId: DEVICE_A,
  ...over,
});
const entry = (caseId: string, clock: string, over: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  caseId,
  happenedAt: T(clock),
  enteredAt: T(clock),
  deviceId: DEVICE_A,
  ...over,
});
const dose = (caseId: string, clock: string, over: Record<string, unknown> = {}) =>
  entry(caseId, clock, { drug: "Made-up drug", dose: 2, unit: "mg", route: "IV", ...over });

/** One write per anesthesia write route, for the "feature off" checks. */
function everyWrite(caseId: string, entryId: string): Array<[string, string, unknown]> {
  const writes: Array<[string, string, unknown]> = [
    ["POST", `${A}/cases`, caseBody("provider", { id: randomUUID() })],
    ["PATCH", `${A}/cases/${caseId}`, { skippedSteps: ["incision"] }],
    ["PATCH", `${A}/doses/${entryId}`, { status: "entered_in_error", struckAt: T("12:00") }],
    ["POST", `${A}/templates`, { key: `e2e_${run}`, name: "Made-up template", steps: [], drugButtons: [], reminders: [] }],
    ["POST", `${A}/drug-list`, { key: `e2e_${run}`, name: "Made-up drug", strengths: [], unit: "mg", route: "IV" }],
    ["POST", `${A}/limit-table`, { tableId: "statpearls" }],
    ["POST", `${A}/clearance-setting`, { rule: "both" }],
    ["POST", `${A}/clearance`, { patientId, cleared: true }],
  ];
  for (const segment of Object.keys(ENTRY_ROUTE_SEGMENTS)) {
    writes.push(["POST", `${A}/${segment}`, entry(caseId, "12:00")]);
  }
  return writes;
}

const profileKeys = async (): Promise<string[] | undefined> => (await call("GET", "/api/org/profile", null)).json?.betaFeatures;
const featureState = async () =>
  (await call("GET", "/api/admin/GET/beta-features", tokens.amira)).json?.features?.find((f: any) => f.key === ANESTHESIA_RECORD_FEATURE);
const setFeature = (enabled: boolean, token = tokens.amira) =>
  call("POST", "/api/admin/POST/beta-features", token, { key: ANESTHESIA_RECORD_FEATURE, enabled });
const count = async (table: string, caseId: string): Promise<number> => {
  const [r] = await sql.unsafe(`SELECT count(*)::int AS n FROM ${table} WHERE case_id = $1`, [caseId]);
  return r.n;
};
const record = async (caseId: string, token = tokens.james) => (await call("GET", `${A}/cases/${caseId}`, token)).json;

// ---------- the run ----------

await step("sign in: an admin, two doctors, a triage account and a doctor outside the chart", async () => {
  for (const name of ["amira", "omar", "james", "huda", "sara"]) {
    const res = await login(name);
    expect(res.status === 200 && res.json?.authToken, `mobile login for ${name} answered ${res.status}`);
    tokens[name] = res.json.authToken;
    const [u] = await sql`SELECT id FROM users WHERE email = ${`${name}@${DOMAIN}`}`;
    userIds[name] = u.id;
  }
});

await step("a made-up patient that james may open (his specialty) and sara may not", async () => {
  const [james] = await sql`SELECT doctor_specialty FROM users WHERE id = ${userIds.james}`;
  const [p] = await sql`
    INSERT INTO patients (first_name, last_name, gender, specialties)
    VALUES (${`Made-up E2E ${run}`}, 'Zzanes Testperson', 'Female', ${james.doctor_specialty})
    RETURNING id`;
  patientId = p.id;
  is(await call("GET", `${A}/cases?patientId=${patientId}`, tokens.james), 200, "james reads the patient's cases");
  is(await call("GET", `${A}/cases?patientId=${patientId}`, tokens.sara), 404, "sara reads the patient's cases");
});

await step("feature off (the default): the profile lists no beta feature", async () => {
  if ((await featureState())?.enabled) is(await setFeature(false), 200, "switch off before the run");
  eq(await profileKeys(), [], "betaFeatures in /api/org/profile");
  eq((await featureState())?.enabled, false, "the admin list");
});

await step("feature off: every anesthesia write is refused plainly, for a doctor and for an admin", async () => {
  const before = await sql`SELECT count(*)::int AS n FROM surgical_cases`;
  for (const token of [tokens.james, tokens.omar]) {
    for (const [method, path, body] of everyWrite(randomUUID(), randomUUID())) {
      const res = await call(method, path, token, body);
      is(res, 403, `${method} ${path}`, FEATURE_OFF_CODE);
      expect(/switched off/i.test(res.json.error) && /admin/i.test(res.json.error), `${method} ${path}: the message should say it is switched off and who can switch it on, got "${res.json.error}"`);
    }
  }
  const after = await sql`SELECT count(*)::int AS n FROM surgical_cases`;
  eq(after[0].n, before[0].n, "cases in the database");
  // Reads still answer: there is just nothing there yet.
  eq((await call("GET", `${A}/cases?patientId=${patientId}`, tokens.james)).json, { cases: [] }, "the patient's cases");
});

await step("only an admin sees or changes the switch", async () => {
  is(await setFeature(true, tokens.james), 403, "a doctor who is not an admin switches it");
  is(await call("GET", "/api/admin/GET/beta-features", tokens.huda), 403, "a triage account lists the switches");
  const signedOut = await call("POST", "/api/admin/POST/beta-features", null, { key: ANESTHESIA_RECORD_FEATURE, enabled: true });
  expect(signedOut.status === 401 || signedOut.status === 403, `signed out: expected a refusal, got ${signedOut.status}`);
  is(await call("POST", "/api/admin/POST/beta-features", tokens.amira, { key: "no_such_feature", enabled: true }), 400, "an unknown feature");
  is(await call("POST", "/api/admin/POST/beta-features", tokens.amira, { key: ANESTHESIA_RECORD_FEATURE, enabled: "yes" }), 400, "enabled that is not true or false");
  eq(await profileKeys(), [], "betaFeatures after the refused tries");
});

await step("an admin switches the feature on: who and when are recorded, the profile lists it", async () => {
  const t0 = Date.now();
  const res = await setFeature(true);
  is(res, 200, "switch on");
  const state = res.json.features.find((f: any) => f.key === ANESTHESIA_RECORD_FEATURE);
  expect(state.enabled === true && state.changedById === userIds.amira, `the reply: ${JSON.stringify(state)}`);
  expect(typeof state.changedByName === "string" && state.changedByName.length > 0, "the admin's name is recorded");
  expect(Math.abs(Date.parse(state.changedAt) - t0) < 60_000, `changedAt is now, got ${state.changedAt}`);
  expect(state.title && state.description, "the feature has a title and a one-line description");
  const [row] = await sql`SELECT enabled, changed_by_id, changed_by_name FROM org_feature_flags WHERE key = ${ANESTHESIA_RECORD_FEATURE}`;
  eq([row.enabled, row.changed_by_id], [true, userIds.amira], "the stored switch");
  eq(await profileKeys(), [ANESTHESIA_RECORD_FEATURE], "betaFeatures in /api/org/profile");
  // On again by another admin: nothing changes, amira stays recorded.
  is(await setFeature(true, tokens.omar), 200, "switch on again");
  eq((await featureState()).changedById, userIds.amira, "who switched it");
});

await step("a case in each staffing mode; the same case sent again is made once", async () => {
  for (const mode of ["provider", "surgeon_led", "local_only"] as const) {
    const first = await call("POST", `${A}/cases`, tokens.james, caseBody(mode));
    is(first, 201, `${mode} case`);
    eq(first.json.created, true, `${mode}: created`);
    const c = first.json.case;
    eq([c.staffingMode, c.status, c.patientId, c.createdById], [mode, "running", patientId, userIds.james], `${mode}: the case`);
    eq([c.chartingUserId, c.chartingDeviceId, c.chartingSince], [userIds.james, DEVICE_A, T("08:00")], `${mode}: who is charting`);
    expect(Date.parse(c.receivedAt) > Date.parse(c.createdAt), `${mode}: the server's received time is its own`);
    const again = await call("POST", `${A}/cases`, tokens.james, caseBody(mode, { operation: "Changed on retry" }));
    is(again, 200, `${mode} case again`);
    eq([again.json.created, again.json.case.operation], [false, c.operation], `${mode}: the retry`);
  }
  const [n] = await sql`SELECT count(*)::int AS n FROM surgical_cases WHERE patient_id = ${patientId}`;
  eq(n.n, 3, "cases of the patient");
  eq((await call("GET", `${A}/cases?patientId=${patientId}`, tokens.james)).json.cases.length, 3, "cases listed");
  is(await call("POST", `${A}/cases`, tokens.james, caseBody("provider", { id: randomUUID(), staffingMode: "nobody" })), 400, "an unknown staffing mode", "invalid");
});

const ids = { wrongDose: randomUUID(), rightDose: randomUUID(), firstDose: randomUUID(), urine: randomUUID() };

await step("staff, rounds, doses, fluids, a checklist pause, a controlled-drug line and an assessment", async () => {
  const c = main();
  const posts: Array<[string, unknown]> = [
    ["staff", { id: randomUUID(), caseId: c, userId: userIds.james, name: "Dr James (made-up)", role: "anesthesia_provider", providerType: "anesthesiologist", fromAt: T("08:00"), createdAt: T("08:00"), deviceId: DEVICE_A }],
    ["staff", { id: randomUUID(), caseId: c, name: "Dr Made-up Surgeon", role: "surgeon", fromAt: T("08:00"), createdAt: T("08:00"), deviceId: DEVICE_A }],
    ["assessments", { id: randomUUID(), patientId, caseId: c, happenedAt: T("07:30"), enteredAt: T("07:35"), deviceId: DEVICE_A, asaClass: 2, airway: { mallampati: 2 }, consentNoted: true, ready: true }],
    ["checklist", entry(c, "08:02", { pause: "checklist_1", answers: { identity: "yes", site: "yes" } })],
    ["events", entry(c, "08:05", { kind: "anesthesia_start" })],
    ["readings", entry(c, "08:05", { pulse: 78, systolic: 124, diastolic: 80, spo2: 99 })],
    ["readings", entry(c, "08:10", { pulse: 74, systolic: 118, diastolic: 76, spo2: 98 })],
    ["readings", entry(c, "08:15", { pulse: 72, systolic: 112, diastolic: 70, spo2: 98 })],
    ["doses", dose(c, "08:06", { id: ids.firstDose, drug: "Made-up antibiotic", dose: 1, unit: "g" })],
    ["doses", dose(c, "08:08", { id: ids.wrongDose, drug: "Made-up local anesthetic", dose: 120, unit: "mg", route: "spinal", volumeMl: 2.4, mgPerMl: 5 })],
    ["fluids", entry(c, "08:07", { kind: "fluid_in", label: "Made-up saline", volumeMl: 500 })],
    ["fluids", entry(c, "08:40", { id: ids.urine, kind: "urine", volumeMl: 150 })],
    ["controlled-drugs", entry(c, "08:09", { drug: "Made-up opioid", drawnUp: 10, wasted: 4, unit: "mg", witnessName: "Nurse Made-up" })],
  ];
  for (const [segment, body] of posts) {
    const res = await call("POST", `${A}/${segment}`, tokens.james, body);
    is(res, 201, `POST ${segment}`);
    const e = res.json.entry;
    expect(e.patientId === patientId && e.authorId === userIds.james && e.status === "final", `${segment}: stored for the patient, by james, final: ${JSON.stringify(e)}`);
    expect(typeof e.authorName === "string" && e.authorName.length > 0 && e.deviceId === DEVICE_A, `${segment}: the name and device are kept`);
    expect(Date.parse(e.receivedAt) > Date.parse(T("23:59")) || Date.parse(e.receivedAt) > Date.now() - 600_000, `${segment}: received time is the server's`);
  }
  // The same round in a second mode's case, and a surgeon-led one with the voice check.
  is(await call("POST", `${A}/readings`, tokens.james, entry(cases.surgeon_led, "08:05", { pulse: 80, spo2: 97, respondsToVoice: "yes" })), 201, "a round on the surgeon-led case");
  is(await call("POST", `${A}/doses`, tokens.james, dose(cases.local_only, "08:05", { drug: "Made-up local anesthetic", dose: 100, unit: "mg", route: "infiltration", withEpinephrine: true })), 201, "a dose on the local-only case");
  const r = await record(c);
  eq([r.staff.length, r.assessments.length, r.checklists.length, r.events.length, r.readings.length, r.doses.length, r.fluids.length, r.controlledDrugs.length], [2, 1, 1, 1, 3, 2, 2, 1], "rows on the case");
  eq(r.readings.map((x: any) => x.pulse), [78, 74, 72], "the rounds, oldest first");
  // A round with nothing in it, a dose of 0 and a fluid without a volume are not entries.
  is(await call("POST", `${A}/readings`, tokens.james, entry(c, "08:20")), 400, "an empty round", "invalid");
  is(await call("POST", `${A}/doses`, tokens.james, dose(c, "08:20", { dose: 0 })), 400, "a dose of 0", "invalid");
  is(await call("POST", `${A}/fluids`, tokens.james, entry(c, "08:20", { kind: "urine" })), 400, "a fluid without a volume", "invalid");
  is(await call("GET", `${A}/nonsense?caseId=${c}`, tokens.james), 404, "an unknown table");
});

await step("a phone's row (column names, 0 and 1, JSON as text) is stored the same as a web form's", async () => {
  const id = randomUUID();
  const res = await call("POST", `${A}/doses`, tokens.james, {
    id,
    case_id: main(),
    happened_at: T("08:12"),
    entered_at: T("08:12"),
    author_id: userIds.james,
    author_name: "Dr James (made-up)",
    device_id: DEVICE_A,
    status: "final",
    drug: "Made-up sedative",
    dose: 1,
    unit: "mg",
    route: "IV",
    read_back: 1,
    with_epinephrine: 0,
    addendum: 0,
  });
  is(res, 201, "a dose in the phone's row shape");
  eq([res.json.entry.readBack, res.json.entry.withEpinephrine, res.json.entry.addendum, res.json.entry.authorName], [true, false, false, "Dr James (made-up)"], "the stored row");
  const c = await call("POST", `${A}/checklist`, tokens.james, {
    id: randomUUID(), case_id: main(), happened_at: T("08:30"), entered_at: T("08:30"), device_id: DEVICE_A, pause: "checklist_2", answers: JSON.stringify({ antibiotic: "yes" }),
  });
  is(c, 201, "a checklist pause in the phone's row shape");
  eq(c.json.entry.answers, { antibiotic: "yes" }, "the answers");
});

await step("the same entry sent again changes nothing", async () => {
  const before = await count("case_doses", main());
  const res = await call("POST", `${A}/doses`, tokens.james, dose(main(), "08:06", { id: ids.firstDose, drug: "Changed on retry", dose: 999 }));
  is(res, 200, "the dose again");
  eq([res.json.created, res.json.entry.drug, res.json.entry.dose], [false, "Made-up antibiotic", 1], "the retry answers the stored row");
  eq(await count("case_doses", main()), before, "doses in the database");
  is(await call("POST", `${A}/doses`, tokens.james, dose(cases.local_only, "08:06", { id: ids.firstDose })), 409, "that id on another case", "id_conflict");
});

await step("a correction is a new entry; the old one stays, marked entered in error", async () => {
  const before = await count("case_doses", main());
  const res = await call("POST", `${A}/doses`, tokens.james, dose(main(), "08:08", {
    id: ids.rightDose, enteredAt: T("08:20"), drug: "Made-up local anesthetic", dose: 12, unit: "mg", route: "spinal", volumeMl: 2.4, mgPerMl: 5, replaces: ids.wrongDose,
  }));
  is(res, 201, "the correcting dose");
  eq(res.json.entry.replaces, ids.wrongDose, "replaces");
  const doses = (await record(main())).doses;
  const old = doses.find((d: any) => d.id === ids.wrongDose);
  eq([old.status, old.dose, old.struckById, old.struckAt], ["entered_in_error", 120, userIds.james, T("08:20")], "the corrected entry");
  expect(typeof old.struckByName === "string" && old.struckByName.length > 0, "who struck it is kept by name");
  eq(await count("case_doses", main()), before + 1, "doses in the database (nothing removed)");
  is(await call("POST", `${A}/doses`, tokens.james, dose(main(), "08:08", { replaces: ids.wrongDose })), 409, "a second correction of the same entry", "already_replaced");
});

await step("an entry can't be edited or deleted, only struck; a struck entry stays struck", async () => {
  const path = `${A}/fluids/${ids.urine}`;
  is(await call("PATCH", path, tokens.james, { volumeMl: 300 }), 409, "an edit of the volume", "append_only");
  is(await call("PATCH", path, tokens.james, { status: "entered_in_error", struckAt: T("08:45"), volumeMl: 300 }), 409, "a strike that also edits", "append_only");
  const del = await call("DELETE", path, tokens.james);
  expect(del.status === 405 || del.status === 404, `DELETE of an entry: expected no such method, got ${del.status}`);
  const delCase = await call("DELETE", `${A}/cases/${main()}`, tokens.james);
  expect(delCase.status === 405 || delCase.status === 404, `DELETE of a case: expected no such method, got ${delCase.status}`);
  const put = await call("PUT", path, tokens.james, { volumeMl: 300 });
  expect(put.status === 405 || put.status === 404, `PUT of an entry: expected no such method, got ${put.status}`);
  const struck = await call("PATCH", path, tokens.james, { status: "entered_in_error", struckAt: T("08:45") });
  is(struck, 200, "the strike");
  eq([struck.json.entry.status, struck.json.entry.volumeMl, struck.json.entry.struckById], ["entered_in_error", 150, userIds.james], "the struck entry");
  const again = await call("PATCH", path, tokens.omar, { status: "entered_in_error", struckAt: T("09:45") });
  eq([again.status, again.json.entry.struckById, again.json.entry.struckAt], [200, userIds.james, T("08:45")], "struck again");
  is(await call("PATCH", path, tokens.james, { status: "final" }), 409, "un-striking", "append_only");
  eq(await count("case_fluids", main()), 2, "fluids in the database");
});

await step("a handover changes who is charting and leaves one event; sent twice, still one", async () => {
  const patch = { chartingUserId: userIds.omar, chartingUserName: "Dr Omar (made-up)", chartingDeviceId: DEVICE_B, chartingSince: T("09:00"), deviceId: DEVICE_A };
  const res = await call("PATCH", `${A}/cases/${main()}`, tokens.james, patch);
  is(res, 200, "the handover");
  eq([res.json.case.chartingUserId, res.json.case.chartingDeviceId, res.json.case.chartingSince], [userIds.omar, DEVICE_B, T("09:00")], "who is charting");
  is(await call("PATCH", `${A}/cases/${main()}`, tokens.james, patch), 200, "the handover again");
  const events = (await record(main())).events.filter((e: any) => e.kind.startsWith("charting_"));
  eq(events.map((e: any) => [e.kind, e.happenedAt, e.authorId]), [["charting_handover", T("09:00"), userIds.james]], "charting events");
  expect(/handed charting to Dr Omar/.test(events[0].detail), `the event says who handed to whom: "${events[0].detail}"`);
  // The new holder charts on the second phone: nothing more is recorded.
  is(await call("POST", `${A}/readings`, tokens.omar, entry(main(), "09:05", { deviceId: DEVICE_B, pulse: 70, spo2: 98 })), 201, "omar's round");
  eq((await record(main())).events.filter((e: any) => e.kind.startsWith("charting_")).length, 1, "charting events after omar's round");
  // A client can't write that event itself.
  is(await call("POST", `${A}/events`, tokens.james, entry(main(), "09:06", { kind: "charting_taken_over" })), 400, "a charting event from a client", "invalid");
});

await step("someone else charting is a take-over: the entry is stored and the take-over recorded", async () => {
  const body = entry(main(), "09:20", { pulse: 71, spo2: 99 });
  const res = await call("POST", `${A}/readings`, tokens.james, body);
  is(res, 201, "james's round while omar is charting");
  const r = await record(main());
  eq([r.case.chartingUserId, r.case.chartingDeviceId, r.case.chartingSince], [userIds.james, DEVICE_A, T("09:20")], "who is charting now");
  is(await call("POST", `${A}/readings`, tokens.james, body), 200, "the same round again");
  const events = (await record(main())).events.filter((e: any) => e.kind.startsWith("charting_"));
  eq(events.map((e: any) => e.kind), ["charting_handover", "charting_taken_over"], "charting events");
  expect(/took over charting from Dr Omar/.test(events[1].detail), `the event says who took over from whom: "${events[1].detail}"`);
  // A surgical step from the other phone is not a take-over (the surgeon taps Incision).
  is(await call("POST", `${A}/events`, tokens.omar, entry(main(), "09:25", { deviceId: DEVICE_B, kind: "incision" })), 201, "a surgical step from the second phone");
  eq((await record(main())).case.chartingUserId, userIds.james, "who is charting after the surgeon's step");
});

await step("triage reads and can't write; a doctor outside the chart, a signed-out and a refused account get nothing", async () => {
  const r = await call("GET", `${A}/cases/${main()}`, tokens.huda);
  is(r, 200, "triage reads the case");
  expect(r.json.doses.length > 0, "triage sees the doses");
  is(await call("GET", `${A}/doses?caseId=${main()}`, tokens.huda), 200, "triage reads the doses");
  const w = await call("POST", `${A}/doses`, tokens.huda, dose(main(), "09:30"));
  is(w, 403, "triage adds a dose", "not_allowed");
  expect(/doctors/i.test(w.json.error), `the message says who can write: "${w.json.error}"`);
  is(await call("PATCH", `${A}/cases/${main()}`, tokens.huda, { status: "recovery" }), 403, "triage changes the case", "not_allowed");
  is(await call("POST", `${A}/cases`, tokens.amira, caseBody("provider", { id: randomUUID() })), 403, "an admin who is not a doctor starts a case", "not_allowed");

  for (const [method, path, body] of [
    ["GET", `${A}/cases/${main()}`, undefined],
    ["GET", `${A}/doses?caseId=${main()}`, undefined],
    ["GET", `${A}/assessments?patientId=${patientId}`, undefined],
    ["POST", `${A}/doses`, dose(main(), "09:30")],
    ["PATCH", `${A}/cases/${main()}`, { status: "recovery" }],
    ["PATCH", `${A}/doses/${ids.firstDose}`, { status: "entered_in_error", struckAt: T("09:30") }],
  ] as Array<[string, string, unknown]>) {
    is(await call(method, path, tokens.sara, body), 404, `sara: ${method} ${path}`);
    is(await call(method, path, null, body), 401, `signed out: ${method} ${path}`);
  }
  for (const path of [`${A}/templates`, `${A}/drug-list`, `${A}/limit-table`]) is(await call("GET", path, null), 401, `signed out: GET ${path}`);
  // A refused account (tom) and one still waiting for approval (nadia) can sign in to the
  // waiting room and nothing more: every anesthesia route answers as if signed out.
  for (const name of ["tom", "nadia"]) {
    const waiting = (await login(name)).json?.authToken ?? null;
    if (!waiting) continue;
    is(await call("GET", `${A}/cases/${main()}`, waiting), 401, `${name}: GET a case`);
    is(await call("GET", `${A}/cases?patientId=${patientId}`, waiting), 401, `${name}: GET the patient's cases`);
    is(await call("GET", `${A}/drug-list`, waiting), 401, `${name}: GET the drug list`);
    is(await call("POST", `${A}/doses`, waiting, dose(main(), "09:30")), 401, `${name}: POST a dose`);
  }
  // A case that doesn't exist answers the same as one the account may not open.
  is(await call("GET", `${A}/cases/${randomUUID()}`, tokens.james), 404, "a case that doesn't exist");
});

await step("a doctor named on the case's staff may open it without the chart", async () => {
  const c = cases.surgeon_led;
  is(await call("GET", `${A}/cases/${c}`, tokens.sara), 404, "sara before she is on the staff");
  is(await call("POST", `${A}/staff`, tokens.james, { id: randomUUID(), caseId: c, userId: userIds.sara, name: "Dr Sara (made-up)", role: "surgeon", fromAt: T("08:00"), createdAt: T("08:00"), deviceId: DEVICE_A }), 201, "james names sara as the surgeon");
  is(await call("GET", `${A}/cases/${c}`, tokens.sara), 200, "sara opens that case");
  is(await call("GET", `${A}/cases/${main()}`, tokens.sara), 404, "sara opens another case of the patient");
  is(await call("GET", `${A}/cases?patientId=${patientId}`, tokens.sara), 404, "sara lists the patient's cases");
});

await step("sign: status moves forward only, the signature is recorded", async () => {
  is(await call("PATCH", `${A}/cases/${main()}`, tokens.james, { status: "planned" }), 409, "back to planned", "status_order");
  is(await call("PATCH", `${A}/cases/${main()}`, tokens.james, { status: "signed" }), 400, "signing without a time", "invalid");
  is(await call("PATCH", `${A}/cases/${main()}`, tokens.james, { operation: "Another operation" }), 400, "changing the operation", "invalid");
  is(await call("PATCH", `${A}/cases/${main()}`, tokens.james, { status: "recovery" }), 200, "to recovery");
  const res = await call("PATCH", `${A}/cases/${main()}`, tokens.james, { status: "signed", signedAt: T("10:00") });
  is(res, 200, "signed");
  eq([res.json.case.status, res.json.case.signedAt, res.json.case.signedById], ["signed", T("10:00"), userIds.james], "the signature");
  // Sent again, or a late change from another phone: the signed case stays as it is.
  const late = await call("PATCH", `${A}/cases/${main()}`, tokens.omar, { status: "recovery", skippedSteps: ["incision"] });
  eq([late.status, late.json.case.status, late.json.case.signedById, late.json.case.skippedSteps], [200, "signed", userIds.james, []], "a late change");
});

await step("a signed case refuses a normal entry and a strike, and accepts an addendum", async () => {
  const c = main();
  const before = { doses: await count("case_doses", c), events: await count("case_events", c) };
  for (const [segment, body] of [
    ["doses", dose(c, "10:30")],
    ["readings", entry(c, "10:30", { pulse: 70 })],
    ["fluids", entry(c, "10:30", { kind: "urine", volumeMl: 100 })],
    ["events", entry(c, "10:30", { kind: "note", detail: "Made-up note" })],
    ["checklist", entry(c, "10:30", { pause: "checklist_3", answers: {} })],
    ["controlled-drugs", entry(c, "10:30", { drug: "Made-up opioid", wasted: 2, unit: "mg" })],
  ] as Array<[string, unknown]>) {
    const res = await call("POST", `${A}/${segment}`, tokens.james, body);
    is(res, 409, `a normal entry in ${segment} after signing`, "case_signed");
    expect(/signed/i.test(res.json.error) && /addendum/i.test(res.json.error), `the message says why and what to do: "${res.json.error}"`);
  }
  is(await call("PATCH", `${A}/doses/${ids.firstDose}`, tokens.james, { status: "entered_in_error", struckAt: T("10:31") }), 409, "a strike after signing", "case_signed");
  eq({ doses: await count("case_doses", c), events: await count("case_events", c) }, before, "rows after the refused entries");

  const note = await call("POST", `${A}/events`, tokens.james, entry(c, "09:50", { enteredAt: T("10:35"), kind: "note", detail: "Made-up late note", addendum: true }));
  is(note, 201, "an addendum");
  eq(note.json.entry.addendum, true, "marked as an addendum");
  const fix = await call("POST", `${A}/doses`, tokens.james, dose(c, "08:06", { enteredAt: T("10:40"), drug: "Made-up antibiotic", dose: 2, unit: "g", addendum: true, replaces: ids.firstDose }));
  is(fix, 201, "an addendum that corrects a dose");
  const doses = (await record(c)).doses;
  eq(doses.find((d: any) => d.id === ids.firstDose).status, "entered_in_error", "the dose the addendum corrects");
  eq(await count("case_doses", c), before.doses + 1, "doses after the addendum (nothing removed)");
  // An entry typed before the signature that reaches the server late is not new: accepted.
  is(await call("POST", `${A}/readings`, tokens.james, entry(c, "09:40", { pulse: 69 })), 201, "an entry typed before the signature, sent after it");
});

await step("templates, the drug list and the choice of limit table: saved by an admin only", async () => {
  const key = `e2e_${run}`;
  const template = { key, name: `Made-up template ${run}`, steps: ["incision", "surgery_end"], drugButtons: [], reminders: [] };
  const drug = { key, name: `Made-up drug ${run}`, strengths: ["5 mg/mL"], unit: "mg", route: "IV", controlled: true };
  for (const [path, body] of [[`${A}/templates`, template], [`${A}/drug-list`, drug], [`${A}/limit-table`, { tableId: "statpearls" }]] as Array<[string, unknown]>) {
    is(await call("POST", path, tokens.james, body), 403, `a doctor who is not an admin: POST ${path}`, "not_allowed");
    is(await call("GET", path, tokens.huda), 200, `any approved account: GET ${path}`);
  }
  const t = await call("POST", `${A}/templates`, tokens.omar, template);
  is(t, 200, "an admin saves a template");
  const t2 = await call("POST", `${A}/templates`, tokens.omar, { ...template, name: `Made-up template ${run}, renamed` });
  eq([t2.json.template.id, t2.json.template.updatedById], [t.json.template.id, userIds.omar], "the template saved again is the same row");
  eq((await call("GET", `${A}/templates`, tokens.james)).json.templates.filter((x: any) => x.key === key).length, 1, "templates with that key");
  const d = await call("POST", `${A}/drug-list`, tokens.omar, drug);
  is(d, 200, "an admin saves a drug");
  eq([d.json.drug.controlled, d.json.drug.strengths], [true, ["5 mg/mL"]], "the drug");

  const pick = await call("POST", `${A}/limit-table`, tokens.omar, { tableId: "statpearls" });
  is(pick, 200, "an admin picks a table");
  eq([pick.json.current.tableId, pick.json.current.pickedById, pick.json.current.ownRows], ["statpearls", userIds.omar, []], "the choice");
  eq(Object.keys(pick.json.current).sort(), ["id", "ownRows", "pickedAt", "pickedById", "pickedByName", "tableId"], "the choice holds the choice only");
  const same = await call("POST", `${A}/limit-table`, tokens.amira, { tableId: "statpearls" });
  eq(same.json.current.id, pick.json.current.id, "the same choice again adds nothing");
  is(await call("POST", `${A}/limit-table`, tokens.omar, { tableId: "made_up_table" }), 400, "an unknown table", "invalid");
  const off = await call("POST", `${A}/limit-table`, tokens.omar, { tableId: null });
  eq([off.status, off.json.current.tableId], [200, null], "no table: the check is off");
  eq((await call("GET", `${A}/limit-table`, tokens.james)).json.current.id, off.json.current.id, "the choice in use");
});

await step("an empty choice of limit table is refused or answered, never stored", async () => {
  // The step before left "no table" as the choice in use.
  const inUse = (await call("GET", `${A}/limit-table`, tokens.james)).json.current;
  eq(inUse.tableId, null, "no table is in use");
  const [before] = await sql`SELECT count(*)::int AS n FROM la_limit_tables`;
  const needsARow = ["Your own table needs at least one complete row."];
  for (const [ownRows, what] of [
    [undefined, "no rows at all"],
    [[], "an empty list of rows"],
    [[{ name: "Madeupcaine", mgPerKg: "", maxMg: "", epiMgPerKg: "", epiMaxMg: "" }], "a row with a name and no number"],
  ] as Array<[unknown, string]>) {
    const refused = await call("POST", `${A}/limit-table`, tokens.omar, { tableId: "own", ownRows });
    is(refused, 400, `our own table, ${what}`, "invalid");
    eq(refused.json.details, needsARow, `why, for ${what}`);
  }
  // "No table" again: from the web (no id) and as a phone sends it (with an id of its own).
  for (const body of [{ tableId: null }, { id: randomUUID(), tableId: null, ownRows: [] }]) {
    const again = await call("POST", `${A}/limit-table`, tokens.amira, body);
    eq([again.status, again.json.current.id, again.json.current.pickedById], [200, inUse.id, inUse.pickedById], "no table while none is in use: the choice in use, unchanged");
  }
  const [after] = await sql`SELECT count(*)::int AS n FROM la_limit_tables`;
  eq(after.n, before.n, "rows of la_limit_tables");
});

// ---------- the two clearances (plan D16) ----------

const NOT_CLEARED = "Pre-Op / Not Cleared";
const CLEARED = "Pre-Op / Cleared";
/** What a client sends to be told plainly when a clearance is missing. */
const ASK = { "x-clearance-check": "1" };
const clearancePatients: string[] = [];
async function clearancePatient(tag: string): Promise<string> {
  const [james] = await sql`SELECT doctor_specialty FROM users WHERE id = ${userIds.james}`;
  const [p] = await sql`
    INSERT INTO patients (first_name, last_name, gender, specialties, status)
    VALUES (${`Made-up E2E ${run} ${tag}`}, 'Zzclear Testperson', 'Female', ${james.doctor_specialty}, ${NOT_CLEARED})
    RETURNING id`;
  clearancePatients.push(p.id);
  return p.id;
}
const statusOf = async (id: string): Promise<string> => (await sql`SELECT status FROM patients WHERE id = ${id}`)[0].status;
const marksOf = async (id: string) => (await call("GET", `${A}/clearance?patientId=${id}`, tokens.huda)).json;
const assessment = (id: string, clock: string, over: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  patientId: id,
  happenedAt: T(clock),
  enteredAt: T(clock),
  deviceId: "web",
  asaClass: 2,
  asaEmergency: false,
  airway: { mallampati: "2" },
  history: { diabetes: "no" },
  plan: "Spinal",
  consentNoted: true,
  ready: true,
  ...over,
});
const setRule = (rule: unknown, token = tokens.omar) => call("POST", `${A}/clearance-setting`, token, { rule });
const profile = async () => (await call("GET", "/api/org/profile", null)).json;

await step('an assessment sets "Anesthesia: ready"; a correction replaces it and the old one stays', async () => {
  is(await setRule("triage"), 200, "the setting starts at its default");
  const p = await clearancePatient("assessed");
  const before = await marksOf(p);
  eq([before.rule, before.anesthesia.ready, before.anesthesia.assessmentId, before.triage.cleared], ["triage", false, null, false], "the marks of a new patient");

  const first = assessment(p, "07:00");
  is(await call("POST", `${A}/assessments`, tokens.huda, first), 403, "triage can't write an assessment", "not_allowed");
  is(await call("POST", `${A}/assessments`, tokens.james, first), 201, "a doctor saves the assessment");
  const ready = await marksOf(p);
  eq([ready.anesthesia.ready, ready.anesthesia.assessmentId], [true, first.id], "Anesthesia: ready, from that assessment");
  expect(typeof ready.anesthesia.byName === "string" && ready.anesthesia.byName.length > 0 && ready.anesthesia.at, "who and when are shown");

  const correction = assessment(p, "07:30", { replaces: first.id, ready: false, note: "Made-up note: wait for a result" });
  is(await call("POST", `${A}/assessments`, tokens.james, correction), 201, "a correction");
  const after = await marksOf(p);
  eq([after.anesthesia.ready, after.anesthesia.assessmentId], [false, correction.id], "the newest assessment decides");
  const list = (await call("GET", `${A}/assessments?patientId=${p}`, tokens.james)).json.entries;
  eq(list.map((a: any) => [a.id, a.status]), [[first.id, "entered_in_error"], [correction.id, "final"]], "both are on the record, the first struck");

  is(await call("GET", `${A}/clearance?patientId=${p}`, tokens.sara), 404, "a doctor outside the chart reads the marks");
  is(await call("GET", `${A}/clearance?patientId=${p}`, null), 401, "signed out");
  is(await call("GET", `${A}/clearance?patientId=nonsense`, tokens.james), 400, "not a patient id", "invalid");
});

await step("the clearance setting: read by any approved account, saved by an admin only, shown in the profile", async () => {
  const start = await call("GET", `${A}/clearance-setting`, tokens.huda);
  eq([start.status, start.json], [200, { rule: "triage", applied: true }], "the default");
  eq((await profile()).surgeryClearance, "triage", "surgeryClearance in /api/org/profile while the feature is on");
  is(await setRule("both", tokens.james), 403, "a doctor who is not an admin", "not_allowed");
  is(await setRule("both", tokens.huda), 403, "a triage account that is not an admin", "not_allowed");
  is(await call("POST", `${A}/clearance-setting`, null, { rule: "both" }), 401, "signed out");
  is(await setRule("everything"), 400, "an unknown value", "invalid");
  eq((await call("GET", `${A}/clearance-setting`, tokens.james)).json.rule, "triage", "nothing was saved by the refused calls");
});

await step("triage only (the default): Pre-Op / Cleared is set exactly as before", async () => {
  const p = await clearancePatient("default");
  // No assessment, no mark: the status is the clearance, as it always was.
  const res = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED });
  eq([res.status, res.json?.patient?.status, "clearance" in (res.json ?? {})], [200, CLEARED, false], "a triage account sets the status");
  eq(await statusOf(p), CLEARED, "the stored status");
  const marks = await marksOf(p);
  eq([marks.triage.cleared, marks.triage.fromStatus, marks.missing, marks.triageMarkByHand], [true, true, [], false], "Triage: cleared, from the status");
  // A client that asks gets the same answer.
  const q = await clearancePatient("default-asked");
  is(await call("PATCH", `/api/patient/${q}`, tokens.huda, { status: CLEARED }, ASK), 200, "with the question header");
  eq(await statusOf(q), CLEARED, "the stored status");
  // The mark by hand is not offered with this setting.
  is(await call("POST", `${A}/clearance`, tokens.huda, { patientId: p, cleared: true }), 400, "a mark by hand", "invalid");
});

await step("anesthesia only: the status waits for a Ready assessment, and says so", async () => {
  const saved = await setRule("anesthesia");
  eq([saved.status, saved.json], [200, { rule: "anesthesia", applied: true }], "an admin saves the setting");
  eq((await profile()).surgeryClearance, "anesthesia", "the profile");
  const p = await clearancePatient("anesthesia");

  const asked = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK);
  is(asked, 409, "a client that asks", "clearance_missing");
  eq([asked.json.missing, asked.json.rule], [["anesthesia"], "anesthesia"], "what is missing");
  eq(asked.json.error, `This patient can't be set to ${CLEARED} yet. Missing: "Anesthesia: ready".`, "the sentence");
  eq(await statusOf(p), NOT_CLEARED, "the status did not move");

  // A phone that has not been updated does not ask: its other change is saved, the status stays.
  const note = `Made-up dashboard note ${run}`;
  const quiet = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED, dashboardNotes: note });
  eq([quiet.status, quiet.json?.patient?.status, quiet.json?.clearance?.code], [200, NOT_CLEARED, "clearance_missing"], "the same change without the question");
  const [row] = await sql`SELECT status, dashboard_notes FROM patients WHERE id = ${p}`;
  eq([row.status, row.dashboard_notes], [NOT_CLEARED, note], "the status stayed, the note was saved");
  const phone = await call("PATCH", "/api/patient", tokens.huda, { id: p, status: CLEARED });
  eq([phone.status, phone.json?.clearance?.code], [200, "clearance_missing"], "the route phones upload to");
  const assign = await call("PATCH", "/api/patient/assign", tokens.huda, { patientId: p, status: CLEARED });
  eq([assign.status, assign.json?.clearance?.code], [200, "clearance_missing"], "the assign route");
  eq(await statusOf(p), NOT_CLEARED, "the status still did not move");
  // Any other status is not asked about.
  is(await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: NOT_CLEARED }, ASK), 200, "setting it to not cleared");

  is(await call("POST", `${A}/assessments`, tokens.james, assessment(p, "07:00")), 201, "a Ready assessment");
  const now = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK);
  eq([now.status, now.json?.patient?.status], [200, CLEARED], "with the assessment in, the status is set");
  eq(await statusOf(p), CLEARED, "the stored status");
});

await step("both: triage gives its mark, the assessment gives the other, then the status is set", async () => {
  is(await setRule("both"), 200, "an admin saves the setting");
  const p = await clearancePatient("both");
  const start = await marksOf(p);
  eq([start.rule, start.needed, start.missing, start.triageMarkByHand], ["both", ["triage", "anesthesia"], ["triage", "anesthesia"], true], "both are asked for");
  const neither = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK);
  is(neither, 409, "nothing is in yet", "clearance_missing");
  eq(neither.json.missing, ["triage", "anesthesia"], "what is missing");

  is(await call("POST", `${A}/clearance`, tokens.james, { patientId: p, cleared: true }), 403, "a doctor can't give the triage mark", "not_allowed");
  is(await call("POST", `${A}/clearance`, tokens.sara, { patientId: p, cleared: true }), 403, "nor a doctor outside the chart", "not_allowed");
  is(await call("POST", `${A}/clearance`, tokens.huda, { patientId: p }), 400, "a mark without a yes or no", "invalid");
  const marked = await call("POST", `${A}/clearance`, tokens.huda, { patientId: p, cleared: true });
  eq([marked.status, marked.json.triage.cleared, marked.json.triage.fromStatus, marked.json.missing], [200, true, false, ["anesthesia"]], "triage gives its mark");
  expect(marked.json.triage.markedByName && marked.json.triage.markedAt, "who and when are kept");
  is(await call("POST", `${A}/clearance`, tokens.huda, { patientId: p, cleared: true }), 200, "the same mark again");
  const [rows] = await sql`SELECT count(*)::int AS n FROM patient_clearances WHERE patient_id = ${p}`;
  eq(rows.n, 1, "mark rows (the repeat added none)");

  const half = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK);
  eq([half.status, half.json.missing], [409, ["anesthesia"]], "triage is in, anesthesia is not");
  is(await call("POST", `${A}/assessments`, tokens.james, assessment(p, "07:00")), 201, "a Ready assessment");
  eq((await marksOf(p)).missing, [], "nothing is missing");

  // Taken back, the status waits again; given again, it is set.
  is(await call("POST", `${A}/clearance`, tokens.amira, { patientId: p, cleared: false }), 200, "an admin takes the mark back");
  eq((await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK)).json?.missing, ["triage"], "what is missing now");
  is(await call("POST", `${A}/clearance`, tokens.huda, { patientId: p, cleared: true }), 200, "triage gives it again");
  const done = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK);
  eq([done.status, done.json?.patient?.status], [200, CLEARED], "both are in: the status is set");
  const [history] = await sql`SELECT count(*)::int AS n FROM patient_clearances WHERE patient_id = ${p}`;
  eq(history.n, 3, "mark rows: given, taken back, given (none removed)");
  const end = await marksOf(p);
  eq([end.triage.cleared, end.triage.fromStatus, end.triageMarkByHand], [true, true, false], "the status now says it");
});

await step("no reply of an anesthesia route carries a suggested dose or a limit number", async () => {
  expect(replies.length > 100, `replies collected: ${replies.length}`);
  const words = /suggest|recommend|max_?dose|maxdose|mg_?per_?kg|mgperkg|percent_?of_?limit|safe_?dose/i;
  const hits = replies.filter((r) => words.test(r));
  eq(hits.map((h) => h.slice(0, 120)), [], "replies naming a suggested dose or a limit");
});

await step("the patient's export carries the record; anonymous leaves out who", async () => {
  const full = await call("GET", `/api/patient/${patientId}/export?mode=full`, tokens.james);
  is(full, 200, "the full export");
  eq(full.json.anesthesia.length, 3, "cases in the export");
  const exported = full.json.anesthesia.find((x: any) => x.case.id === main());
  expect(exported.doses.some((d: any) => d.status === "entered_in_error"), "the export keeps struck entries, marked");
  expect(exported.case.createdByName.length > 0, "the full export names who started the case");
  const anon = await call("GET", `/api/patient/${patientId}/export?mode=anon`, tokens.james);
  is(anon, 200, "the anonymous export");
  const text = JSON.stringify(anon.json.anesthesia);
  for (const gone of ["made-up)", "Made-up Surgeon", "Nurse Made-up", userIds.james, userIds.omar, DEVICE_A, DEVICE_B]) {
    expect(!text.includes(gone), `the anonymous export still holds "${gone}"`);
  }
  expect(text.includes("Made-up local anesthetic"), "the anonymous export keeps what was given");
});

let rowsBefore: Record<string, number> = {};
const ROW_TABLES = ["case_staff", "case_events", "case_doses", "case_fluids", "case_readings", "case_checklist", "case_controlled_drugs"];

await step("feature off again: every write is refused, the record still reads, the rest answers as before", async () => {
  for (const table of ROW_TABLES) rowsBefore[table] = await count(table, main());
  const chartBefore = await call("GET", `/api/patient/${patientId}`, tokens.james);
  is(await setFeature(false), 200, "switch off");
  eq(await profileKeys(), [], "betaFeatures in /api/org/profile");
  const state = await featureState();
  eq([state.enabled, state.changedById], [false, userIds.amira], "the switch records who switched it off");

  for (const [method, path, body] of everyWrite(cases.local_only, ids.rightDose)) {
    is(await call(method, path, tokens.james, body), 403, `${method} ${path}`, FEATURE_OFF_CODE);
    is(await call(method, path, tokens.omar, body), 403, `${method} ${path} as an admin`, FEATURE_OFF_CODE);
  }
  // An addendum too: off means no writes at all.
  is(await call("POST", `${A}/events`, tokens.james, entry(main(), "11:00", { kind: "note", detail: "Made-up note", addendum: true })), 403, "an addendum", FEATURE_OFF_CODE);

  const r = await record(main());
  eq(r.case.status, "signed", "the signed case still reads");
  for (const table of ROW_TABLES) eq(await count(table, main()), rowsBefore[table], `${table} rows (nothing removed by switching off)`);
  eq((await call("GET", `${A}/cases?patientId=${patientId}`, tokens.huda)).json.cases.length, 3, "cases still listed");

  const chartAfter = await call("GET", `/api/patient/${patientId}`, tokens.james);
  eq([chartAfter.status, JSON.stringify(chartAfter.json)], [chartBefore.status, JSON.stringify(chartBefore.json)], "the patient's chart, before and after");
  is(await call("GET", "/api/admin/GET/org-profile", tokens.amira), 200, "another admin section");

  // The clearance setting is still saved as "both", and is not applied: the status works as before.
  eq((await call("GET", `${A}/clearance-setting`, tokens.huda)).json, { rule: "both", applied: false }, "the saved setting");
  expect(!("surgeryClearance" in (await profile())), "the profile carries no surgeryClearance with the feature off");
  const p = await clearancePatient("feature-off");
  const res = await call("PATCH", `/api/patient/${p}`, tokens.huda, { status: CLEARED }, ASK);
  eq([res.status, res.json?.patient?.status], [200, CLEARED], "Pre-Op / Cleared with the feature off");
  eq((await marksOf(p)).rule, "triage", "the marks follow the default");
});

await step("the database: every entry is still there, with the server's own received time", async () => {
  const c = main();
  eq(
    Object.fromEntries(await Promise.all(ROW_TABLES.map(async (t) => [t, await count(t, c)]))),
    // Events: the start, the handover and the take-over (written by the server), the surgeon's
    // step and the addendum. Doses: three, the correction and the correcting addendum.
    { case_staff: 2, case_events: 5, case_doses: 5, case_fluids: 2, case_readings: 6, case_checklist: 2, case_controlled_drugs: 1 },
    "rows on the main case",
  );
  const [struck] = await sql`SELECT count(*)::int AS n FROM case_doses WHERE case_id = ${c} AND status = 'entered_in_error'`;
  eq(struck.n, 2, "doses marked entered in error (kept)");
  const [late] = await sql`
    SELECT count(*)::int AS n FROM case_doses
    WHERE case_id = ${c} AND (received_at <= entered_at OR received_at < now() - interval '1 hour')`;
  eq(late.n, 0, "doses whose received time is not the server's");
  const [addenda] = await sql`SELECT count(*)::int AS n FROM case_events WHERE case_id = ${c} AND addendum`;
  eq(addenda.n, 1, "addenda among the events");
  const [flag] = await sql`SELECT enabled FROM org_feature_flags WHERE key = ${ANESTHESIA_RECORD_FEATURE}`;
  eq(flag.enabled, false, "the feature is left off");
});

if (!KEEP && patientId) {
  await step("tidy up: the made-up patient goes, and the record with it", async () => {
    await sql`DELETE FROM patients WHERE id = ${patientId}`;
    const [n] = await sql`SELECT count(*)::int AS n FROM surgical_cases WHERE patient_id = ${patientId}`;
    eq(n.n, 0, "cases of the removed patient");
    const [d] = await sql`SELECT count(*)::int AS n FROM case_doses WHERE patient_id = ${patientId}`;
    eq(d.n, 0, "doses of the removed patient");
    for (const id of clearancePatients) await sql`DELETE FROM patients WHERE id = ${id}`;
    const [marks] = await sql`SELECT count(*)::int AS n FROM patient_clearances WHERE patient_id = ANY(${clearancePatients}::uuid[])`;
    eq(marks.n, 0, "clearance marks of the removed patients");
    // The setting goes back to its default (the feature is off, so the route can't do it).
    await sql`UPDATE organization_profile SET surgery_clearance = 'triage' WHERE id = 1`;
    await sql`DELETE FROM case_templates WHERE key = ${`e2e_${run}`}`;
    await sql`DELETE FROM drug_list WHERE key = ${`e2e_${run}`}`;
  });
}

await sql.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);

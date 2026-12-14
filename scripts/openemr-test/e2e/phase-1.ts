// Phase 1 end-to-end check: list items, the old-field bridge and draft publish, against a running
// Firstline web server and its database. Scratch stacks only (made-up data; it creates and then
// deletes its own test patients).
//
//   BASE_URL=http://localhost:3411 DATABASE_URL=postgres://… bun scripts/openemr-test/e2e/phase-1.ts
//
// Sign-in: the mobile login route with the demo admin (E2E_EMAIL, default
// amira@demo.firstline.local; E2E_PASSWORD, default DEMO_PASSWORD or the seed's public
// default). A server that asks for a second factor needs E2E_TOKEN (a mobile auth token) instead.
// Prints one PASS/FAIL line per step and a total; exits 1 when any step fails.

import { SQL } from "bun";
import { randomUUID } from "node:crypto";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3411").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is required (the scratch database the server uses).");
  process.exit(2);
}
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const ICD10 = "http://hl7.org/fhir/sid/icd-10-cm";
const NKA_CODE = "no-known-allergies";

const sql = new SQL(DATABASE_URL);
const run = Date.now().toString(36);
const createdPatients: string[] = [];
/** Patients made through POST /api/patient, which sends a notification afterwards. */
const notified: string[] = [];
let token = process.env.E2E_TOKEN ?? "";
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
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`FAIL  ${name}: ${msg}`);
  }
}

async function api(
  method: string,
  path: string,
  body?: unknown,
  opts: { auth?: boolean } = {},
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

interface Row {
  id: string;
  kind: string;
  text: string;
  status: string;
  source: string;
  code: string | null;
  recorded_by_id: string | null;
}
async function rows(patientId: string, kind?: string): Promise<Row[]> {
  const all: Row[] = await sql`
    SELECT id, kind, text, status, source, code, recorded_by_id
    FROM patient_list_items WHERE patient_id = ${patientId}
    ORDER BY created_at, id`;
  return kind ? all.filter((r) => r.kind === kind) : all;
}
async function columns(patientId: string) {
  const [p] = await sql`
    SELECT pmhx, pshx, famhx, allergies, current_meds, prev_meds FROM patients WHERE id = ${patientId}`;
  return p as Record<string, string | null>;
}
const lines = (r: Row[], status = "active") => r.filter((x) => x.status === status).map((x) => x.text);

// ---------- steps ----------

let patientId = "";
let userId = "";
let diabetesId = "";
let hypertensionId = "";

await step("sign in as the demo admin", async () => {
  if (!token) {
    const res = await api("POST", "/api/auth/mobile-login", { email: EMAIL, password: PASSWORD }, { auth: false });
    expect(res.status === 200 && res.json?.authToken, `mobile login answered ${res.status} ${res.json?.error ?? ""}`);
    token = res.json.authToken;
    userId = res.json.user?.id ?? "";
  }
  const [u] = await sql`SELECT id FROM users WHERE email = ${EMAIL}`;
  userId ||= u?.id ?? "";
  expect(userId, "demo admin not found in the database");
});

await step("old-style create (POST /api/patient with history text) makes rows", async () => {
  const res = await api("POST", "/api/patient", {
    id: randomUUID(),
    firstName: "E2E",
    lastName: `Phase1-${run}`,
    pmhx: "Asthma\nHypertension",
    allergies: "No allergies",
    currentMeds: "Metformin 500 mg, twice daily",
  });
  expect(res.status === 201, `POST /api/patient answered ${res.status}`);
  patientId = res.json.patient.id;
  createdPatients.push(patientId);
  notified.push(patientId);
  const problems = await rows(patientId, "problem");
  eq(lines(problems), ["Asthma", "Hypertension"], "problem rows");
  expect(problems.every((r) => r.source === "legacy_app"), "problem rows should be legacy_app");
  expect(problems.every((r) => r.recorded_by_id === userId), "recorded_by_id should be the session user");
  const allergies = await rows(patientId, "allergy");
  eq(allergies.map((r) => r.code), [NKA_CODE], "allergy rows");
  eq(lines(await rows(patientId, "medication")), ["Metformin 500 mg, twice daily"], "medication rows");
  const cols = await columns(patientId);
  eq(cols.pmhx, "Asthma\nHypertension", "pmhx summary");
  eq(cols.allergies, "No allergies", "allergies summary");
  eq(res.json.patient.pmhx, "Asthma\nHypertension", "response pmhx");
  hypertensionId = problems[1].id;
});

await step("access check: no token 401, bad id 400, unknown patient 404", async () => {
  eq((await api("GET", `/api/patient/${patientId}/list-items`, undefined, { auth: false })).status, 401, "no token");
  eq((await api("GET", `/api/patient/not-a-uuid/list-items`)).status, 400, "bad id");
  eq((await api("GET", `/api/patient/${randomUUID()}/list-items`)).status, 404, "unknown patient");
  eq((await api("GET", `/api/patient/${patientId}/list-items?kind=nonsense`)).status, 400, "unknown kind");
});

await step("GET list-items?kind=problem returns the rows", async () => {
  const res = await api("GET", `/api/patient/${patientId}/list-items?kind=problem`);
  eq(res.status, 200, "status");
  eq(res.json.items.map((i: any) => i.text), ["Asthma", "Hypertension"], "items");
  expect(res.json.items.every((i: any) => i.kind === "problem" && i.patientId === patientId), "item shape");
});

await step("create an item (coded, client id) updates the summary", async () => {
  diabetesId = randomUUID();
  const body = { items: [{ id: diabetesId, kind: "problem", text: "Type 2 diabetes", code: "E11.9", codeSystem: ICD10 }] };
  const res = await api("POST", `/api/patient/${patientId}/list-items`, body);
  eq(res.status, 201, "status");
  eq(res.json.items[0].id, diabetesId, "client id kept");
  eq(res.json.items[0].source, "clinician", "source");
  eq(res.json.items[0].recordedById, userId, "recordedById");
  expect(res.json.items[0].recordedByName, "recordedByName set");
  const again = await api("POST", `/api/patient/${patientId}/list-items`, body);
  eq(again.status, 201, "retry status");
  eq((await rows(patientId, "problem")).length, 3, "retry made no duplicate");
  const p = await api("GET", `/api/patient/${patientId}`);
  eq(p.json.patient.pmhx, "Asthma\nHypertension\nType 2 diabetes", "GET /api/patient/{id} pmhx");
});

await step("edit an item updates the summary", async () => {
  const res = await api("PATCH", `/api/patient/${patientId}/list-items/${diabetesId}`, { text: "Type 2 diabetes mellitus" });
  eq(res.status, 200, "status");
  eq(res.json.item.text, "Type 2 diabetes mellitus", "item text");
  eq((await columns(patientId)).pmhx, "Asthma\nHypertension\nType 2 diabetes mellitus", "pmhx summary");
  const bad = await api("PATCH", `/api/patient/${patientId}/list-items/${diabetesId}`, { doseText: "1 tab" });
  eq(bad.status, 400, "medicine field on a problem is refused");
});

await step("remove an item: entered_in_error, gone from the summary", async () => {
  const res = await api("DELETE", `/api/patient/${patientId}/list-items/${hypertensionId}`);
  eq(res.status, 200, "status");
  eq(res.json.item.status, "entered_in_error", "status");
  eq((await columns(patientId)).pmhx, "Asthma\nType 2 diabetes mellitus", "pmhx summary");
  const visible = await api("GET", `/api/patient/${patientId}/list-items?kind=problem`);
  eq(visible.json.items.length, 2, "GET without all");
  const all = await api("GET", `/api/patient/${patientId}/list-items?kind=problem&all=1`);
  eq(all.json.items.length, 3, "GET with all=1");
});

await step("old-style PATCH /api/patient/{id} adds a row for a new line", async () => {
  // Stale phone text: still has the removed Hypertension, lacks the web's diabetes, adds Gout.
  const res = await api("PATCH", `/api/patient/${patientId}`, { pmhx: "Asthma\nHypertension\nGout" });
  eq(res.status, 200, "status");
  const problems = await rows(patientId, "problem");
  eq(lines(problems), ["Asthma", "Type 2 diabetes mellitus", "Gout"], "active problems");
  eq(problems.find((r) => r.text === "Gout")?.source, "legacy_app", "new row source");
  eq(problems.filter((r) => r.text === "Hypertension").map((r) => r.status), ["entered_in_error"], "removed stays removed");
  eq((await columns(patientId)).pmhx, "Asthma\nType 2 diabetes mellitus\nGout", "pmhx summary");
  eq(res.json.patient.pmhx, "Asthma\nType 2 diabetes mellitus\nGout", "response pmhx");
});

await step("old-style PATCH with a line missing leaves rows and summary intact", async () => {
  const before = await rows(patientId);
  const res = await api("PATCH", `/api/patient/${patientId}`, { pmhx: "asthma", city: "Amman" });
  eq(res.status, 200, "status");
  eq(await rows(patientId), before, "rows unchanged");
  eq((await columns(patientId)).pmhx, "Asthma\nType 2 diabetes mellitus\nGout", "pmhx summary");
  eq(res.json.patient.city, "Amman", "other fields still update");
});

await step("a PowerSync re-upload (POST /api/patient, same id, stale text) changes no rows", async () => {
  const before = await rows(patientId);
  const res = await api("POST", "/api/patient", {
    id: patientId,
    firstName: "E2E",
    lastName: `Phase1-${run}`,
    pmhx: "Asthma\nHypertension",
    allergies: "No allergies",
    currentMeds: "Metformin 500 mg, twice daily",
  });
  eq(res.status, 201, "status");
  eq(await rows(patientId), before, "rows unchanged");
  eq(res.json.patient.pmhx, "Asthma\nType 2 diabetes mellitus\nGout", "response pmhx is the summary");
});

await step("old-style PATCH /api/patient (id in body) adds medicines", async () => {
  const res = await api("PATCH", "/api/patient", {
    id: patientId,
    currentMeds: "Metformin 500 mg, twice daily\nLisinopril 10 mg",
    prevMeds: "Atorvastatin 20 mg",
  });
  eq(res.status, 200, "status");
  const cols = await columns(patientId);
  eq(cols.current_meds, "Metformin 500 mg, twice daily\nLisinopril 10 mg", "current_meds summary");
  eq(cols.prev_meds, "Atorvastatin 20 mg", "prev_meds summary");
});

await step("a real allergy from an old client retires 'no known allergies'", async () => {
  const res = await api("PATCH", `/api/patient/${patientId}`, { allergies: "No allergies\nPenicillin" });
  eq(res.status, 200, "status");
  const allergies = await rows(patientId, "allergy");
  eq(allergies.map((r) => [r.code ?? r.text, r.status]), [[NKA_CODE, "inactive"], ["Penicillin", "active"]], "allergy rows");
  eq((await columns(patientId)).allergies, "Penicillin", "allergies summary");
});

await step("'no known allergies' can't be made active beside a real allergy (409)", async () => {
  const nka = (await rows(patientId, "allergy")).find((r) => r.code === NKA_CODE)!;
  const res = await api("PATCH", `/api/patient/${patientId}/list-items/${nka.id}`, { status: "active" });
  eq(res.status, 409, "status");
  eq((await rows(patientId, "allergy")).find((r) => r.id === nka.id)!.status, "inactive", "still inactive");
  eq((await columns(patientId)).allergies, "Penicillin", "allergies summary");
});

await step("making an item active again clears its end date", async () => {
  const stop = await api("PATCH", `/api/patient/${patientId}/list-items/${diabetesId}`, {
    status: "inactive",
    endDate: "2026-01-10",
  });
  eq(stop.status, 200, "resolve");
  eq(stop.json.item.endDate, "2026-01-10", "end date set");
  const again = await api("PATCH", `/api/patient/${patientId}/list-items/${diabetesId}`, { status: "active" });
  eq(again.status, 200, "reactivate");
  eq(again.json.item.endDate, null, "end date cleared");
});

await step("publish a draft: its text becomes rows", async () => {
  const draft = await api("POST", "/api/patient/drafts", {
    firstName: "E2E",
    lastName: `Draft-${run}`,
    allergies: "Latex; Sulfa drugs",
    currentMeds: "Amlodipine 5 mg",
  });
  eq(draft.status, 201, "draft status");
  const draftId = draft.json.data.id;
  createdPatients.push(draftId);
  const pub = await api("POST", "/api/patient/drafts/publish", { draftId });
  eq(pub.status, 201, "publish status");
  eq(pub.json.data.id, draftId, "patient keeps the draft id");
  const r = await rows(draftId);
  eq(r.map((x) => [x.kind, x.text, x.source]), [
    ["allergy", "Latex", "clinician"],
    ["allergy", "Sulfa drugs", "clinician"],
    ["medication", "Amlodipine 5 mg", "clinician"],
  ], "rows");
  const cols = await columns(draftId);
  eq([cols.allergies, cols.current_meds], ["Latex\nSulfa drugs", "Amlodipine 5 mg"], "summaries");
  eq(pub.json.data.allergies, "Latex\nSulfa drugs", "response allergies");
  const [left] = await sql`SELECT count(*)::int AS n FROM patient_drafts WHERE id = ${draftId}`;
  eq(left.n, 0, "draft deleted");
});

await step("publish a draft with a surgery date and a family relation (Q68)", async () => {
  // The web form keeps them in the draft's text as a tag at the end of the line.
  const draft = await api("POST", "/api/patient/drafts", {
    firstName: "E2E",
    lastName: `DraftDetails-${run}`,
    pshx: "Appendectomy [date: 2019-04-01]\nHernia repair",
    famhx: "Diabetes [relation: Mother]",
  });
  eq(draft.status, 201, "draft status");
  const draftId = draft.json.data.id;
  createdPatients.push(draftId);
  const pub = await api("POST", "/api/patient/drafts/publish", { draftId });
  eq(pub.status, 201, "publish status");
  const r = await sql`
    SELECT kind, text, start_date::text AS start_date, relation, source
    FROM patient_list_items WHERE patient_id = ${draftId} ORDER BY created_at, id`;
  eq(r.map((x: any) => [x.kind, x.text, x.start_date, x.relation, x.source]), [
    ["surgery", "Appendectomy", "2019-04-01", null, "clinician"],
    ["surgery", "Hernia repair", null, null, "clinician"],
    ["family_history", "Diabetes", null, "Mother", "clinician"],
  ], "rows");
  const cols = await columns(draftId);
  eq([cols.pshx, cols.famhx], ["Appendectomy\nHernia repair", "Diabetes"], "summaries");
});

await step("POST /api/patient with listItems creates clinician rows", async () => {
  const res = await api("POST", "/api/patient", {
    firstName: "E2E",
    lastName: `Items-${run}`,
    listItems: [
      { kind: "surgery", text: "Appendectomy", startDate: "2019-04-01" },
      { kind: "family_history", text: "Breast cancer", relation: "mother" },
    ],
  });
  eq(res.status, 201, "status");
  const id = res.json.patient.id;
  createdPatients.push(id);
  notified.push(id);
  eq((await rows(id)).map((r) => [r.kind, r.source]), [["surgery", "clinician"], ["family_history", "clinician"]], "rows");
  eq([res.json.patient.pshx, res.json.patient.famhx], ["Appendectomy", "Breast cancer"], "summaries");
});

await step("text written straight to a column (seed, old restore) is kept as rows", async () => {
  // Simulate a writer that bypasses the rows: a patient with old text and no rows.
  const id = randomUUID();
  await sql`
    INSERT INTO patients (id, first_name, last_name, pmhx, allergies)
    VALUES (${id}, 'E2E', ${`Direct-${run}`}, ${"Epilepsy\nMigraine"}, ${"Peanuts"})`;
  createdPatients.push(id);
  const res = await api("PATCH", `/api/patient/${id}`, { pmhx: "Epilepsy\nAnaemia" });
  eq(res.status, 200, "status");
  const r = await rows(id);
  eq(r.map((x) => [x.kind, x.text, x.source]), [
    ["problem", "Epilepsy", "legacy_text"],
    ["problem", "Migraine", "legacy_text"],
    ["allergy", "Peanuts", "legacy_text"],
    ["problem", "Anaemia", "legacy_app"],
  ], "rows");
  const cols = await columns(id);
  eq([cols.pmhx, cols.allergies], ["Epilepsy\nMigraine\nAnaemia", "Peanuts"], "summaries");
});

await step("old phone CSV payloads (Q46): 'Unknown' and 'None' make no rows, 'No allergies' stays", async () => {
  // Exactly what builds before P5-C post per CSV row: currentMeds `|| undefined` and the
  // allergies cell, which their parser had already turned into "Unknown" when empty.
  const base = {
    gender: "Female",
    language: "English",
    chiefComplaint: "Chronic back pain",
    city: "Ramallah",
    country: "Palestine - West Bank",
    phone: { countryCode: "+970", phoneNumber: "598765432" },
    specialty: "Spine",
    status: "Pre-Op / Not Cleared",
  };
  const cases: Array<[string, Record<string, string>, string[][]]> = [
    ["template", { currentMeds: "None", allergies: "No allergies" }, [["allergy", "No known allergies", NKA_CODE]]],
    ["empty", { allergies: "Unknown" }, []],
    ["filled", { currentMeds: "Ibuprofen", allergies: "Penicillin" }, [["allergy", "Penicillin", ""], ["medication", "Ibuprofen", ""]]],
  ];
  for (const [name, cells, expected] of cases) {
    const res = await api("POST", "/api/patient", {
      ...base,
      firstName: "E2E",
      lastName: `OldCsv-${name}-${run}`,
      dob: "1985-06-20",
      ...cells,
    });
    eq(res.status, 201, `${name}: status`);
    const id = res.json.patient.id;
    createdPatients.push(id);
    notified.push(id);
    const got = (await rows(id)).map((r) => [r.kind, r.text, r.code ?? ""]);
    eq(got.sort(), [...expected].sort(), `${name}: rows`);
    const cols = await columns(id);
    if (name === "empty") eq([cols.allergies, cols.current_meds], [null, null], "empty: summaries");
  }
  // An old chart edit typing "None" under medicines adds nothing either.
  const id = createdPatients[createdPatients.length - 2];
  const res = await api("PATCH", `/api/patient/${id}`, { currentMeds: "None", allergies: "Unknown" });
  eq(res.status, 200, "patch status");
  eq((await rows(id)).length, 0, "rows after old-chart PATCH");
});

await step("gender (Q90): web form's flag requires it; older clients without it still create", async () => {
  const missing = await api("POST", "/api/patient", { firstName: "E2E", lastName: `NoGender-${run}`, requireGender: true });
  eq(missing.status, 400, "web create without gender");
  eq(missing.json.field, "gender", "names the field");
  const bad = await api("POST", "/api/patient", { firstName: "E2E", lastName: `BadGender-${run}`, gender: "M" });
  eq(bad.status, 400, "a value outside patient_gender");
  const web = await api("POST", "/api/patient", {
    firstName: "E2E", lastName: `Gender-${run}`, gender: "Prefer not to say", requireGender: true,
  });
  eq(web.status, 201, "web create with gender");
  createdPatients.push(web.json.patient.id);
  notified.push(web.json.patient.id);
  eq(web.json.patient.gender, "Prefer not to say", "gender stored");
  const old = await api("POST", "/api/patient", { firstName: "E2E", lastName: `OldApp-${run}`, gender: "" });
  eq(old.status, 201, "older client, empty gender");
  createdPatients.push(old.json.patient.id);
  notified.push(old.json.patient.id);
  eq(old.json.patient.gender, null, "stored as no gender");
  const draft = await api("POST", "/api/patient/drafts", { firstName: "E2E", lastName: `DraftGender-${run}` });
  const draftId = draft.json.data.id;
  createdPatients.push(draftId);
  const refused = await api("POST", "/api/patient/drafts/publish", { draftId, requireGender: true });
  eq(refused.status, 400, "publish from the web form without gender");
  const pub = await api("POST", "/api/patient/drafts/publish", { draftId, gender: "Female", requireGender: true });
  eq(pub.status, 201, "publish with gender");
  eq(pub.json.data.gender, "Female", "published gender");
});

// ---------- cleanup + total ----------

try {
  // POST /api/patient notifies Triage staff without waiting; let those rows land first so the
  // delete doesn't race them (poll, don't sleep).
  for (let i = 0; i < 50 && notified.length; i++) {
    const [n] = await sql`
      SELECT count(DISTINCT patient_id)::int AS n FROM notifications WHERE patient_id IN ${sql(notified)}`;
    if (n.n >= notified.length) break;
    await Bun.sleep(100);
  }
  if (createdPatients.length) {
    await sql`DELETE FROM patients WHERE id IN ${sql(createdPatients)}`;
  }
} catch (err) {
  console.log(`(cleanup failed: ${err instanceof Error ? err.message : err})`);
}
await sql.close();

console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-1: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);

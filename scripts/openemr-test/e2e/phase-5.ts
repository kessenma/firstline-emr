// Phase 5 end-to-end check: the phone's list uploads, replayed with the phone's own code
// (apps/mobile/src/services/powersync/listItemUpload.ts and uploadRoutes.ts, the shared sync
// helpers), against a running Firstline web server and its database; with POWERSYNC_URL also
// the `clinical_lists` sync bucket as a phone receives it. Scratch stacks only (made-up data; it
// creates and then deletes its own test patients).
//
//   BASE_URL=http://localhost:3485 DATABASE_URL=postgres://… [POWERSYNC_URL=http://localhost:6085] \
//     bun scripts/openemr-test/e2e/phase-5.ts
//
// Local stack with PowerSync: scripts/openemr-test/powersync/up.sh (its README). Sign-in: the
// mobile login route, as the phone signs in (E2E_EMAIL, default amira@demo.firstline.local;
// E2E_PASSWORD, default DEMO_PASSWORD or the seed's public default). The login's PowerSync
// token reads the sync stream. Prints one PASS/FAIL line per step and a total; exits 1 when any
// step fails. Safe to run again.

import { SQL } from "bun";
import { randomUUID } from "node:crypto";
import {
  buildListItemRequest,
  uploadListItemChange,
  type ListItemChange,
  type ListItemUploadDeps,
} from "../../../apps/mobile/src/services/powersync/listItemUpload";
import { UploadRefusedError } from "../../../apps/mobile/src/services/powersync/uploadOutcome";
import { groupChangesByTable, UploadRetryError } from "../../../apps/mobile/src/services/powersync/uploadRoutes";
import {
  listItemFromSyncRow,
  noKnownAllergiesInput,
  statusChange,
  syncColumnsFromUpdate,
  syncRowFromInput,
  todayISO,
  type ListItemInput,
  type UpdateListItemRequest,
} from "../../../packages/shared/src/clinical/index";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3485").replace(/\/$/, "");
const POWERSYNC_URL = (process.env.POWERSYNC_URL ?? "").replace(/\/$/, "");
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
const notified: string[] = [];
let token = "";
let powerSyncToken = "";
let userId = "";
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

async function api(method: string, path: string, body?: unknown, auth = true) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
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

/** The phone's local patient_list_items table, as far as the replay needs it. */
const localRows = new Map<string, Record<string, string | null>>();
/** Patient creates still in the batch being uploaded (the connector's isPatientPending). */
const pendingPatients = new Set<string>();
const notFoundAttempts = new Map<string, number>();
const logLines: string[] = [];

function deps(over: Partial<ListItemUploadDeps> = {}): ListItemUploadDeps {
  return {
    fetch: (url, init) => fetch(url, init),
    apiUrl: (path) => `${BASE_URL}/api${path}`,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    loadLocalRow: async (id) => localRows.get(id) ?? null,
    isPatientPending: (patientId) => pendingPatients.has(patientId),
    notFoundAttempts,
    log: { log: (m: string) => logLines.push(m), warn: (m: string) => logLines.push(m) },
    ...over,
  };
}

/** Phone: add an item locally (syncRowFromInput) → the PUT change PowerSync queues. */
function localInsert(input: ListItemInput, patientId: string): ListItemChange {
  const row = syncRowFromInput(input, patientId, new Date().toISOString());
  const { id, ...cols } = row;
  localRows.set(id, { ...cols });
  // PowerSync's PUT opData holds the inserted columns; nulls are left out like an INSERT that
  // doesn't name them (the phone's insert names them all; both shapes must work).
  const opData = Object.fromEntries(Object.entries(cols).filter(([, v]) => v !== null));
  return { op: "PUT", id, opData };
}

/** Phone: edit an item locally (syncColumnsFromUpdate) → the PATCH change (changed columns). */
function localUpdate(id: string, update: UpdateListItemRequest): ListItemChange {
  const cols = syncColumnsFromUpdate(update, new Date().toISOString());
  const row = localRows.get(id);
  expect(row, `no local row ${id}`);
  Object.assign(row, cols);
  return { op: "PATCH", id, opData: cols };
}

/** "refused": the server refused the change for good (the phone drops it and lists it). */
async function upload(change: ListItemChange, over?: Partial<ListItemUploadDeps>): Promise<"done" | "skip" | "refused"> {
  try {
    return await uploadListItemChange(change, deps(over));
  } catch (err) {
    if (err instanceof UploadRefusedError) return "refused";
    throw err;
  }
}

/** The connector's request for a patients PUT: snake_case → camelCase, plus the id. */
async function uploadPatientCreate(id: string, opData: Record<string, unknown>) {
  const body: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(opData)) body[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = v;
  return api("POST", "/api/patient", body);
}

interface DbRow {
  id: string;
  kind: string;
  text: string;
  status: string;
  source: string;
  code: string | null;
  dose_text: string | null;
  note: string | null;
  end_date: string | null;
  recorded_by_id: string | null;
}
async function dbRows(patientId: string): Promise<DbRow[]> {
  return sql`
    SELECT id, kind, text, status, source, code, dose_text, note, end_date::text AS end_date, recorded_by_id
    FROM patient_list_items WHERE patient_id = ${patientId} ORDER BY created_at, id`;
}
async function dbRow(id: string): Promise<DbRow | undefined> {
  const [r] = await sql`
    SELECT id, kind, text, status, source, code, dose_text, note, end_date::text AS end_date, recorded_by_id
    FROM patient_list_items WHERE id = ${id}`;
  return r;
}
async function summaries(patientId: string) {
  const [p] = await sql`
    SELECT pmhx, pshx, famhx, allergies, current_meds, prev_meds FROM patients WHERE id = ${patientId}`;
  return p as Record<string, string | null>;
}

async function newPatient(lastName: string): Promise<string> {
  const res = await api("POST", "/api/patient", { id: randomUUID(), firstName: "E2E", lastName });
  expect(res.status === 201, `POST /api/patient answered ${res.status}`);
  createdPatients.push(res.json.patient.id);
  notified.push(res.json.patient.id);
  return res.json.patient.id;
}

// ---------- sync stream (POWERSYNC_URL) ----------

interface StreamOp {
  op: string;
  object_type?: string;
  object_id?: string;
  data?: string;
  bucket: string;
}
const stream = {
  ops: [] as StreamOp[],
  checkpoints: 0,
  error: "" as string,
  reader: null as ReadableStreamDefaultReader<Uint8Array> | null,
};

async function openStream() {
  const res = await fetch(`${POWERSYNC_URL}/sync/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Token ${powerSyncToken}` },
    body: JSON.stringify({ buckets: [], include_checksum: true, raw_data: true, client_id: `phase-5-${run}` }),
  });
  if (!res.ok || !res.body) throw new Check(`sync stream answered ${res.status}`);
  stream.reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  (async () => {
    try {
      for (;;) {
        const chunk = await stream.reader!.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line);
          if (msg.data) {
            const bucket = String(msg.data.bucket).replace(/^\d+#/, "").replace(/\[.*$/, "");
            for (const op of msg.data.data ?? []) stream.ops.push({ ...op, bucket });
          }
          if (msg.checkpoint_complete) stream.checkpoints++;
        }
      }
    } catch (err) {
      if (!String(err).includes("cancel")) stream.error = String(err);
    }
  })();
}

async function waitFor<T>(what: string, fn: () => T | undefined | false, ms = 20_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (stream.error) throw new Check(`${what}: stream failed: ${stream.error}`);
    if (Date.now() > deadline) throw new Check(`${what}: not within ${ms / 1000} s`);
    await Bun.sleep(100);
  }
}

/** The bucket's current state: last op per object id wins (PUT keeps, REMOVE drops). */
function bucketState(bucket: string, objectType = "patient_list_items"): Map<string, Record<string, unknown>> {
  const state = new Map<string, Record<string, unknown>>();
  for (const op of stream.ops) {
    if (op.bucket !== bucket || !op.object_id || op.object_type !== objectType) continue;
    if (op.op === "PUT") state.set(op.object_id, typeof op.data === "string" ? JSON.parse(op.data) : {});
    else if (op.op === "REMOVE") state.delete(op.object_id);
  }
  return state;
}

// ---------- steps ----------

let patientId = "";
let metforminId = "";
let asthmaId = "";

await step("sign in as the phone does (mobile login, PowerSync token)", async () => {
  const res = await api("POST", "/api/auth/mobile-login", { email: EMAIL, password: PASSWORD }, false);
  expect(res.status === 200 && res.json?.authToken, `mobile login answered ${res.status}`);
  token = res.json.authToken;
  powerSyncToken = res.json.powerSyncToken ?? "";
  const [u] = await sql`SELECT id FROM users WHERE email = ${EMAIL}`;
  userId = res.json.user?.id ?? u?.id ?? "";
  expect(userId, "user not found in the database");
  patientId = await newPatient(`Phase5-${run}`);
});

await step("add a medicine: the phone's POST creates a clinician row and the summary", async () => {
  const change = localInsert({ kind: "medication", text: "Metformin 500 mg", doseText: "1 tab twice daily" }, patientId);
  metforminId = change.id;
  const plan = buildListItemRequest(change.op, change.id, change.opData, null);
  expect(plan.kind === "request", "insert should make a request");
  eq([plan.request.method, plan.request.path], ["POST", `/patient/${patientId}/list-items`], "request");
  const item = (plan.request.body as { items: Record<string, unknown>[] }).items[0];
  for (const banned of ["patientId", "source", "createdAt", "updatedAt", "recordedById", "recordedByName"]) {
    expect(!(banned in item), `body must not carry ${banned}`);
  }
  eq(await upload(change), "done", "outcome");
  const row = await dbRow(metforminId);
  expect(row, "row not on the server");
  eq([row.kind, row.text, row.dose_text, row.source, row.status], ["medication", "Metformin 500 mg", "1 tab twice daily", "clinician", "active"], "row");
  eq(row.recorded_by_id, userId, "recorded_by_id is the phone's user");
  eq((await summaries(patientId)).current_meds, "Metformin 500 mg", "current_meds summary");
});

await step("the same create again (retry) returns the row and makes no duplicate", async () => {
  const change = { op: "PUT", id: metforminId, opData: { ...localRows.get(metforminId)! } };
  eq(await upload(change), "done", "outcome");
  eq((await dbRows(patientId)).filter((r) => r.kind === "medication").length, 1, "medication rows");
});

await step("edit: only the changed fields go, the summary follows", async () => {
  const change = localUpdate(metforminId, { text: "Metformin 1000 mg" });
  const plan = buildListItemRequest(change.op, change.id, change.opData, localRows.get(metforminId));
  expect(plan.kind === "request", "update should make a request");
  eq(plan.request.method, "PATCH", "method");
  eq(plan.request.body, { text: "Metformin 1000 mg" }, "body (no updatedAt, no other fields)");
  eq(await upload(change), "done", "outcome");
  const row = await dbRow(metforminId);
  eq([row?.text, row?.dose_text], ["Metformin 1000 mg", "1 tab twice daily"], "row");
  eq((await summaries(patientId)).current_meds, "Metformin 1000 mg", "current_meds summary");
});

await step("stale offline edit after a web edit: the later edit wins per field", async () => {
  // Web (online) changes the dose and the note; the phone, offline and not yet synced, changes
  // the text and the note. The phone uploads later.
  const web = await api("PATCH", `/api/patient/${patientId}/list-items/${metforminId}`, {
    doseText: "1 tab daily",
    note: "web note",
  });
  eq(web.status, 200, "web edit");
  const change = localUpdate(metforminId, { text: "Metformin XR 1000 mg", note: "phone note" });
  eq(await upload(change), "done", "outcome");
  const row = await dbRow(metforminId);
  eq(
    [row?.text, row?.dose_text, row?.note],
    ["Metformin XR 1000 mg", "1 tab daily", "phone note"],
    "text and note from the phone (later), dose from the web (the phone didn't touch it)",
  );
});

await step("a coded problem from web keeps its code when the phone edits the text", async () => {
  asthmaId = randomUUID();
  const web = await api("POST", `/api/patient/${patientId}/list-items`, {
    items: [{ id: asthmaId, kind: "problem", text: "Asthma", code: "J45.909", codeSystem: ICD10 }],
  });
  eq(web.status, 201, "web create");
  localRows.set(asthmaId, { patient_id: patientId, kind: "problem", text: "Asthma", code: "J45.909" });
  eq(await upload(localUpdate(asthmaId, { text: "Asthma, mild" })), "done", "outcome");
  const row = await dbRow(asthmaId);
  eq([row?.text, row?.code], ["Asthma, mild", "J45.909"], "row");
});

await step("stop a medicine (inactive, end date today) and make it active again", async () => {
  const today = todayISO();
  const item = listItemFromSyncRow({ id: metforminId, ...(localRows.get(metforminId) as any) });
  const stop = statusChange(item, today);
  eq(await upload(localUpdate(metforminId, stop)), "done", "stop");
  let row = await dbRow(metforminId);
  eq([row?.status, row?.end_date], ["inactive", today], "stopped row");
  const s = await summaries(patientId);
  expect(!(s.current_meds ?? "").includes("Metformin"), "no longer a current medicine");
  expect((s.prev_meds ?? "").includes("Metformin XR 1000 mg"), "now a previous medicine");
  const again = statusChange(listItemFromSyncRow({ id: metforminId, ...(localRows.get(metforminId) as any) }), today);
  eq(await upload(localUpdate(metforminId, again)), "done", "make active");
  row = await dbRow(metforminId);
  eq([row?.status, row?.end_date], ["active", null], "active again, end date cleared");
});

await step("remove: status entered_in_error, gone from the summary", async () => {
  const change = localUpdate(asthmaId, { status: "entered_in_error" });
  eq(await upload(change), "done", "outcome");
  eq((await dbRow(asthmaId))?.status, "entered_in_error", "status");
  eq((await summaries(patientId)).pmhx ?? "", "", "pmhx summary");
  const del = await upload({ op: "DELETE", id: asthmaId });
  eq(del, "skip", "a local DELETE is skipped");
});

await step("no known allergies; a real allergy retires it; making it active again is dropped (409)", async () => {
  const nka = localInsert(noKnownAllergiesInput(), patientId);
  eq(await upload(nka), "done", "nka");
  eq((await dbRow(nka.id))?.code, NKA_CODE, "nka row");
  eq((await summaries(patientId)).allergies, "No allergies", "allergies summary (the bridge's wording)");
  // A real allergy (e.g. queued offline before the phone saw the "no known allergies" row):
  // the server keeps it and marks "no known allergies" inactive.
  const real = localInsert({ kind: "allergy", text: "Penicillin", severity: "severe" }, patientId);
  eq(await upload(real), "done", "real allergy");
  eq((await dbRow(nka.id))?.status, "inactive", "nka retired by the server");
  eq((await summaries(patientId)).allergies, "Penicillin", "allergies summary");
  // A stale phone making "no known allergies" active again beside it: refused for good, dropped.
  eq(await upload(localUpdate(nka.id, { status: "active" })), "refused", "nka active beside a real allergy");
  eq((await dbRow(nka.id))?.status, "inactive", "still inactive");
});

await step("refused (400) is dropped; 401 and network errors are retried", async () => {
  const bad = localUpdate(metforminId, { relation: "mother" } as UpdateListItemRequest);
  eq(await upload(bad), "refused", "relation on a medicine");
  let retried = false;
  try {
    await upload(localUpdate(metforminId, { note: "x" }), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    retried = err instanceof UploadRetryError;
  }
  expect(retried, "no token: retry");
  retried = false;
  try {
    await upload(localUpdate(metforminId, { note: "y" }), { apiUrl: (p) => `http://127.0.0.1:9/api${p}` });
  } catch (err) {
    retried = err instanceof UploadRetryError;
  }
  expect(retried, "network error: retry");
  expect(!logLines.some((l) => /Metformin|Penicillin|Asthma/.test(l)), "logs carry no item text");
});

let newPatientId = "";
await step("a patient created offline with items: batch order puts the patient first", async () => {
  newPatientId = randomUUID();
  createdPatients.push(newPatientId);
  notified.push(newPatientId);
  // The phone's queue: an item for an existing patient, the new patient, an item for it.
  const existingItem = { table: "patient_list_items", ...localInsert({ kind: "surgery", text: "Appendectomy" }, patientId) };
  const patient = {
    table: "patients",
    op: "PUT",
    id: newPatientId,
    opData: { first_name: "E2E", last_name: `Offline-${run}`, gender: "Female" } as Record<string, unknown>,
  };
  const newItem = {
    table: "patient_list_items",
    ...localInsert({ kind: "allergy", text: "Latex", reaction: "rash", severity: "mild" }, newPatientId),
  };
  const grouped = groupChangesByTable([existingItem, patient, newItem]);
  eq([...grouped.keys()], ["patients", "patient_list_items"], "upload order");
  // Without that order the item would reach the server first: 404, retried while the patient is pending.
  pendingPatients.add(newPatientId);
  let retried = false;
  try {
    await upload(newItem);
  } catch (err) {
    retried = err instanceof UploadRetryError;
  }
  expect(retried, "item before its patient: 404 is retried while the patient is pending");
  for (const [table, changes] of grouped) {
    for (const c of changes) {
      if (table === "patients") {
        const res = await uploadPatientCreate(c.id, c.opData as Record<string, unknown>);
        eq(res.status, 201, "patient create");
        pendingPatients.delete(c.id);
      } else {
        eq(await upload(c), "done", `item ${c.id}`);
      }
    }
  }
  const rows = await dbRows(newPatientId);
  eq(rows.map((r) => [r.kind, r.text, r.source]), [["allergy", "Latex", "clinician"]], "new patient's rows");
  const [p] = await sql`SELECT allergies, mrn FROM patients WHERE id = ${newPatientId}`;
  eq(p.allergies, "Latex", "allergies summary");
  expect(typeof p.mrn === "number" || typeof p.mrn === "bigint" || typeof p.mrn === "string", "record number assigned");
  eq((await dbRows(patientId)).filter((r) => r.kind === "surgery").map((r) => r.text), ["Appendectomy"], "existing patient's surgery");
});

await step("old app: PATCH /api/patient/{id} with history text still adds a legacy_app row", async () => {
  const before = await summaries(patientId);
  const res = await api("PATCH", `/api/patient/${patientId}`, {
    currentMeds: `${before.current_meds ?? ""}\nLisinopril 10 mg`.trim(),
  });
  eq(res.status, 200, "status");
  const rows = await dbRows(patientId);
  const lis = rows.find((r) => r.text === "Lisinopril 10 mg");
  eq([lis?.kind, lis?.source, lis?.status], ["medication", "legacy_app", "active"], "new row");
  eq(rows.filter((r) => r.text.startsWith("Metformin")).length, 1, "existing medicine not duplicated");
  expect((await summaries(patientId)).current_meds?.includes("Lisinopril 10 mg"), "summary has it");
});

await step("old app: a patient created with history text gets rows", async () => {
  const id = randomUUID();
  createdPatients.push(id);
  notified.push(id);
  const res = await uploadPatientCreate(id, {
    first_name: "E2E",
    last_name: `OldApp-${run}`,
    allergies: "Sulfa drugs",
    current_meds: "Amlodipine 5 mg\nAspirin 81 mg",
  });
  eq(res.status, 201, "status");
  eq((await dbRows(id)).map((r) => [r.kind, r.text, r.source]), [
    ["allergy", "Sulfa drugs", "legacy_app"],
    ["medication", "Amlodipine 5 mg", "legacy_app"],
    ["medication", "Aspirin 81 mg", "legacy_app"],
  ], "rows");
});

if (POWERSYNC_URL) {
  let streamItemId = "";
  await step("sync stream: clinical_lists matches the database at the first checkpoint", async () => {
    expect(powerSyncToken, "mobile login gave no PowerSync token");
    await openStream();
    await waitFor("first checkpoint", () => stream.checkpoints >= 1, 60_000);
    // Writes made just before may land a checkpoint later (replication lag): poll, then compare.
    const [n] = await sql`SELECT count(*)::int AS n FROM patient_list_items WHERE status <> 'entered_in_error'`;
    await waitFor("bucket catches up", () => bucketState("clinical_lists").size === n.n).catch(() => {});
    const state = bucketState("clinical_lists");
    eq(state.size, n.n, "rows in the bucket vs active+inactive rows in the database");
    expect(!state.has(asthmaId), "a removed (entered_in_error) row is not in the bucket");
    const met = state.get(metforminId);
    expect(met, "this run's medicine is in the bucket");
    eq([met.patient_id, met.kind, met.dose_text], [patientId, "medication", "1 tab daily"], "row columns");
    // Visits and their readings ride in the same bucket (Q88).
    const objectTypes = new Set(stream.ops.filter((o) => o.bucket === "clinical_lists").map((o) => o.object_type));
    expect(objectTypes.has("patient_list_items"), "list rows in the bucket");
    eq(
      [...objectTypes].filter((t) => !["patient_list_items", "patient_encounters", "patient_observations"].includes(t)),
      [],
      "object types besides list rows, visits and readings",
    );
  });

  await step("sync stream: an item added on the server reaches the bucket", async () => {
    streamItemId = randomUUID();
    const res = await api("POST", `/api/patient/${patientId}/list-items`, {
      items: [{ id: streamItemId, kind: "family_history", text: "Diabetes", relation: "father" }],
    });
    eq(res.status, 201, "create");
    const row = await waitFor("PUT op for the new row", () => bucketState("clinical_lists").get(streamItemId));
    eq([row.relation, row.source, row.recorded_by_id], ["father", "clinician", userId], "synced row");
  });

  await step("sync stream: an edit reaches the bucket, a removed item leaves it", async () => {
    const edit = await api("PATCH", `/api/patient/${patientId}/list-items/${streamItemId}`, { text: "Type 2 diabetes" });
    eq(edit.status, 200, "edit");
    await waitFor("edited row", () => bucketState("clinical_lists").get(streamItemId)?.text === "Type 2 diabetes");
    const del = await api("DELETE", `/api/patient/${patientId}/list-items/${streamItemId}`);
    eq(del.status, 200, "remove");
    await waitFor("REMOVE op", () =>
      stream.ops.some((o) => o.bucket === "clinical_lists" && o.object_id === streamItemId && o.op === "REMOVE"),
    );
    expect(!bucketState("clinical_lists").has(streamItemId), "row gone from the bucket");
  });

  await stream.reader?.cancel().catch(() => {});
} else {
  console.log("SKIP  sync stream checks (set POWERSYNC_URL)");
}

// ---------- cleanup + total ----------

try {
  for (let i = 0; i < 50 && notified.length; i++) {
    const [n] = await sql`
      SELECT count(DISTINCT patient_id)::int AS n FROM notifications WHERE patient_id IN ${sql(notified)}`;
    if (n.n >= notified.length) break;
    await Bun.sleep(100);
  }
  if (createdPatients.length) await sql`DELETE FROM patients WHERE id IN ${sql(createdPatients)}`;
} catch (err) {
  console.log(`(cleanup failed: ${err instanceof Error ? err.message : err})`);
}
await sql.close();

console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-5: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);

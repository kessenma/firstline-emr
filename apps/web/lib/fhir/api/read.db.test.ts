// The FHIR API's read, search, Group, metadata, rate limit and usage (Phase 7, P7-B) against a real
// Postgres. Runs only when FHIRAPI_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`, `bun scripts/load-codes.ts --startup` and
// `bun scripts/seed-demo.ts`. It adds made-up missions, patients and API clients and removes them.
//
//   FHIRAPI_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/read.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { Bundle, FhirResource } from "fhir/r4";
import { patientFieldId, PATIENT_FIELD, rxLineId, organizationId } from "../ids";
import { bmiObservationId } from "../mappers/observation";
import { medOrderLineId } from "../mappers/medOrder";
import { API_RESOURCE_TYPES } from "./types";
import type { GuardHooks } from "./guard";

const url = process.env.FHIRAPI_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const SERVER = "https://emr.example.org";
const BASE = `${SERVER}/api/fhir`;
const NAME = "Zz7b";
const ALL_SCOPES = API_RESOURCE_TYPES.map((t) => `system/${t}.rs`).join(" ");

describe.skipIf(!url)("FHIR API read and search on a scratch database (P7-B)", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let handlers: typeof import("./handlers");
  let read: typeof import("./read");
  let search: typeof import("./search");
  let metadata: typeof import("./metadata");
  let rate: typeof import("./rate");
  let usage: typeof import("./usage");
  let rules: typeof import("./rules");
  let support: typeof import("./testSupport");
  let guard: typeof import("./guard");
  let deletions: typeof import("./deletions");
  let index: typeof import("./derivedIndex");

  const clients: string[] = [];
  const patientIds: string[] = [];
  const missionIds: string[] = [];
  const logged: string[] = [];
  const original = { log: console.log, error: console.error, warn: console.warn, info: console.info };

  let missionA: string;
  let missionB: string;
  let adminId: string;
  const pA = { id: "", itemId: "", errorItemId: "", visitId: "", noteId: "", draftId: "", medOrderId: "", lineUuid: "", rxId: "", obsIds: [] as string[] };
  let pB: string;
  let pN: string;
  const tok = { all: "", a: "", b: "", narrow: "", revoked: "" };

  let hooks: GuardHooks;

  beforeAll(async () => {
    for (const k of ["log", "error", "warn", "info"] as const) {
      console[k] = (...args: unknown[]) => {
        logged.push(args.map((a) => (a instanceof Error ? `${a.name} ${a.message}` : String(a))).join(" "));
      };
    }
    pool = new Pool({ connectionString: url, max: 10 });
    db = drizzle(pool, { schema });
    handlers = await import("./handlers");
    read = await import("./read");
    search = await import("./search");
    metadata = await import("./metadata");
    rate = await import("./rate");
    usage = await import("./usage");
    rules = await import("./rules");
    support = await import("./testSupport");
    guard = await import("./guard");
    deletions = await import("./deletions");
    index = await import("./derivedIndex");
    hooks = { usage: (e) => usage.recordUsage(db, e) };

    const [admin] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, "amira@demo.firstline.local"));
    adminId = admin.id;
    const ms = await db
      .insert(schema.missions)
      .values([
        { name: `${NAME} mission A`, country: "Made-up Land" },
        { name: `${NAME} mission B`, country: "Made-up Land" },
      ])
      .returning({ id: schema.missions.id });
    [missionA, missionB] = ms.map((m) => m.id);
    missionIds.push(missionA, missionB);

    const [a] = await db
      .insert(schema.patients)
      .values({ firstName: "Ada", lastName: `${NAME} Testperson`, gender: "Female", diagnosis: "Made-up diagnosis", smokeCount: "5", missionId: missionA })
      .returning({ id: schema.patients.id });
    pA.id = a.id;
    const [b] = await db
      .insert(schema.patients)
      .values({ firstName: "Ben", lastName: `${NAME} Testperson`, gender: "Male", diagnosis: "Made-up other diagnosis", missionId: missionB })
      .returning({ id: schema.patients.id });
    pB = b.id;
    const [n] = await db
      .insert(schema.patients)
      .values({ firstName: "Nia", lastName: `${NAME} Testperson`, gender: "Female" })
      .returning({ id: schema.patients.id });
    pN = n.id;
    patientIds.push(pA.id, pB, pN);

    const items = await db
      .insert(schema.patientListItems)
      .values([
        { patientId: pA.id, kind: "problem", text: "Made-up problem" },
        { patientId: pA.id, kind: "problem", text: "Made-up mistake", status: "entered_in_error" },
        { patientId: pB, kind: "problem", text: "Made-up problem of B" },
      ])
      .returning({ id: schema.patientListItems.id });
    pA.itemId = items[0].id;
    pA.errorItemId = items[1].id;
    const [visit] = await db
      .insert(schema.patientEncounters)
      .values({ patientId: pA.id, class: "AMB", status: "finished", startAt: new Date("2026-12-01T09:00:00Z") })
      .returning({ id: schema.patientEncounters.id });
    pA.visitId = visit.id;
    const obs = await db
      .insert(schema.patientObservations)
      .values([
        { patientId: pA.id, encounterId: visit.id, category: "vital_signs", codeSystem: "http://loinc.org", code: "8302-2", text: "Height", valueNum: 170, unit: "cm", effectiveAt: new Date("2026-12-01T09:05:00Z") },
        { patientId: pA.id, encounterId: visit.id, category: "vital_signs", codeSystem: "http://loinc.org", code: "29463-7", text: "Weight", valueNum: 70, unit: "kg", effectiveAt: new Date("2026-12-01T09:05:00Z") },
        ...Array.from({ length: 6 }, (_, i) => ({
          patientId: pA.id,
          category: "laboratory" as const,
          text: `Made-up lab ${i}`,
          valueNum: i,
          unit: "mg/dL",
          effectiveAt: new Date(`2026-12-0${i + 1}T08:00:00Z`),
        })),
      ])
      .returning({ id: schema.patientObservations.id });
    pA.obsIds = obs.map((o) => o.id);
    const notes = await db
      .insert(schema.notes)
      .values([
        { patientId: pA.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: false },
        { patientId: pA.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: true },
      ])
      .returning({ id: schema.notes.id });
    pA.noteId = notes[0].id;
    pA.draftId = notes[1].id;
    pA.lineUuid = randomUUID();
    const [order] = await db
      .insert(schema.medOrders)
      .values({
        doctorSpecialty: "Made-up",
        prescribingDr: "Made-up Doctor",
        drEmail: "made-up@example.invalid",
        drId: adminId,
        patientName: "Made-up",
        patientPhone: "000",
        patientCity: "Made-up City",
        patientCountry: "Made-up Land",
        patientId: pA.id,
        medications: [
          { _id: "1", medication: "Made-up syrup", dosage: "5 ml" },
          { id: pA.lineUuid, medication: "Made-up tablet", dosage: "1" },
        ] as never,
      })
      .returning({ id: schema.medOrders.id });
    pA.medOrderId = order.id;
    const [rx] = await db
      .insert(schema.rxOrders)
      .values({
        patientId: pA.id,
        rxOrderId: `RX-ZZ7B-${randomUUID().slice(0, 6)}`,
        prescribingDr: "Made-up Doctor",
        drEmail: "made-up@example.invalid",
        drId: adminId,
        prescribedDate: new Date(),
        validTill: new Date(),
        city: "Made-up City",
        prescriptions: [{ medication: "Made-up capsule", dosage: "1", frequency: "daily" }] as never,
      })
      .returning({ id: schema.rxOrders.id });
    pA.rxId = rx.id;
    await db.insert(schema.patientCareTeam).values({ patientId: pA.id, userId: adminId, role: "surgeon", isLead: true });

    const mk = async (over: Partial<schema.NewFhirApiClientRow>, scopes = ALL_SCOPES) => {
      const id = await support.insertTestClient(db, over);
      clients.push(id);
      return { id, token: await support.insertTestToken(db, id, scopes) };
    };
    tok.all = (await mk({ patientScope: "all" })).token;
    tok.a = (await mk({ patientScope: "missions", missionIds: [missionA] })).token;
    tok.b = (await mk({ patientScope: "missions", missionIds: [missionB] })).token;
    tok.narrow = (
      await mk({ patientScope: "missions", missionIds: [missionA], resourceTypes: ["Patient", "Condition"] }, "system/Patient.rs system/Condition.r")
    ).token;
    const revoked = await mk({ patientScope: "all" });
    tok.revoked = revoked.token;
    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(eq(schema.fhirApiClients.id, revoked.id));
    index.derivedIndex.reset();
  });

  afterAll(async () => {
    Object.assign(console, original);
    if (clients.length) await db.delete(schema.fhirApiClients).where(inArray(schema.fhirApiClients.id, clients));
    if (patientIds.length) {
      await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
      await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.patientId, patientIds));
    }
    if (missionIds.length) {
      await db.delete(schema.missions).where(inArray(schema.missions.id, missionIds));
      await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.missionId, missionIds));
    }
    await pool.end();
  });

  /** One request through the dispatcher with P7-B's handlers (as the lead wires them). */
  async function call(token: string | null, path: string, opts: { headers?: Record<string, string>; now?: Date; hooks?: GuardHooks } = {}) {
    const [p, q] = path.split("?");
    const segments = p.split("/");
    const h = opts.hooks ?? hooks;
    const request = new Request(`http://localhost/api/fhir/${p}${q ? `?${q}` : ""}`, {
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(opts.headers ?? {}) },
    });
    return handlers.dispatchApiRequest(request, segments, {
      handlers: {
        metadata: metadata.metadataHandler,
        read: read.createReadHandler({ db, hooks: h }),
        search: search.createSearchHandler({ db, hooks: h }),
      },
      isOn: () => guard.apiIsOn(db),
      fhirBase: BASE,
      now: opts.now ? () => opts.now! : undefined,
    });
  }
  const body = async (res: Response) => (await res.json()) as FhirResource & Bundle;
  const ids = (b: Bundle) => (b.entry ?? []).filter((e) => e.search?.mode === "match").map((e) => `${e.resource!.resourceType}/${e.resource!.id}`);
  async function searchAll(token: string, path: string): Promise<string[]> {
    const out: string[] = [];
    let next: string | null = path;
    for (let i = 0; next && i < 100; i++) {
      const res = await call(token, next);
      expect(res.status).toBe(200);
      const b = await body(res);
      out.push(...ids(b));
      const link = b.link?.find((l) => l.relation === "next")?.url ?? null;
      next = link ? link.slice(`${BASE}/`.length) : null;
    }
    return out;
  }

  test("metadata: no token needed; a CapabilityStatement naming this server", async () => {
    const res = await call(null, "metadata");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/fhir+json");
    const cs = (await res.json()) as { resourceType: string; implementation: { url: string }; rest: Array<{ resource: Array<{ type: string }> }> };
    expect(cs.resourceType).toBe("CapabilityStatement");
    expect(cs.implementation.url).toBe(BASE);
    expect(cs.rest[0].resource.map((r) => r.type)).toContain("Group");
  });

  test("read: a patient in scope; another mission's or no mission's is 404 (the same as unknown)", async () => {
    const res = await call(tok.a, `Patient/${pA.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("last-modified")).toBeTruthy();
    expect((await body(res)).id).toBe(pA.id);
    for (const id of [pB, pN, randomUUID(), "not-a-uuid"]) expect([id, (await call(tok.a, `Patient/${id}`)).status]).toEqual([id, 404]);
    expect((await call(tok.all, `Patient/${pN}`)).status).toBe(200);
    expect((await call(tok.b, `Patient/${pB}`)).status).toBe(200);
  });

  test("derived ids are readable (diagnosis, smoking, care team, BMI, order lines); never across missions", async () => {
    const want: Array<[string, string]> = [
      ["Condition", patientFieldId(pA.id, PATIENT_FIELD.primaryDiagnosis)],
      ["Observation", patientFieldId(pA.id, PATIENT_FIELD.smoking)],
      ["CareTeam", patientFieldId(pA.id, "care-team")],
      ["Observation", bmiObservationId(pA.visitId)],
      ["MedicationRequest", medOrderLineId(pA.medOrderId, { _id: "1" }, 0)],
      ["MedicationRequest", pA.lineUuid],
      ["MedicationRequest", rxLineId(pA.rxId, 0)],
      ["Condition", pA.itemId],
      ["Encounter", pA.visitId],
      ["DocumentReference", pA.noteId],
    ];
    for (const [type, id] of want) {
      const res = await call(tok.a, `${type}/${id}`);
      const r = res.status === 200 ? await body(res) : null;
      expect([type, id, res.status, r?.resourceType, r?.id]).toEqual([type, id, 200, type, id]);
      expect([type, id, (await call(tok.b, `${type}/${id}`)).status]).toEqual([type, id, 404]);
    }
    expect((await call(tok.a, `Condition/${patientFieldId(pB, PATIENT_FIELD.primaryDiagnosis)}`)).status).toBe(404);
    // A draft note was never served.
    expect((await call(tok.a, `DocumentReference/${pA.draftId}`)).status).toBe(404);
    // An id read as the wrong type.
    expect((await call(tok.a, `Observation/${pA.itemId}`)).status).toBe(404);
  });

  test("search by patient: entered-in-error present with that status; drafts never; other missions never", async () => {
    const conditions = await body(await call(tok.a, `Condition?patient=Patient/${pA.id}`));
    const got = ids(conditions);
    expect(got).toContain(`Condition/${pA.itemId}`);
    expect(got).toContain(`Condition/${patientFieldId(pA.id, PATIENT_FIELD.primaryDiagnosis)}`);
    const err = conditions.entry!.find((e) => e.resource!.id === pA.errorItemId)!.resource as { verificationStatus?: { coding?: Array<{ code?: string }> } };
    expect(err.verificationStatus?.coding?.[0]?.code).toBe("entered-in-error");
    expect(ids(await body(await call(tok.a, `Condition?patient=${pB}`)))).toEqual([]);
    const everyCondition = await searchAll(tok.a, "Condition?_count=200");
    expect(everyCondition.some((k) => k.endsWith(patientFieldId(pB, PATIENT_FIELD.primaryDiagnosis)))).toBe(false);
    const docs = await body(await call(tok.a, `DocumentReference?patient=${pA.id}`));
    expect(ids(docs)).toEqual([`DocumentReference/${pA.noteId}`]);
    const patients = await searchAll(tok.a, "Patient?_count=200");
    expect(patients).toEqual([`Patient/${pA.id}`]);
    // Observation categories.
    const vitals = ids(await body(await call(tok.a, `Observation?patient=${pA.id}&category=vital-signs`)));
    expect(vitals.sort()).toEqual([`Observation/${pA.obsIds[0]}`, `Observation/${pA.obsIds[1]}`, `Observation/${bmiObservationId(pA.visitId)}`].sort());
    const social = ids(await body(await call(tok.a, `Observation?patient=${pA.id}&category=social-history`)));
    expect(social).toEqual([`Observation/${patientFieldId(pA.id, PATIENT_FIELD.smoking)}`]);
    // _id and identifier.
    const byId = ids(await body(await call(tok.a, `Condition?_id=${pA.itemId},${patientFieldId(pB, PATIENT_FIELD.primaryDiagnosis)}`)));
    expect(byId).toEqual([`Condition/${pA.itemId}`]);
    const [mrnRow] = await db.select({ mrn: schema.patients.mrn }).from(schema.patients).where(eq(schema.patients.id, pA.id));
    const byMrn = ids(await body(await call(tok.a, `Patient?identifier=${SERVER}/ns/mrn|${String(mrnRow.mrn).padStart(6, "0")}`)));
    expect(byMrn).toEqual([`Patient/${pA.id}`]);
  });

  test("a patient moved out of the mission disappears at once, by read, search and derived id", async () => {
    await db.update(schema.patients).set({ missionId: missionB }).where(eq(schema.patients.id, pA.id));
    try {
      expect((await call(tok.a, `Patient/${pA.id}`)).status).toBe(404);
      expect((await call(tok.a, `Condition/${patientFieldId(pA.id, PATIENT_FIELD.primaryDiagnosis)}`)).status).toBe(404);
      expect(ids(await body(await call(tok.a, `Observation?patient=${pA.id}`)))).toEqual([]);
      expect((await call(tok.b, `Patient/${pA.id}`)).status).toBe(200);
    } finally {
      await db.update(schema.patients).set({ missionId: missionA }).where(eq(schema.patients.id, pA.id));
    }
    expect((await call(tok.a, `Patient/${pA.id}`)).status).toBe(200);
  });

  test("revoked → 401; a type outside the token or client → 403; search without .s → 403", async () => {
    const revoked = await call(tok.revoked, `Patient/${pA.id}`);
    expect(revoked.status).toBe(401);
    expect(revoked.headers.get("www-authenticate")).toBe('Bearer error="invalid_token"');
    expect((await call(null, `Patient/${pA.id}`)).status).toBe(401);
    expect((await call(tok.narrow, `Observation/${pA.obsIds[0]}`)).status).toBe(403);
    expect((await call(tok.narrow, `Practitioner?_count=1`)).status).toBe(403);
    expect((await call(tok.narrow, `Condition/${pA.itemId}`)).status).toBe(200);
    expect((await call(tok.narrow, `Condition?patient=${pA.id}`)).status).toBe(403);
    expect((await call(tok.narrow, `Patient?_count=5`)).status).toBe(200);
  });

  test("paging: three pages and more, each row once, while rows are added between pages", async () => {
    const first = new Set(await searchAll(tok.a, `Observation?patient=${pA.id}&_count=200`));
    const seen: string[] = [];
    let next: string | null = `Observation?patient=${pA.id}&_count=3`;
    let pages = 0;
    while (next) {
      const b = await body(await call(tok.a, next));
      seen.push(...ids(b));
      expect(ids(b).length).toBeLessThanOrEqual(3);
      pages++;
      const link = b.link?.find((l) => l.relation === "next")?.url ?? null;
      next = link ? link.slice(`${BASE}/`.length) : null;
      if (next) {
        // Made-up readings added between pages, before and after the cursor.
        await db.insert(schema.patientObservations).values({ patientId: pA.id, category: "laboratory", text: `Made-up late lab ${pages}`, valueNum: pages, effectiveAt: new Date() });
      }
    }
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(new Set(seen).size).toBe(seen.length);
    for (const k of first) expect(seen).toContain(k);
  });

  test("cursors: another query → 400; garbage → 400; Bundles carry self and next", async () => {
    const b = await body(await call(tok.a, `Observation?patient=${pA.id}&_count=2`));
    expect(b.link?.find((l) => l.relation === "self")?.url).toBe(`${BASE}/Observation?patient=${pA.id}&_count=2`);
    const next = b.link!.find((l) => l.relation === "next")!.url;
    const cursor = new URL(next).searchParams.get("_cursor")!;
    expect((await call(tok.a, `Observation?patient=${pB}&_count=2&_cursor=${cursor}`)).status).toBe(400);
    expect((await call(tok.b, `Observation?patient=${pA.id}&_count=2&_cursor=${cursor}`)).status).toBe(400);
    expect((await call(tok.a, `Observation?patient=${pA.id}&_cursor=xyz!`)).status).toBe(400);
    expect((await call(tok.a, `Observation?patient=${pA.id}&_count=5&_cursor=${cursor}`)).status).toBe(200);
  });

  test("unknown parameters: 400 naming them; lenient: ignored and listed in an outcome entry", async () => {
    const res = await call(tok.a, `Condition?patient=${pA.id}&_sort=date`);
    expect(res.status).toBe(400);
    const oo = (await res.json()) as { issue: Array<{ diagnostics: string }> };
    expect(oo.issue[0].diagnostics).toContain("_sort");
    const lenient = await call(tok.a, `Condition?patient=${pA.id}&_sort=date`, { headers: { prefer: "handling=lenient" } });
    expect(lenient.status).toBe(200);
    const b = await body(lenient);
    expect(b.entry!.some((e) => e.search?.mode === "outcome")).toBe(true);
  });

  test("_lastUpdated boundaries (gt, ge, lt, le, eq; repeated = AND)", async () => {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Lia", lastName: `${NAME} Testperson`, gender: "Female", missionId: missionA })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    const times = ["2026-11-01T10:00:00.000Z", "2026-11-02T10:00:00.000Z", "2026-11-03T10:00:00.000Z"];
    const rows = await db
      .insert(schema.patientObservations)
      .values(times.map((t, i) => ({ patientId: p.id, category: "laboratory" as const, text: `Made-up timed lab ${i}`, valueNum: i, effectiveAt: new Date(t), updatedAt: new Date(t) })))
      .returning({ id: schema.patientObservations.id });
    const k = rows.map((r) => `Observation/${r.id}`);
    const q = async (v: string) => ids(await body(await call(tok.a, `Observation?patient=${p.id}&${v}`))).sort();
    expect(await q("_lastUpdated=ge2026-11-02")).toEqual([k[1], k[2]].sort());
    expect(await q("_lastUpdated=gt2026-11-02")).toEqual([k[2]]);
    expect(await q("_lastUpdated=lt2026-11-02T10:00:00Z")).toEqual([k[0]]);
    expect(await q("_lastUpdated=le2026-11-02T10:00:00Z")).toEqual([k[0], k[1]].sort());
    expect(await q("_lastUpdated=2026-11-02")).toEqual([k[1]]);
    expect(await q("_lastUpdated=eq2026-11-02T10:00:00.000Z")).toEqual([k[1]]);
    expect(await q("_lastUpdated=gt2026-11-01T10:00:00Z&_lastUpdated=lt2026-11-03")).toEqual([k[1]]);
    expect((await call(tok.a, `Observation?patient=${p.id}&_lastUpdated=sa2026-11-01`)).status).toBe(400);
  });

  test("deleted outright: 410 in scope (patient, derived ids, note), 404 out of scope or never seen", async () => {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Dov", lastName: `${NAME} Testperson`, gender: "Male", diagnosis: "Made-up diagnosis", missionId: missionA })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    index.derivedIndex.reset();
    const diag = patientFieldId(p.id, PATIENT_FIELD.primaryDiagnosis);
    expect((await call(tok.a, `Condition/${diag}`)).status).toBe(200);
    await deletions.deletePatientRecorded(p.id);
    const gone = await call(tok.a, `Patient/${p.id}`);
    expect(gone.status).toBe(410);
    expect(((await gone.json()) as { issue: Array<{ code: string }> }).issue[0].code).toBe("deleted");
    expect((await call(tok.a, `Condition/${diag}`)).status).toBe(410);
    expect((await call(tok.all, `Patient/${p.id}`)).status).toBe(410);
    expect((await call(tok.b, `Patient/${p.id}`)).status).toBe(404);
    // Searches never list deletions.
    expect(ids(await body(await call(tok.a, `Condition?patient=${p.id}`)))).toEqual([]);
    // A note deleted from a patient still there.
    const [note] = await db
      .insert(schema.notes)
      .values({ patientId: pA.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: false })
      .returning({ id: schema.notes.id });
    expect((await call(tok.a, `DocumentReference/${note.id}`)).status).toBe(200);
    await deletions.deleteNoteRecorded(pA.id, note.id);
    expect((await call(tok.a, `DocumentReference/${note.id}`)).status).toBe(410);
    expect((await call(tok.b, `DocumentReference/${note.id}`)).status).toBe(404);
    expect((await call(tok.a, `DocumentReference/${randomUUID()}`)).status).toBe(404);
  });

  test("Group: missions in scope only; read, search by name and _id; a deleted mission is 410", async () => {
    const g = await call(tok.a, `Group/${missionA}`);
    expect(g.status).toBe(200);
    const group = (await g.json()) as { type: string; actual: boolean; name: string; quantity: number; member?: unknown };
    expect(group).toMatchObject({ type: "person", actual: true, name: `${NAME} mission A` });
    const [{ n }] = (await db.execute(sql`SELECT count(*)::int AS n FROM patients WHERE mission_id = ${missionA}`)).rows as Array<{ n: number }>;
    expect(group.quantity).toBe(n);
    expect(group.member).toBeUndefined();
    expect((await call(tok.a, `Group/${missionB}`)).status).toBe(404);
    expect(await searchAll(tok.a, "Group?_count=1")).toEqual([`Group/${missionA}`]);
    expect(ids(await body(await call(tok.all, `Group?name=${encodeURIComponent(`${NAME.toLowerCase()} mission`)}`))).sort()).toEqual(
      [`Group/${missionA}`, `Group/${missionB}`].sort(),
    );
    expect(ids(await body(await call(tok.all, `Group?name=${encodeURIComponent(`${NAME} mission b`)}`)))).toEqual([`Group/${missionB}`]);
    expect(ids(await body(await call(tok.a, `Group?_id=${missionA},${missionB}`)))).toEqual([`Group/${missionA}`]);
    expect(ids(await body(await call(tok.a, "Location")))).toEqual([`Location/${missionA}`]);
    expect((await call(tok.narrow, `Group/${missionA}`)).status).toBe(403);

    const [m] = await db.insert(schema.missions).values({ name: `${NAME} mission gone`, country: "Made-up Land" }).returning({ id: schema.missions.id });
    missionIds.push(m.id);
    expect((await call(tok.all, `Group/${m.id}`)).status).toBe(200);
    await deletions.deleteMissionRecorded(m.id);
    expect((await call(tok.all, `Group/${m.id}`)).status).toBe(410);
    expect((await call(tok.all, `Location/${m.id}`)).status).toBe(410);
    expect((await call(tok.a, `Group/${m.id}`)).status).toBe(404);
  });

  test("Organization and Practitioner by id", async () => {
    expect((await call(tok.a, `Organization/${organizationId(SERVER)}`)).status).toBe(200);
    expect((await call(tok.a, `Organization/${randomUUID()}`)).status).toBe(404);
    expect((await call(tok.a, `Practitioner/${adminId}`)).status).toBe(200);
  });

  test("versions: meta.versionId from the last change, weak ETag, If-None-Match → 304, search agrees", async () => {
    const res = await call(tok.a, `Patient/${pA.id}`);
    expect(res.status).toBe(200);
    const p = await body(res);
    const v = p.meta!.versionId!;
    expect(v).toBe(Date.parse(p.meta!.lastUpdated!).toString(36));
    expect(res.headers.get("etag")).toBe(`W/"${v}"`);

    // The client's copy is current: 304, no body, the same ETag; counted as a read of nothing.
    const usageBefore = await db.select().from(schema.fhirApiUsage);
    const same = await call(tok.a, `Patient/${pA.id}`, { headers: { "If-None-Match": `W/"${v}"` } });
    expect(same.status).toBe(304);
    expect(same.headers.get("etag")).toBe(`W/"${v}"`);
    expect(await same.text()).toBe("");
    expect((await call(tok.a, `Patient/${pA.id}`, { headers: { "If-None-Match": "*" } })).status).toBe(304);
    expect((await call(tok.a, `Patient/${pA.id}`, { headers: { "If-None-Match": 'W/"another"' } })).status).toBe(200);
    // Out of scope stays 404 whatever the header says.
    expect((await call(tok.b, `Patient/${pA.id}`, { headers: { "If-None-Match": "*" } })).status).toBe(404);
    const usageAfter = await db.select().from(schema.fhirApiUsage);
    const sum = (rows: typeof usageAfter, k: "requests" | "resources") => rows.reduce((n, r) => n + r[k], 0);
    expect(sum(usageAfter, "requests") - sum(usageBefore, "requests")).toBe(4);
    expect(sum(usageAfter, "resources") - sum(usageBefore, "resources")).toBe(1);

    // A search gives the same version for the same resource.
    const found = (await body(await call(tok.a, `Patient?_id=${pA.id}`))).entry!.find((e) => e.resource!.id === pA.id)!;
    expect(found.resource!.meta!.versionId).toBe(v);
    const conditions = await body(await call(tok.a, `Condition?patient=${pA.id}`));
    for (const e of conditions.entry!.filter((x) => x.search?.mode === "match")) expect(typeof e.resource!.meta?.versionId).toBe("string");

    // A change is a new version: the old ETag no longer matches.
    await db.update(schema.patients).set({ updatedAt: new Date(Date.now() + 5_000) }).where(eq(schema.patients.id, pA.id));
    const changed = await call(tok.a, `Patient/${pA.id}`, { headers: { "If-None-Match": `W/"${v}"` } });
    expect(changed.status).toBe(200);
    expect((await body(changed)).meta!.versionId).not.toBe(v);

    // The BMI takes the latest change of its visit and its height and weight readings.
    const bmiAt = new Date(Date.now() + 60_000);
    await db.update(schema.patientObservations).set({ updatedAt: bmiAt }).where(eq(schema.patientObservations.id, pA.obsIds[1]));
    const bmi = await body(await call(tok.a, `Observation/${bmiObservationId(pA.visitId)}`));
    expect(bmi.meta).toMatchObject({ versionId: bmiAt.getTime().toString(36), lastUpdated: bmiAt.toISOString() });

    // An Organization with no profile row has no change time: a content version, ETag all the same.
    const [profile] = await db.select({ id: schema.organizationProfile.id }).from(schema.organizationProfile).limit(1);
    const org = await call(tok.a, `Organization/${organizationId(SERVER)}`);
    const orgV = (await body(org)).meta!.versionId!;
    if (!profile) expect(orgV).toMatch(/^h[0-9a-z]+$/);
    expect(org.headers.get("etag")).toBe(`W/"${orgV}"`);
    expect((await call(tok.a, `Organization/${organizationId(SERVER)}`, { headers: { "If-None-Match": `W/"${orgV}"` } })).status).toBe(304);
  });

  test("rate limit: the burst, then 429 with Retry-After, counted as refused; refills with time", async () => {
    const { id, token } = await (async () => {
      const cid = await support.insertTestClient(db);
      clients.push(cid);
      return { id: cid, token: await support.insertTestToken(db, cid, ALL_SCOPES) };
    })();
    const now = new Date("2026-12-14T12:00:00Z");
    const h: GuardHooks = { rate: (args) => rate.takeRateBudget(args), usage: (e) => usage.recordUsage(db, e) };
    for (let i = 0; i < 60; i++) expect((await call(token, `Patient/${pA.id}`, { now, hooks: h })).status).toBe(200);
    const refused = await call(token, `Patient/${pA.id}`, { now, hooks: h });
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1");
    const outcome = (await refused.json()) as { issue: Array<{ code: string; diagnostics: string }> };
    expect(outcome.issue[0].code).toBe("throttled");
    expect(outcome.issue[0].diagnostics).toBe(
      "Too many requests. Try again later. This client may send 300 requests a minute (bursts of 60); wait Retry-After seconds.",
    );
    expect((await call(token, `Patient/${pA.id}`, { now: new Date(now.getTime() + 200), hooks: h })).status).toBe(200);
    expect((await call(token, `Patient/${pA.id}`, { now: new Date(now.getTime() + 200), hooks: h })).status).toBe(429);
    const rows = await db.select().from(schema.fhirApiUsage).where(eq(schema.fhirApiUsage.clientId, id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ interaction: "read", resourceType: "Patient", requests: 63, resources: 61, refused: { rate: 2 } });
    const [client] = await db.select({ lastUsedAt: schema.fhirApiClients.lastUsedAt }).from(schema.fhirApiClients).where(eq(schema.fhirApiClients.id, id));
    expect(client.lastUsedAt?.getTime()).toBe(now.getTime() + 200);
  });

  test("rate limit SQL matches the reference arithmetic (rules.takeRequest), step by step", async () => {
    const cid = await support.insertTestClient(db);
    clients.push(cid);
    const t0 = Date.parse("2026-12-14T12:00:00Z");
    let state = { tokens: 60, at: null as Date | null };
    const sqlAllowed: boolean[] = [];
    const refAllowed: boolean[] = [];
    for (let i = 0; i < 150; i++) {
      const now = new Date(t0 + i * 50);
      sqlAllowed.push((await rate.takeRateBudget({ db, clientId: cid, now })) === null);
      const d = rules.takeRequest(state, now);
      if (d.allowed) state = d.state;
      refAllowed.push(d.allowed);
    }
    expect(sqlAllowed).toEqual(refAllowed);
    expect(sqlAllowed.filter(Boolean).length).toBeLessThan(150);
  });

  test("rate limit under concurrency: 80 requests at the same instant, exactly the burst passes", async () => {
    const cid = await support.insertTestClient(db);
    clients.push(cid);
    const now = new Date("2026-12-14T12:00:00Z");
    const results = await Promise.all(Array.from({ length: 80 }, () => rate.takeRateBudget({ db, clientId: cid, now })));
    expect(results.filter((r) => r === null)).toHaveLength(60);
    expect(results.filter((r) => r !== null).every((r) => r!.retryAfterS >= 1)).toBe(true);
  });

  test("usage: counts per client, hour, interaction and type; refusals by reason; no patient ids", async () => {
    const [a] = await db
      .select({ id: schema.fhirApiClients.id })
      .from(schema.fhirApiClients)
      .innerJoin(schema.fhirApiTokens, eq(schema.fhirApiTokens.clientId, schema.fhirApiClients.id))
      .where(eq(schema.fhirApiTokens.tokenHash, guard.hashToken(tok.a)));
    const rows = await db.select().from(schema.fhirApiUsage).where(eq(schema.fhirApiUsage.clientId, a.id));
    const readPatient = rows.find((r) => r.interaction === "read" && r.resourceType === "Patient")!;
    expect(readPatient.requests).toBeGreaterThan(3);
    expect(readPatient.refused.not_found).toBeGreaterThanOrEqual(3);
    const searchCondition = rows.find((r) => r.interaction === "search" && r.resourceType === "Condition")!;
    expect(searchCondition.resources).toBeGreaterThan(0);
    expect(rows.find((r) => r.interaction === "search" && r.resourceType === "Condition")!.refused.bad_request).toBeGreaterThanOrEqual(1);
    for (const r of rows) expect(r.hour.getUTCMinutes() + r.hour.getUTCSeconds()).toBe(0);
    const text = JSON.stringify(rows);
    for (const id of patientIds) expect(text.includes(id)).toBe(false);
    // The sweep keeps recent rows.
    expect(await usage.sweepUsage(db, new Date())).toBe(0);
  });

  test("no made-up patient name or token in anything logged during these tests", () => {
    const text = logged.join("\n");
    expect(text.includes(NAME)).toBe(false);
    for (const t of Object.values(tok)) expect(text.includes(t)).toBe(false);
  });
});

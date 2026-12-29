// A demo reset and the anesthesia record, against a real Postgres: the switch is on after every
// reset, the sample case and the assessment before it are there again with the same ids, and
// what a visitor charted or picked is gone. Runs only when DEMO_RESET_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker).
//
//   DEMO_RESET_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/demo/resetAnesthesia.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import {
  expectedDifficultAirway,
  keyFacts,
  validateCaseInput,
  validateEntryInput,
  validateLimitTableChoice,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE, BETA_FEATURES_ON_IN_DEMO } from "@firstline/shared/beta-features";
import type { AnesthesiaDbOrTx } from "@/lib/anesthesia/service";
import { SEED_VERSION, seedId } from "./seed";

const url = process.env.DEMO_RESET_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("a demo reset and the anesthesia record, on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let reset: typeof import("./reset");
  let svc: typeof import("@/lib/anesthesia/service");
  let beta: typeof import("@/lib/betaFeatures");
  const demoModeBefore = process.env.DEMO_MODE;

  const omar = () => ({ id: seedId("users", "omar"), name: "Omar Khalil" });
  const amira = () => ({ id: seedId("users", "amira"), name: "Amira Haddad" });
  const handle = () => db as unknown as AnesthesiaDbOrTx;
  const count = async (table: string) =>
    Number((await pool.query(`select count(*)::int as n from "${table}"`)).rows[0].n);
  // The anesthesia record's own cases: the seed's My cases list adds planned cases with a day
  // (lib/demo/myCasesSample.ts), which this suite leaves out.
  const recordCases = async () =>
    Number((await pool.query(`select count(*)::int as n from surgical_cases where planned_on is null`)).rows[0].n);
  // Entries of the record's own cases, by the same rule: the case of the seeded list that is
  // running (anesthesiaRunningSample in lib/demo/anesthesiaSample.ts) has a day, and its rows
  // are held by the test of their own below.
  const entriesOf = async (table: "case_readings" | "case_events") =>
    Number((await pool.query(`select count(*)::int as n from "${table}" e join surgical_cases c on c.id = e.case_id where c.planned_on is null`)).rows[0].n);
  /** The list's running case with its rows on the record, in the seeded clinic (no visitor's copy). */
  const runningCase = async () => {
    const cases = (await pool.query("select id, status, charting_user_name as charting, staffing_mode as mode from surgical_cases where status = 'running' and demo_space is null")).rows;
    const ids = async (table: string) =>
      (await pool.query(`select id from "${table}" where case_id = any($1::uuid[]) order by id`, [cases.map((c) => c.id)])).rows.map((r) => r.id as string);
    return { cases, readings: await ids("case_readings"), events: await ids("case_events"), staff: await ids("case_staff"), doses: await ids("case_doses"), fluids: await ids("case_fluids"), checklist: await ids("case_checklist") };
  };
  const flags = async () =>
    (await db.select({ key: schema.orgFeatureFlags.key, enabled: schema.orgFeatureFlags.enabled }).from(schema.orgFeatureFlags)).sort(
      (a, b) => a.key.localeCompare(b.key),
    );
  // The seed's own cases carry its device: the signed operation, and (round 2) a signed short case.
  const seedCases = () =>
    db.select().from(schema.surgicalCases).where(eq(schema.surgicalCases.deviceId, "demo-seed-phone"));
  const sampleCases = async () => (await seedCases()).filter((c) => c.kind !== "short");
  const shortCases = async () => (await seedCases()).filter((c) => c.kind === "short");
  /** A reset runs only when something was written since the last one: say so, as the proxy does. */
  const markWritten = () =>
    pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
  const valid = <T,>(parsed: { ok: true; value: T } | { ok: false; errors: string[] }): T => {
    if (!parsed.ok) throw new Error(parsed.errors.join(" "));
    return parsed.value;
  };

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema });
    reset = await import("./reset");
    svc = await import("@/lib/anesthesia/service");
    beta = await import("@/lib/betaFeatures");
    expect(await count("demo_state")).toBe(1);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  let sampleId = "";
  let assessmentId = "";
  const assessments = () => db.select().from(schema.anesthesiaAssessments);

  test("the first reset switches the record on and writes the one sample case", async () => {
    await markWritten();
    expect(await reset.resetDemo()).toEqual({ outcome: "reset", bootstrapped: false, visitorsKept: 0 });

    expect(await flags()).toEqual([...BETA_FEATURES_ON_IN_DEMO].sort().map((key) => ({ key, enabled: true })));
    expect(await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE)).toBe(true);
    expect(await beta.enabledBetaFeatures()).toContain(ANESTHESIA_RECORD_FEATURE);

    const cases = await db.select().from(schema.surgicalCases).where(isNull(schema.surgicalCases.plannedOn));
    expect(cases).toHaveLength(1);
    expect(cases[0].status).toBe("signed");
    expect(cases[0].signedByName).toBe("Omar Khalil");
    sampleId = cases[0].id;
    expect(await entriesOf("case_readings")).toBe(8);
    expect(await count("case_doses")).toBe(1);
    expect(await count("case_fluids")).toBe(2);
    expect(await count("case_checklist")).toBe(2);
    // Nothing picked, no lists of the organization's own, no mark.
    for (const table of ["la_limit_tables", "drug_list", "case_templates", "patient_clearances", "case_controlled_drugs"]) {
      expect(`${table}: ${await count(table)}`).toBe(`${table}: 0`);
    }
    // One assessment before, on the sample case's patient, with a seed id and the airway question answered.
    const seeded = await assessments();
    expect(seeded).toHaveLength(1);
    expect(seeded[0].patientId).toBe(cases[0].patientId);
    expect(seeded[0].id).toBe(seedId("anesthesia_assessments", `${cases[0].patientId}:before-closed-reduction`));
    expect(seeded[0].caseId).toBeNull();
    expect(seeded[0].status).toBe("final");
    expect(expectedDifficultAirway(seeded[0])).toBe("no");
    expect(seeded[0].happenedAt.getTime()).toBeLessThan(cases[0].createdAt.getTime());
    assessmentId = seeded[0].id;
    const [state] = (await pool.query("select seed_version from demo_state where id = 1")).rows;
    expect(state.seed_version).toBe(SEED_VERSION);

    // The route reads the sample case as any case: every part is there, the fluid slip struck.
    const record = await svc.getCaseRecord(handle(), sampleId);
    expect(record?.fluids.filter((f) => f.status === "entered_in_error")).toHaveLength(1);
    expect(record?.staff.map((s) => s.role).sort()).toEqual(["surgeon", "watcher"]);
  });

  test("what a visitor charted, picked or switched is gone after the next reset; the switch is on again", async () => {
    const [patient] = await db
      .select({ id: schema.patients.id })
      .from(schema.patients)
      .where(eq(schema.patients.firstName, "Rania"))
      .limit(1);
    const at = (minute: number) => new Date(Date.now() - (30 - minute) * 60_000).toISOString();

    // A visitor's pretend case with a round, an assessment, and a limit table picked.
    const caseId = randomUUID();
    await svc.createCase(
      handle(),
      valid(
        validateCaseInput({
          id: caseId,
          patientId: patient.id,
          operation: "Made-up visitor case",
          staffingMode: "provider",
          technique: "Sedation",
          templateKey: "sedation",
          monitors: {
            pulse_oximeter: { inUse: true },
            bp_cuff: { inUse: true },
            ecg: { inUse: false, reason: "Broken" },
            capnography: { inUse: false, reason: "Not available here" },
            temperature: { inUse: false, reason: "Not needed for this case" },
          },
          skippedSteps: [],
          noSeparateWatcher: false,
          createdAt: at(0),
          deviceId: "made-up-visitor-phone",
        }),
      ),
      omar(),
    );
    const entry = (minute: number, over: Record<string, unknown>) => ({
      id: randomUUID(),
      caseId,
      happenedAt: at(minute),
      enteredAt: at(minute),
      deviceId: "made-up-visitor-phone",
      ...over,
    });
    await svc.createEntry(handle(), "case_readings", valid(validateEntryInput("case_readings", entry(5, { pulse: 80, systolic: 120, diastolic: 80, spo2: 98 }))), omar());
    await svc.createEntry(handle(), "case_events", valid(validateEntryInput("case_events", entry(5, { kind: "anesthesia_start" }))), omar());
    await svc.createEntry(
      handle(),
      "anesthesia_assessments",
      valid(
        validateEntryInput("anesthesia_assessments", {
          id: randomUUID(),
          patientId: patient.id,
          happenedAt: at(0),
          enteredAt: at(0),
          deviceId: "web",
          asaClass: 1,
          plan: "Sedation",
          ready: true,
        }),
      ),
      omar(),
    );
    await svc.chooseLimitTable(handle(), valid(validateLimitTableChoice({ id: null, tableId: "statpearls", ownRows: [] })), amira());
    // And, past the policy that blocks it on a demo, the switch itself moved to off.
    await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, false, amira().id);

    expect(await recordCases()).toBe(2);
    expect(await entriesOf("case_readings")).toBe(9);
    expect(await count("anesthesia_assessments")).toBe(2);
    expect(await count("la_limit_tables")).toBe(1);
    expect(await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE)).toBe(false);

    await markWritten();
    expect(await reset.resetDemo()).toEqual({ outcome: "reset", bootstrapped: false, visitorsKept: 0 });

    // The visitor's rows went.
    expect(await db.select().from(schema.surgicalCases).where(eq(schema.surgicalCases.id, caseId))).toHaveLength(0);
    expect(await recordCases()).toBe(1);
    expect(await entriesOf("case_readings")).toBe(8);
    expect(await entriesOf("case_events")).toBe(6);
    // The visitor's assessment went; the seeded one is the same row as before.
    expect((await assessments()).map((a) => a.id)).toEqual([assessmentId]);
    expect(await count("la_limit_tables")).toBe(0);
    expect(await svc.currentLimitTable(handle())).toBeNull();
    // The switch is on again, and the sample case is the same row as before.
    expect(await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE)).toBe(true);
    expect(await flags()).toEqual([...BETA_FEATURES_ON_IN_DEMO].sort().map((key) => ({ key, enabled: true })));
    const again = await sampleCases();
    expect(again.map((c) => c.id)).toEqual([sampleId]);
    expect(again[0].status).toBe("signed");
  });

  test("round 2: every reset leaves the sample's handoff and one signed short case with no dose, the same rows each time", async () => {
    const read = async () => {
      const short = await shortCases();
      const handoffs = (await pool.query("select id, case_id, went_to, receiver_user_id, receiver_name from case_handoffs where demo_space is null order by id")).rows;
      const onShort = async (table: string) => Number((await pool.query(`select count(*)::int as n from "${table}" where case_id = any($1::uuid[])`, [short.map((c) => c.id)])).rows[0].n);
      return {
        short: short.map((c) => ({ id: c.id, status: c.status, shortKind: c.shortKind, patientId: c.patientId, listed: c.plannedOn !== null })),
        handoffs,
        shortEvents: await onShort("case_events"),
        shortDoses: await onShort("case_doses"),
        shortFluids: await onShort("case_fluids"),
        shortReadings: await onShort("case_readings"),
        drips: await count("case_infusion_steps"),
        requests: await count("anesthesia_requests"),
        // The seed's one request (Phase 9), by its id: the same row after every reset.
        seededRequests: (await pool.query(
          "select id, patient_id, urgency, closed_at is not null as closed, held_by_id is not null as held from anesthesia_requests where demo_space is null order by id",
        )).rows,
        requestLines: await count("anesthesia_request_events"),
        // The three sample lines of the two lists' history (Phase 6C), oldest first.
        listLines: (await pool.query("select id, list, change, by_as, by_name, mission_id is not null as on_a_mission from anesthesia_list_changes order by at, id")).rows,
        ownListRows: (await count("drug_list")) + (await count("case_templates")),
      };
    };
    const first = await read();
    const [sample] = await sampleCases();
    expect(first.short).toEqual([{ id: first.short[0].id, status: "signed", shortKind: "line", patientId: sample.patientId, listed: true }]);
    expect(first.handoffs).toEqual([{ id: first.handoffs[0].id, case_id: sampleId, went_to: "recovery_area", receiver_user_id: null, receiver_name: "Hala Yacoub" }]);
    expect({ events: first.shortEvents, doses: first.shortDoses, fluids: first.shortFluids, readings: first.shortReadings }).toEqual({ events: 3, doses: 0, fluids: 0, readings: 0 });
    // No drip is seeded. One request is (Phase 9): for later, open, held by nobody, with its
    // one line of history, on another patient than the short case (which would close it).
    expect({ drips: first.drips, requests: first.requests, requestLines: first.requestLines }).toEqual({ drips: 0, requests: 1, requestLines: 1 });
    expect(first.seededRequests).toEqual([{ id: first.seededRequests[0].id, patient_id: first.seededRequests[0].patient_id, urgency: "later", closed: false, held: false }]);
    expect(first.seededRequests[0].patient_id).not.toBe(sample.patientId);
    // Three sample lines of the lists' history: one as an admin, two as the mission's lead.
    // The same rows after every reset; neither list has a row of its own.
    expect(first.listLines.map((l: Record<string, unknown>) => [l.list, l.change, l.by_as, l.on_a_mission])).toEqual([
      ["drug_list", "changed", "admin", false],
      ["drug_list", "changed", "anesthesia_lead", true],
      ["case_templates", "changed", "anesthesia_lead", true],
    ]);
    expect(new Set(first.listLines.map((l: Record<string, unknown>) => l.by_name)).size).toBe(2);
    expect(first.ownListRows).toBe(0);
    // The whole seed still holds one dose line.
    expect(await count("case_doses")).toBe(1);
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    expect(await read()).toEqual(first);
  });

  test("every reset leaves one case of the seeded list running: the same rows each time, rounds and no dose", async () => {
    const first = await runningCase();
    expect(first.cases).toHaveLength(1);
    expect({ charting: first.cases[0].charting, mode: first.cases[0].mode }).toEqual({ charting: "Sara Nasser", mode: "surgeon_led" });
    expect({ readings: first.readings.length, events: first.events.length, doses: first.doses, fluids: first.fluids, checklist: first.checklist }).toEqual({
      readings: 8,
      events: 1,
      doses: [],
      fluids: [],
      checklist: [],
    });
    expect(first.staff.length).toBeGreaterThanOrEqual(2);
    // It is a case of the list (it has a day), so the record's own cases are still one.
    expect(await recordCases()).toBe(1);
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    expect(await runningCase()).toEqual(first);
  });

  test("with nothing written since, the next call changes nothing and the switch stays on", async () => {
    const before = (await pool.query("select last_reset_at from demo_state where id = 1")).rows[0].last_reset_at;
    expect(await reset.resetDemo(new Date(new Date(before).getTime() + 60_000))).toEqual({ outcome: "clean" });
    expect((await pool.query("select last_reset_at from demo_state where id = 1")).rows[0].last_reset_at).toEqual(before);
    expect(await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE)).toBe(true);
    expect((await sampleCases()).map((c) => c.id)).toEqual([sampleId]);
    expect((await assessments()).map((a) => a.id)).toEqual([assessmentId]);
  });

  test("a third reset writes the same assessment again, and the case view reads its key facts", async () => {
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    const rows = await svc.listEntries(handle(), "anesthesia_assessments", { patientId: (await sampleCases())[0].patientId });
    expect(rows.map((a) => a.id)).toEqual([assessmentId]);
    expect(keyFacts(rows).line).toBe("ASA II · Mallampati II · Teeth missing · Asthma or lung disease · Smokes");
    expect(keyFacts(rows).expectedDifficultAirway).toBe("no");
  });

  test("without DEMO_MODE the same call reads and writes nothing", async () => {
    process.env.DEMO_MODE = "";
    try {
      await markWritten();
      expect(await reset.resetDemo()).toEqual({ outcome: "not_demo" });
      expect(await recordCases()).toBe(1);
    } finally {
      process.env.DEMO_MODE = "true";
    }
  });

  test("a visitor's own copy of the chart carries its own copy of the assessment, and the next reset keeps it as one row", async () => {
    const session = await import("./session");
    const { demoCopyId } = await import("./spaces");
    const entry = await session.enterDemo("doctor", "198.51.100.77", null);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    const space = (await pool.query("select demo_space::text as s from users where id = $1", [entry.user.id])).rows[0].s as string;
    expect(space).toBeTruthy();
    const copies = () =>
      pool.query(
        `select a.id, a.demo_space::text as space, a.airway from anesthesia_assessments a
           join patients p on p.id = a.patient_id
          where p.demo_space = $1::uuid`,
        [space],
      );
    const first = (await copies()).rows;
    expect(first).toHaveLength(1);
    // Its own row, found again by its id: the copy id of the seeded row in this space.
    expect(first[0].id).toBe(demoCopyId(space, assessmentId));
    expect(first[0].id).not.toBe(assessmentId);
    expect(first[0].space).toBe(space);
    expect(first[0].airway.expected_difficult).toBe("no");
    // The seeded clinic's own row is untouched.
    expect((await pool.query("select count(*)::int as n from anesthesia_assessments where demo_space is null")).rows[0].n).toBe(1);

    await markWritten();
    expect(await reset.resetDemo()).toEqual({ outcome: "reset", bootstrapped: false, visitorsKept: 1 });
    expect((await copies()).rows.map((r) => r.id)).toEqual([first[0].id]);
    expect((await pool.query("select id from anesthesia_assessments where demo_space is null")).rows.map((r) => r.id)).toEqual([assessmentId]);
  });
});

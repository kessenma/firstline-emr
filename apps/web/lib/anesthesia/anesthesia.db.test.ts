// The anesthesia record's service (service.ts), the beta feature switch (lib/betaFeatures.ts),
// the export and the backup restore of the record against a real Postgres. Runs only when
// ANESTHESIA_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds made-up
// patients, accounts and cases and removes them again.
//
//   ANESTHESIA_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import {
  CHARTING_HANDOVER,
  CHARTING_TAKEN_OVER,
  validateCaseInput,
  validateCasePatch,
  validateDrugInput,
  validateEntryInput,
  validateEntryPatch,
  validateLimitTableChoice,
  validateTemplateInput,
  type EntryInputByTable,
  type EntryTableName,
  type StaffingMode,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import type { AnesthesiaDbOrTx } from "./service";

const url = process.env.ANESTHESIA_TEST_DATABASE_URL;
// lib/betaFeatures.ts and the restore use the app's `db`, which reads DATABASE_URL on first use.
if (url) process.env.DATABASE_URL = url;

const T = (clock: string) => `2026-12-10T${clock}:00.000Z`;
const MONITORS = {
  pulse_oximeter: { inUse: true },
  bp_cuff: { inUse: true },
  ecg: { inUse: false, reason: "None in this theatre" },
  capnography: { inUse: false, reason: "None in this theatre" },
  temperature: { inUse: false, reason: "Short case" },
};

describe.skipIf(!url)("anesthesia record on a scratch database", () => {
  let pool: Pool;
  let db: AnesthesiaDbOrTx;
  let svc: typeof import("./service");
  let beta: typeof import("@/lib/betaFeatures");
  let doctorId: string;
  let otherDoctorId: string;
  const patientIds: string[] = [];
  const userIds: string[] = [];
  const listKeys: string[] = [];
  const choiceIds: string[] = [];

  const doctor = () => ({ id: doctorId, name: "Dr Made-up One" });
  const otherDoctor = () => ({ id: otherDoctorId, name: "Dr Made-up Two" });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema }) as unknown as AnesthesiaDbOrTx;
    svc = await import("./service");
    beta = await import("@/lib/betaFeatures");
    doctorId = await newUser("one");
    otherDoctorId = await newUser("two");
  });

  afterAll(async () => {
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    if (listKeys.length) {
      await db.delete(schema.caseTemplates).where(inArray(schema.caseTemplates.key, listKeys));
      await db.delete(schema.drugList).where(inArray(schema.drugList.key, listKeys));
    }
    if (choiceIds.length) await db.delete(schema.laLimitTables).where(inArray(schema.laLimitTables.id, choiceIds));
    await db.delete(schema.orgFeatureFlags).where(eq(schema.orgFeatureFlags.key, ANESTHESIA_RECORD_FEATURE));
    if (userIds.length) await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  async function newUser(tag: string): Promise<string> {
    const [template] = await db.select().from(schema.users).where(eq(schema.users.email, "amira@demo.firstline.local")).limit(1);
    const id = randomUUID();
    await db.insert(schema.users).values({
      ...template,
      id,
      email: `zz-anes-${tag}-${id.slice(0, 8)}@demo.firstline.local`,
      firstName: "Dr Made-up",
      lastName: tag === "one" ? "One" : tag === "two" ? "Two" : tag,
    });
    userIds.push(id);
    return id;
  }

  async function newPatient() {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Made-up Anesthesia", lastName: "Zzanes Testperson", gender: "Female" })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    return p.id;
  }

  function caseBody(patientId: string, over: Record<string, unknown> = {}) {
    return {
      id: randomUUID(),
      patientId,
      operation: "Made-up hernia repair",
      staffingMode: "provider" as StaffingMode,
      technique: "Spinal",
      templateKey: "spinal",
      monitors: MONITORS,
      skippedSteps: [],
      createdAt: T("08:00"),
      deviceId: "device-a",
      ...over,
    };
  }

  async function newCase(over: Record<string, unknown> = {}) {
    const patientId = (over.patientId as string) ?? (await newPatient());
    const parsed = validateCaseInput(caseBody(patientId, over));
    if (!parsed.ok) throw new Error(parsed.errors.join(" "));
    const made = await svc.createCase(db, parsed.value, doctor());
    return made.case;
  }

  function entry<T extends EntryTableName>(table: T, body: Record<string, unknown>): EntryInputByTable[T] {
    const parsed = validateEntryInput(table, { id: randomUUID(), deviceId: "device-a", ...body });
    if (!parsed.ok) throw new Error(parsed.errors.join(" "));
    return parsed.value;
  }

  const dose = (caseId: string, clock: string, over: Record<string, unknown> = {}) =>
    entry("case_doses", {
      caseId,
      happenedAt: T(clock),
      enteredAt: T(clock),
      drug: "Made-up drug",
      dose: 2,
      unit: "mg",
      route: "IV",
      ...over,
    });

  async function sign(caseId: string, clock: string) {
    for (const body of [{ status: "recovery" }, { status: "signed", signedAt: T(clock) }]) {
      const parsed = validateCasePatch(body);
      if (!parsed.ok) throw new Error(parsed.errors.join(" "));
      await svc.updateCase(db, caseId, parsed.value, doctor());
    }
  }

  const chartingEvents = async (caseId: string) =>
    (await svc.listEntries(db, "case_events", { caseId })).filter((e) => e.kind.startsWith("charting_"));

  // --- Cases ---

  test("a case with a client id is made once; the same id on another patient is refused", async () => {
    const p = await newPatient();
    const parsed = validateCaseInput(caseBody(p));
    if (!parsed.ok) throw new Error("bad fixture");
    const a = await svc.createCase(db, parsed.value, doctor());
    const b = await svc.createCase(db, { ...parsed.value, operation: "Changed on retry" }, doctor());
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.case).toEqual(a.case);
    expect(a.case.operation).toBe("Made-up hernia repair");
    expect(a.case.createdById).toBe(doctorId);
    expect(a.case.createdByName).toBe("Dr Made-up One");
    expect(Date.parse(a.case.receivedAt)).toBeGreaterThan(Date.parse(a.case.createdAt));
    const rows = await db.select().from(schema.surgicalCases).where(eq(schema.surgicalCases.patientId, p));
    expect(rows).toHaveLength(1);

    const other = await newPatient();
    await expect(svc.createCase(db, { ...parsed.value, patientId: other }, doctor())).rejects.toMatchObject({
      code: "id_conflict",
    });
    await expect(
      svc.createCase(db, { ...parsed.value, id: randomUUID(), patientId: randomUUID() }, doctor()),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  test("a case can be made in each staffing mode, and its maker is the first charting user", async () => {
    for (const staffingMode of ["provider", "surgeon_led", "local_only"] as const) {
      const c = await newCase({ staffingMode, noSeparateWatcher: staffingMode === "surgeon_led" });
      expect(c.staffingMode).toBe(staffingMode);
      expect(c.status).toBe("running");
      expect(c.chartingUserId).toBe(doctorId);
      expect(c.chartingDeviceId).toBe("device-a");
      expect(c.chartingSince).toBe(T("08:00"));
    }
    const planned = await newCase({ status: "planned" });
    expect(planned.chartingUserId).toBeNull();
    expect(planned.chartingSince).toBeNull();
  });

  test("a visit or mission the server doesn't have is left out, not refused", async () => {
    const c = await newCase({ encounterId: randomUUID(), missionId: randomUUID() });
    expect(c.encounterId).toBeNull();
    expect(c.missionId).toBeNull();
  });

  test("a case's status only moves forward, and a signed case stays as it is", async () => {
    const c = await newCase();
    const back = validateCasePatch({ status: "planned" });
    if (!back.ok) throw new Error("bad fixture");
    await expect(svc.updateCase(db, c.id, back.value, doctor())).rejects.toMatchObject({ code: "status_order" });
    await sign(c.id, "10:00");
    const signed = await svc.getCase(db, c.id);
    expect(signed?.status).toBe("signed");
    expect(signed?.signedById).toBe(doctorId);
    expect(signed?.signedByName).toBe("Dr Made-up One");
    expect(signed?.signedAt?.toISOString()).toBe(T("10:00"));
    // Sent again, or a late change from another phone: answered unchanged.
    const late = validateCasePatch({ status: "recovery", skippedSteps: ["incision"] });
    if (!late.ok) throw new Error("bad fixture");
    const after = await svc.updateCase(db, c.id, late.value, otherDoctor());
    expect(after.case.status).toBe("signed");
    expect(after.case.skippedSteps).toEqual([]);
    expect(after.case.signedById).toBe(doctorId);
  });

  // --- Entries: append-only ---

  test("an entry with a client id is stored once; the same id again changes nothing", async () => {
    const c = await newCase();
    const input = dose(c.id, "08:10");
    const a = await svc.createEntry(db, "case_doses", input, doctor());
    const b = await svc.createEntry(db, "case_doses", { ...input, dose: 200, drug: "Changed on retry" }, doctor());
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.entry).toEqual(a.entry);
    expect(a.entry.dose).toBe(2);
    expect(a.entry.patientId).toBe(c.patientId);
    expect(a.entry.authorId).toBe(doctorId);
    expect(a.entry.authorName).toBe("Dr Made-up One");
    expect(a.entry.deviceId).toBe("device-a");
    expect(a.entry.status).toBe("final");
    expect(await svc.listEntries(db, "case_doses", { caseId: c.id })).toHaveLength(1);

    const elsewhere = await newCase();
    await expect(svc.createEntry(db, "case_doses", { ...input, caseId: elsewhere.id }, doctor())).rejects.toMatchObject({
      code: "id_conflict",
    });
    await expect(svc.createEntry(db, "case_doses", dose(randomUUID(), "08:10"), doctor())).rejects.toMatchObject({
      code: "not_found",
    });
  });

  test("every entry table stores its row with the entry columns", async () => {
    const c = await newCase();
    const at = { caseId: c.id, happenedAt: T("08:15"), enteredAt: T("08:16") };
    const made = {
      case_events: await svc.createEntry(db, "case_events", entry("case_events", { ...at, kind: "incision" }), doctor()),
      case_fluids: await svc.createEntry(
        db,
        "case_fluids",
        entry("case_fluids", { ...at, kind: "fluid_in", label: "Made-up saline", volumeMl: 500 }),
        doctor(),
      ),
      case_readings: await svc.createEntry(
        db,
        "case_readings",
        entry("case_readings", { ...at, pulse: 72, systolic: 118, diastolic: 76, spo2: 98 }),
        doctor(),
      ),
      case_checklist: await svc.createEntry(
        db,
        "case_checklist",
        entry("case_checklist", { ...at, pause: "checklist_1", answers: { identity: "yes" } }),
        doctor(),
      ),
      case_controlled_drugs: await svc.createEntry(
        db,
        "case_controlled_drugs",
        entry("case_controlled_drugs", { ...at, drug: "Made-up opioid", drawnUp: 10, wasted: 4, unit: "mg", witnessName: "Nurse Made-up" }),
        doctor(),
      ),
      case_staff: await svc.createEntry(
        db,
        "case_staff",
        entry("case_staff", { caseId: c.id, name: "Dr Made-up Surgeon", role: "surgeon", fromAt: T("08:00"), createdAt: T("08:00") }),
        doctor(),
      ),
    };
    for (const result of Object.values(made)) {
      expect(result.created).toBe(true);
      expect(result.entry.patientId).toBe(c.patientId);
      expect(result.entry.authorName).toBe("Dr Made-up One");
      expect(result.entry.status).toBe("final");
      expect(Date.parse(result.entry.receivedAt)).toBeGreaterThan(Date.parse(T("08:16")));
    }
    expect(made.case_readings.entry).toMatchObject({ pulse: 72, systolic: 118, diastolic: 76, spo2: 98, etco2: null });
    expect(made.case_controlled_drugs.entry).toMatchObject({ drawnUp: 10, wasted: 4, witnessName: "Nurse Made-up" });

    const record = await svc.getCaseRecord(db, c.id);
    expect(record?.events).toHaveLength(1);
    expect(record?.fluids).toHaveLength(1);
    expect(record?.readings).toHaveLength(1);
    expect(record?.checklists).toHaveLength(1);
    expect(record?.controlledDrugs).toHaveLength(1);
    expect(record?.staff).toHaveLength(1);
  });

  test("a correction is a new row; the old one is kept and marked entered in error", async () => {
    const c = await newCase();
    const wrong = await svc.createEntry(db, "case_doses", dose(c.id, "08:20", { dose: 20 }), doctor());
    const right = await svc.createEntry(
      db,
      "case_doses",
      dose(c.id, "08:20", { dose: 2, enteredAt: T("08:25"), replaces: wrong.entry.id }),
      doctor(),
    );
    expect(right.entry.replaces).toBe(wrong.entry.id);
    const rows = await svc.listEntries(db, "case_doses", { caseId: c.id });
    expect(rows).toHaveLength(2);
    const old = rows.find((r) => r.id === wrong.entry.id);
    expect(old).toMatchObject({ status: "entered_in_error", dose: 20, struckById: doctorId, struckByName: "Dr Made-up One" });
    expect(old?.struckAt).toBe(T("08:25"));

    // The correction sent again changes nothing; a second correction of the same entry is refused.
    const again = await svc.createEntry(db, "case_doses", dose(c.id, "08:20", { id: right.entry.id, dose: 3 }), doctor());
    expect(again.entry).toEqual(right.entry);
    await expect(
      svc.createEntry(db, "case_doses", dose(c.id, "08:20", { dose: 4, replaces: wrong.entry.id }), doctor()),
    ).rejects.toMatchObject({ code: "already_replaced" });

    const other = await newCase();
    await expect(
      svc.createEntry(db, "case_doses", dose(other.id, "08:20", { replaces: wrong.entry.id }), doctor()),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  test("a correction that arrives before the entry it corrects still marks it", async () => {
    const c = await newCase();
    const oldId = randomUUID();
    const right = await svc.createEntry(
      db,
      "case_doses",
      dose(c.id, "08:20", { dose: 2, enteredAt: T("08:25"), replaces: oldId }),
      otherDoctor(),
    );
    expect(right.created).toBe(true);
    const wrong = await svc.createEntry(db, "case_doses", dose(c.id, "08:20", { id: oldId, dose: 20 }), doctor());
    expect(wrong.entry).toMatchObject({
      status: "entered_in_error",
      dose: 20,
      struckAt: T("08:25"),
      struckById: otherDoctorId,
      struckByName: "Dr Made-up Two",
    });
    const rows = await svc.listEntries(db, "case_doses", { caseId: c.id });
    expect(rows.map((r) => r.status).sort()).toEqual(["entered_in_error", "final"]);
  });

  test("a stored entry takes a strike and nothing else; a struck entry stays struck", async () => {
    const c = await newCase();
    const made = await svc.createEntry(db, "case_fluids", entry("case_fluids", {
      caseId: c.id, happenedAt: T("08:30"), enteredAt: T("08:30"), kind: "urine", volumeMl: 150,
    }), doctor());
    expect(validateEntryPatch("case_fluids", { volumeMl: 300 }).ok).toBe(false);
    expect(validateEntryPatch("case_fluids", { status: "final" }).ok).toBe(false);

    const strike = validateEntryPatch("case_fluids", { status: "entered_in_error", struckAt: T("08:40") });
    if (!strike.ok) throw new Error("bad fixture");
    const struck = await svc.updateEntry(db, "case_fluids", made.entry.id, strike.value, otherDoctor());
    expect(struck.entry).toMatchObject({ status: "entered_in_error", struckById: otherDoctorId, struckByName: "Dr Made-up Two", volumeMl: 150 });
    const later = validateEntryPatch("case_fluids", { status: "entered_in_error", struckAt: T("09:40") });
    if (!later.ok) throw new Error("bad fixture");
    const again = await svc.updateEntry(db, "case_fluids", made.entry.id, later.value, doctor());
    expect(again.entry).toEqual(struck.entry);
    await expect(svc.updateEntry(db, "case_fluids", randomUUID(), strike.value, doctor())).rejects.toMatchObject({
      code: "not_found",
    });
  });

  test("a staff row takes its end time once", async () => {
    const c = await newCase();
    const made = await svc.createEntry(
      db,
      "case_staff",
      entry("case_staff", { caseId: c.id, userId: otherDoctorId, name: "Dr Made-up Two", role: "anesthesia_provider", fromAt: T("08:00"), createdAt: T("08:00") }),
      doctor(),
    );
    expect(made.entry.userId).toBe(otherDoctorId);
    const end = validateEntryPatch("case_staff", { untilAt: T("09:00") });
    if (!end.ok) throw new Error("bad fixture");
    const ended = await svc.updateEntry(db, "case_staff", made.entry.id, end.value, doctor());
    expect(ended.entry.untilAt).toBe(T("09:00"));
    expect((await svc.updateEntry(db, "case_staff", made.entry.id, end.value, doctor())).entry).toEqual(ended.entry);
    const other = validateEntryPatch("case_staff", { untilAt: T("09:30") });
    if (!other.ok) throw new Error("bad fixture");
    await expect(svc.updateEntry(db, "case_staff", made.entry.id, other.value, doctor())).rejects.toMatchObject({
      code: "append_only",
    });
    // Someone named on the case's staff counts as on the case.
    const row = await svc.getCase(db, c.id);
    expect(row && (await svc.isOnCase(db, row, otherDoctorId))).toBe(true);
    expect(row && (await svc.isOnCase(db, row, randomUUID()))).toBe(false);
  });

  // --- A signed case ---

  test("a signed case refuses a normal entry and a strike, and takes an addendum", async () => {
    const c = await newCase();
    const before = await svc.createEntry(db, "case_doses", dose(c.id, "08:10"), doctor());
    await sign(c.id, "10:00");

    await expect(svc.createEntry(db, "case_doses", dose(c.id, "10:30"), doctor())).rejects.toMatchObject({
      code: "case_signed",
    });
    const strike = validateEntryPatch("case_doses", { status: "entered_in_error", struckAt: T("10:30") });
    if (!strike.ok) throw new Error("bad fixture");
    await expect(svc.updateEntry(db, "case_doses", before.entry.id, strike.value, doctor())).rejects.toMatchObject({
      code: "case_signed",
    });

    const addendum = await svc.createEntry(
      db,
      "case_events",
      entry("case_events", { caseId: c.id, happenedAt: T("09:00"), enteredAt: T("10:35"), kind: "note", detail: "Made-up late note", addendum: true }),
      doctor(),
    );
    expect(addendum.created).toBe(true);
    expect(addendum.entry.addendum).toBe(true);
    // An addendum may correct an entry: the old one is marked, never removed.
    const fix = await svc.createEntry(
      db,
      "case_doses",
      dose(c.id, "08:10", { enteredAt: T("10:40"), dose: 3, addendum: true, replaces: before.entry.id }),
      doctor(),
    );
    expect(fix.entry.addendum).toBe(true);
    const rows = await svc.listEntries(db, "case_doses", { caseId: c.id });
    expect(rows.find((r) => r.id === before.entry.id)?.status).toBe("entered_in_error");
    expect(rows).toHaveLength(2);
  });

  test("an entry typed before the signature and uploaded after it is accepted", async () => {
    const c = await newCase();
    await sign(c.id, "10:00");
    const late = await svc.createEntry(db, "case_doses", dose(c.id, "09:30"), doctor());
    expect(late.created).toBe(true);
    expect(late.entry.addendum).toBe(false);
    expect(Date.parse(late.entry.receivedAt)).toBeGreaterThan(Date.parse(late.entry.enteredAt));
  });

  // --- Who is charting ---

  test("a handover changes the charting user and is recorded once", async () => {
    const c = await newCase();
    const patch = validateCasePatch({
      chartingUserId: otherDoctorId,
      chartingUserName: "Dr Made-up Two",
      chartingDeviceId: "device-b",
      chartingSince: T("09:00"),
      deviceId: "device-a",
    });
    if (!patch.ok) throw new Error(patch.errors.join(" "));
    const handed = await svc.updateCase(db, c.id, patch.value, doctor());
    expect(handed.case).toMatchObject({
      chartingUserId: otherDoctorId,
      chartingUserName: "Dr Made-up Two",
      chartingDeviceId: "device-b",
      chartingSince: T("09:00"),
    });
    await svc.updateCase(db, c.id, patch.value, doctor());
    const events = await chartingEvents(c.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: CHARTING_HANDOVER, authorId: doctorId, happenedAt: T("09:00") });
    expect(events[0].detail).toBe("Dr Made-up One handed charting to Dr Made-up Two");

    // The new holder charts: nothing more is recorded.
    await svc.createEntry(db, "case_doses", dose(c.id, "09:05", { deviceId: "device-b" }), otherDoctor());
    expect(await chartingEvents(c.id)).toHaveLength(1);
  });

  test("an entry from someone else is a take-over: stored, and recorded on the timeline", async () => {
    const c = await newCase();
    const input = dose(c.id, "09:10", { deviceId: "device-b" });
    const made = await svc.createEntry(db, "case_doses", input, otherDoctor());
    expect(made.created).toBe(true);
    const after = await svc.getCase(db, c.id);
    expect(after).toMatchObject({ chartingUserId: otherDoctorId, chartingUserName: "Dr Made-up Two", chartingDeviceId: "device-b" });
    expect(after?.chartingSince?.toISOString()).toBe(T("09:10"));
    // The same upload again records nothing more.
    await svc.createEntry(db, "case_doses", input, otherDoctor());
    const events = await chartingEvents(c.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: CHARTING_TAKEN_OVER, authorId: otherDoctorId });
    expect(events[0].detail).toBe("Dr Made-up Two took over charting from Dr Made-up One");

    // The first phone's entries typed before the take-over arrive late: stored, no take-over back.
    await svc.createEntry(db, "case_doses", dose(c.id, "09:05"), doctor());
    expect(await chartingEvents(c.id)).toHaveLength(1);
    expect((await svc.getCase(db, c.id))?.chartingUserId).toBe(otherDoctorId);
  });

  test("a surgical step from a second phone is not a take-over", async () => {
    const c = await newCase();
    await svc.createEntry(
      db,
      "case_events",
      entry("case_events", { caseId: c.id, happenedAt: T("08:40"), enteredAt: T("08:40"), kind: "incision", deviceId: "device-b" }),
      otherDoctor(),
    );
    expect(await chartingEvents(c.id)).toHaveLength(0);
    expect((await svc.getCase(db, c.id))?.chartingUserId).toBe(doctorId);
  });

  test("a client can't write a charting event itself", () => {
    const parsed = validateEntryInput("case_events", {
      id: randomUUID(), caseId: randomUUID(), happenedAt: T("09:00"), enteredAt: T("09:00"), deviceId: "device-a", kind: CHARTING_TAKEN_OVER,
    });
    expect(parsed.ok).toBe(false);
  });

  // --- Accounts ---

  test("rows charted by another account on the device keep that author, and who sent them", async () => {
    const c = await newCase();
    const made = await svc.createEntry(
      db,
      "case_doses",
      dose(c.id, "08:10", { authorId: otherDoctorId, authorName: "Dr Made-up Two" }),
      doctor(),
    );
    expect(made.entry).toMatchObject({ authorId: otherDoctorId, authorName: "Dr Made-up Two", uploadedById: doctorId });
    const unknown = await svc.createEntry(
      db,
      "case_doses",
      dose(c.id, "08:11", { authorId: randomUUID(), authorName: "Dr Made-up Gone" }),
      doctor(),
    );
    expect(unknown.entry).toMatchObject({ authorId: null, authorName: "Dr Made-up Gone", uploadedById: doctorId });
  });

  test("when an account is removed its entries stay, under the name they were written with", async () => {
    const leaving = await newUser("leaving");
    const c = await newCase();
    const made = await svc.createEntry(db, "case_doses", dose(c.id, "08:10", { deviceId: "device-c" }), {
      id: leaving,
      name: "Dr Made-up Leaving",
    });
    await db.delete(schema.users).where(eq(schema.users.id, leaving));
    const [row] = await svc.listEntries(db, "case_doses", { caseId: c.id });
    expect(row.id).toBe(made.entry.id);
    expect(row.authorId).toBeNull();
    expect(row.authorName).toBe("Dr Made-up Leaving");
    const after = await svc.getCase(db, c.id);
    expect(after?.chartingUserId).toBeNull();
    expect(after?.chartingUserName).toBe("Dr Made-up Leaving");
  });

  test("deleting the patient removes the whole record; nothing else does", async () => {
    const c = await newCase();
    await svc.createEntry(db, "case_doses", dose(c.id, "08:10"), doctor());
    await svc.createEntry(
      db,
      "anesthesia_assessments",
      entry("anesthesia_assessments", { patientId: c.patientId, caseId: c.id, happenedAt: T("07:30"), enteredAt: T("07:30"), asaClass: 2 }),
      doctor(),
    );
    await db.delete(schema.patients).where(eq(schema.patients.id, c.patientId));
    expect(await svc.getCase(db, c.id)).toBeNull();
    expect(await db.select().from(schema.caseDoses).where(eq(schema.caseDoses.caseId, c.id))).toHaveLength(0);
    expect(
      await db.select().from(schema.anesthesiaAssessments).where(eq(schema.anesthesiaAssessments.patientId, c.patientId)),
    ).toHaveLength(0);
  });

  // --- The assessment before ---

  test("an assessment belongs to the patient, with or without a case, and is replaced, not edited", async () => {
    const p = await newPatient();
    const first = await svc.createEntry(
      db,
      "anesthesia_assessments",
      entry("anesthesia_assessments", {
        patientId: p, happenedAt: T("07:00"), enteredAt: T("07:05"), asaClass: 2, airway: { mallampati: 2 }, consentNoted: true, ready: false,
      }),
      doctor(),
    );
    expect(first.entry).toMatchObject({ patientId: p, caseId: null, asaClass: 2, ready: false, status: "final" });
    const second = await svc.createEntry(
      db,
      "anesthesia_assessments",
      entry("anesthesia_assessments", {
        patientId: p, happenedAt: T("07:30"), enteredAt: T("07:35"), asaClass: 2, ready: true, replaces: first.entry.id,
      }),
      doctor(),
    );
    const rows = await svc.listEntries(db, "anesthesia_assessments", { patientId: p });
    expect(rows.map((r) => r.status)).toEqual(["entered_in_error", "final"]);
    expect(second.entry.ready).toBe(true);
    const other = await newPatient();
    await expect(
      svc.createEntry(
        db,
        "anesthesia_assessments",
        entry("anesthesia_assessments", { id: first.entry.id, patientId: other, happenedAt: T("07:00"), enteredAt: T("07:05") }),
        doctor(),
      ),
    ).rejects.toMatchObject({ code: "id_conflict" });
  });

  // --- The organization's lists ---

  test("templates and the drug list are saved by key, and changed in place", async () => {
    const key = `zz_made_up_${randomUUID().slice(0, 8)}`;
    listKeys.push(key);
    const t1 = validateTemplateInput({ key, name: "Made-up template", steps: ["incision", "surgery_end"], drugButtons: [], reminders: [] });
    if (!t1.ok) throw new Error(t1.errors.join(" "));
    const a = await svc.saveTemplate(db, t1.value, doctor());
    const b = await svc.saveTemplate(db, { ...t1.value, name: "Made-up template, renamed", active: false }, otherDoctor());
    expect(b.id).toBe(a.id);
    expect(b).toMatchObject({ name: "Made-up template, renamed", active: false, updatedById: otherDoctorId });
    expect((await svc.listTemplates(db)).filter((t) => t.key === key)).toHaveLength(1);

    const d1 = validateDrugInput({ key, name: "Made-up drug", strengths: ["5 mg/mL"], unit: "mg", route: "IV", controlled: true });
    if (!d1.ok) throw new Error(d1.errors.join(" "));
    const d = await svc.saveDrug(db, d1.value, doctor());
    expect(d).toMatchObject({ key, controlled: true, strengths: ["5 mg/mL"], updatedByName: "Dr Made-up One" });
    const d2 = await svc.saveDrug(db, { ...d1.value, strengths: ["5 mg/mL", "10 mg/mL"] }, doctor());
    expect(d2.id).toBe(d.id);
    expect((await svc.listDrugs(db)).filter((x) => x.key === key)).toHaveLength(1);
    // A pick list: no column holds a dose or a limit.
    expect(Object.keys(d2).filter((k) => /dose|limit|max/i.test(k))).toEqual([]);
  });

  const choice = (body: unknown) => {
    const read = validateLimitTableChoice(body);
    if (!read.ok) throw new Error(read.errors.join(" "));
    return read.value;
  };
  const stored = <T,>(row: T | null): T => {
    if (!row) throw new Error("no choice was stored");
    return row;
  };
  const choiceCount = async (handle: AnesthesiaDbOrTx = db) => (await handle.select().from(schema.laLimitTables)).length;

  test("the choice of limit table is kept with who picked it; each change is a new row", async () => {
    const before = await choiceCount();
    const pick = choice({ tableId: "statpearls" });
    const a = stored(await svc.chooseLimitTable(db, pick, doctor()));
    choiceIds.push(a.id);
    expect(a).toMatchObject({ tableId: "statpearls", ownRows: [], pickedById: doctorId, pickedByName: "Dr Made-up One" });
    const same = await svc.chooseLimitTable(db, pick, otherDoctor());
    expect(same?.id).toBe(a.id);
    const b = stored(await svc.chooseLimitTable(db, choice({ tableId: null }), otherDoctor()));
    choiceIds.push(b.id);
    expect(b.id).not.toBe(a.id);
    expect(b).toMatchObject({ tableId: null, pickedById: otherDoctorId });
    expect((await svc.currentLimitTable(db))?.id).toBe(b.id);
    expect(await choiceCount()).toBe(before + 2);
    // The server keeps the choice only: none of the published tables' numbers.
    expect(Object.keys(a).sort()).toEqual(["id", "ownRows", "pickedAt", "pickedById", "pickedByName", "tableId"]);
  });

  test("\"no table\" while no table is in use stores nothing; after a table it is a choice", async () => {
    // Nobody has chosen: seen on an emptied table inside a transaction that is rolled back, so
    // the choices already in this database stay as they are.
    const undo = new Error("undo");
    const emptied = drizzle(pool, { schema })
      .transaction(async (tx) => {
        const handle = tx as unknown as AnesthesiaDbOrTx;
        await tx.delete(schema.laLimitTables);
        expect(await svc.chooseLimitTable(handle, choice({ tableId: null }), doctor())).toBeNull();
        // The phone sends an id of its own with every choice: still nothing to store.
        expect(await svc.chooseLimitTable(handle, choice({ id: randomUUID(), tableId: null }), doctor())).toBeNull();
        expect(await choiceCount(handle)).toBe(0);
        expect(await svc.currentLimitTable(handle)).toBeNull();
        throw undo;
      })
      .catch((e) => e);
    expect(await emptied).toBe(undo);

    // A table in use, then "no table": stored, that is how the check is switched off again.
    const before = await choiceCount();
    const row = { name: "Madeupcaine", mgPerKg: "4", maxMg: "", epiMgPerKg: "", epiMaxMg: "" };
    const own = stored(await svc.chooseLimitTable(db, choice({ tableId: "own", ownRows: [row] }), doctor()));
    choiceIds.push(own.id);
    expect(own).toMatchObject({ tableId: "own", ownRows: [row] });
    const off = stored(await svc.chooseLimitTable(db, choice({ tableId: null }), doctor()));
    choiceIds.push(off.id);
    expect(off.tableId).toBeNull();
    expect(await choiceCount()).toBe(before + 2);
    // "No table" again, from the web (no id) and from a phone (its own id): the same row back.
    expect((await svc.chooseLimitTable(db, choice({ tableId: null }), otherDoctor()))?.id).toBe(off.id);
    expect((await svc.chooseLimitTable(db, choice({ id: randomUUID(), tableId: null }), otherDoctor()))?.id).toBe(off.id);
    expect(await choiceCount()).toBe(before + 2);
    expect(await svc.currentLimitTable(db)).toMatchObject({ id: off.id, pickedById: doctorId });
  });

  // --- Beta features ---

  test("a beta feature is off until an admin switches it on; the switch records who and when", async () => {
    await db.delete(schema.orgFeatureFlags).where(eq(schema.orgFeatureFlags.key, ANESTHESIA_RECORD_FEATURE));
    expect(await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE)).toBe(false);
    expect(await beta.enabledBetaFeatures()).toEqual([]);
    const initial = (await beta.listBetaFeatures()).find((f) => f.key === ANESTHESIA_RECORD_FEATURE);
    expect(initial).toMatchObject({ enabled: false, changedAt: null, changedByName: null });
    // Switching off what was never on writes nothing.
    await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, false, doctorId);
    expect(await db.select().from(schema.orgFeatureFlags)).toHaveLength(0);

    const on = await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, true, doctorId);
    const state = on.find((f) => f.key === ANESTHESIA_RECORD_FEATURE);
    expect(state).toMatchObject({ enabled: true, changedById: doctorId, changedByName: "Dr Made-up One" });
    expect(await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE)).toBe(true);
    expect(await beta.enabledBetaFeatures()).toEqual([ANESTHESIA_RECORD_FEATURE]);

    // On again by someone else: nothing changes, the record of who switched it stays.
    const again = await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, true, otherDoctorId);
    expect(again.find((f) => f.key === ANESTHESIA_RECORD_FEATURE)).toEqual(state);

    const off = await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, false, otherDoctorId);
    expect(off.find((f) => f.key === ANESTHESIA_RECORD_FEATURE)).toMatchObject({
      enabled: false,
      changedById: otherDoctorId,
      changedByName: "Dr Made-up Two",
    });
    expect(await beta.enabledBetaFeatures()).toEqual([]);
  });

  // --- Export and backup ---

  test("the patient's export carries the record; anonymous leaves out who", async () => {
    const { loadChartPdfRows } = await import("@/lib/export/loadChartPdf");
    const { buildExportPayload } = await import("@/lib/export/chartPdf");
    const c = await newCase({ hospital: "Made-up Hospital" });
    await svc.createEntry(db, "case_doses", dose(c.id, "08:10", { calledOutBy: "Dr Made-up Surgeon" }), doctor());
    await svc.createEntry(
      db,
      "case_staff",
      entry("case_staff", { caseId: c.id, name: "Dr Made-up Surgeon", role: "surgeon", fromAt: T("08:00"), createdAt: T("08:00") }),
      doctor(),
    );
    const rows = await loadChartPdfRows(db as never, c.patientId);
    if (!rows) throw new Error("patient not loaded");
    const full = buildExportPayload(rows, "full");
    expect(full.anesthesia).toHaveLength(1);
    expect(full.anesthesia[0].case).toMatchObject({ id: c.id, hospital: "Made-up Hospital", createdByName: "Dr Made-up One" });
    expect(full.anesthesia[0].doses[0]).toMatchObject({ dose: 2, authorName: "Dr Made-up One", calledOutBy: "Dr Made-up Surgeon" });
    expect(full.anesthesia[0].staff).toHaveLength(1);

    const anon = buildExportPayload(rows, "anon");
    expect(anon.anesthesia[0].doses[0]).toMatchObject({ dose: 2, drug: "Made-up drug", happenedAt: T("08:10") });
    expect(JSON.stringify(anon.anesthesia)).not.toContain("Made-up One");
    expect(JSON.stringify(anon.anesthesia)).not.toContain("Made-up Surgeon");
    expect(JSON.stringify(anon.anesthesia)).not.toContain("Made-up Hospital");
    expect(JSON.stringify(anon.anesthesia)).not.toContain(doctorId);
    expect(JSON.stringify(anon.anesthesia)).not.toContain("device-a");

    const none = await loadChartPdfRows(db as never, await newPatient());
    expect(none && buildExportPayload(none, "full").anesthesia).toEqual([]);
  });

  test("a backup of the record restores it: the case, its entries and a struck one", async () => {
    const backupGen = await import("@/lib/backup/backupGenerator");
    const restore = await import("@/lib/backup/restoreService");
    const { ANESTHESIA_BACKUP_TABLES } = await import("@/lib/backup/tables");
    const c = await newCase();
    const wrong = await svc.createEntry(db, "case_doses", dose(c.id, "08:20", { dose: 20 }), doctor());
    await svc.createEntry(db, "case_doses", dose(c.id, "08:20", { enteredAt: T("08:25"), replaces: wrong.entry.id }), doctor());
    await svc.createEntry(db, "case_readings", entry("case_readings", { caseId: c.id, happenedAt: T("08:30"), enteredAt: T("08:30"), pulse: 70 }), doctor());
    await svc.createEntry(db, "case_checklist", entry("case_checklist", {
      caseId: c.id, happenedAt: T("08:05"), enteredAt: T("08:05"), pause: "checklist_1", answers: { identity: "yes" },
    }), doctor());
    const before = await svc.getCaseRecord(db, c.id);

    const tables = ["patients", ...ANESTHESIA_BACKUP_TABLES];
    const { tablesData } = await backupGen.collectTablesData(tables);
    // Only this patient's rows, so the restore touches nothing else in the scratch database.
    const backup = {
      version: 1,
      tables: Object.fromEntries(
        Object.entries(tablesData).map(([name, t]) => [
          name,
          { columns: t.columns, records: t.records.filter((r) => r.id === c.patientId || r.patient_id === c.patientId) },
        ]),
      ),
    };
    expect(backup.tables.surgical_cases.records).toHaveLength(1);
    expect(backup.tables.case_doses.records).toHaveLength(2);

    // Gone with the patient, then back from the backup.
    await db.delete(schema.patients).where(eq(schema.patients.id, c.patientId));
    expect(await svc.getCase(db, c.id)).toBeNull();
    const results = await restore.executeRestore({
      backupData: backup as never,
      selectedTables: tables,
      conflictStrategy: "skip",
    });
    expect(results.filter((r) => r.failed > 0 || (r.errors ?? []).length > 0)).toEqual([]);
    const after = await svc.getCaseRecord(db, c.id);
    const strip = (r: typeof after) => JSON.parse(JSON.stringify(r, (k, v) => (k === "updatedAt" ? undefined : v)));
    expect(strip(after)).toEqual(strip(before));
    expect(after?.doses.map((d) => d.status).sort()).toEqual(["entered_in_error", "final"]);
    expect(after?.checklists[0].answers).toEqual({ identity: "yes" });
    expect(after?.case.monitors.pulse_oximeter.inUse).toBe(true);
  });
});

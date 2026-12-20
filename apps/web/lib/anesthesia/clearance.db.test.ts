// The two clearances before surgery and the organization's setting (clearance.ts,
// lib/org/surgeryClearance.ts) against a real Postgres. Runs only when
// CLEARANCE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds made-up
// patients and one account, removes them again, and puts the setting and the beta switch back.
//
//   CLEARANCE_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/clearance.db.test.ts
//
// Its own variable, not the anesthesia suite's: that suite ends the app's connection pool when
// it finishes, and this file reads through the same pool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import {
  CLEARANCE_MISSING_CODE,
  CLEARED_STATUS,
  NOT_CLEARED_STATUS,
  validateEntryInput,
  type SurgeryClearanceRule,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import type { AnesthesiaDbOrTx } from "./service";

const url = process.env.CLEARANCE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("clearances before surgery on a scratch database", () => {
  let pool: Pool;
  let db: AnesthesiaDbOrTx;
  let svc: typeof import("./service");
  let clearance: typeof import("./clearance");
  let org: typeof import("@/lib/org/surgeryClearance");
  let beta: typeof import("@/lib/betaFeatures");
  let userId: string;
  let profileBefore: { surgeryClearance: string } | null = null;
  const patientIds: string[] = [];

  const actor = () => ({ id: userId, name: "Made-up Clearance Tester" });
  const marks = (patientId: string) =>
    db
      .select()
      .from(schema.patientClearances)
      .where(and(eq(schema.patientClearances.patientId, patientId), eq(schema.patientClearances.kind, "triage")));

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema }) as unknown as AnesthesiaDbOrTx;
    svc = await import("./service");
    clearance = await import("./clearance");
    org = await import("@/lib/org/surgeryClearance");
    beta = await import("@/lib/betaFeatures");
    const [template] = await db.select().from(schema.users).where(eq(schema.users.email, "amira@demo.firstline.local")).limit(1);
    userId = randomUUID();
    await db.insert(schema.users).values({
      ...template,
      id: userId,
      email: `zz-clear-${userId.slice(0, 8)}@demo.firstline.local`,
      firstName: "Made-up",
      lastName: "Clearance Tester",
    });
    const [row] = await db
      .select({ surgeryClearance: schema.organizationProfile.surgeryClearance })
      .from(schema.organizationProfile)
      .where(eq(schema.organizationProfile.id, 1))
      .limit(1);
    profileBefore = row ?? null;
  });

  afterAll(async () => {
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    await db.delete(schema.orgFeatureFlags).where(eq(schema.orgFeatureFlags.key, ANESTHESIA_RECORD_FEATURE));
    if (profileBefore) {
      await db
        .update(schema.organizationProfile)
        .set({ surgeryClearance: profileBefore.surgeryClearance, updatedBy: null })
        .where(eq(schema.organizationProfile.id, 1));
    } else {
      await db.delete(schema.organizationProfile).where(eq(schema.organizationProfile.id, 1));
    }
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await pool.end();
  });

  async function newPatient(status: string = NOT_CLEARED_STATUS) {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Made-up Clearance", lastName: "Zzclear Testperson", gender: "Female", status })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    return p.id;
  }

  async function assess(patientId: string, ready: boolean, clock: string, replaces: string | null = null) {
    const parsed = validateEntryInput("anesthesia_assessments", {
      id: randomUUID(),
      patientId,
      happenedAt: `2026-12-10T${clock}:00.000Z`,
      enteredAt: `2026-12-10T${clock}:00.000Z`,
      deviceId: "web",
      replaces,
      asaClass: 2,
      plan: "Spinal",
      ready,
    });
    if (!parsed.ok) throw new Error(parsed.errors.join(" "));
    const made = await svc.createEntry(db, "anesthesia_assessments", parsed.value, actor());
    return made.entry.id;
  }

  const use = async (rule: SurgeryClearanceRule, featureOn = true) => {
    await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, featureOn, userId);
    await org.setStoredSurgeryClearance(rule, userId);
  };
  const request = (headers: Record<string, string> = {}) => new Request("http://localhost/api/patient/x", { method: "PATCH", headers });

  test("the migration: the setting defaults to triage only, on a profile row made by something else", async () => {
    const result = await pool.query(
      "select column_default, is_nullable from information_schema.columns where table_name = 'organization_profile' and column_name = 'surgery_clearance'",
    );
    expect(result.rows[0].column_default).toContain("triage");
    expect(result.rows[0].is_nullable).toBe("NO");
  });

  test("saving the setting makes the profile row when there is none, and records who", async () => {
    await db.delete(schema.organizationProfile).where(eq(schema.organizationProfile.id, 1));
    expect(await org.getStoredSurgeryClearance()).toBe("triage");
    await org.setStoredSurgeryClearance("both", userId);
    expect(await org.getStoredSurgeryClearance()).toBe("both");
    const [row] = await db.select().from(schema.organizationProfile).where(eq(schema.organizationProfile.id, 1));
    expect(row.updatedBy).toBe(userId);
    // The other settings keep their defaults.
    expect(row.missionFileAccess).toBe("open_missions");
    expect(row.showPoweredBy).toBe(true);
  });

  test("the setting is applied only while the feature is on", async () => {
    await use("both", false);
    expect(await clearance.surgeryClearanceRule()).toBe("triage");
    expect(await clearance.clearanceSetting()).toEqual({ rule: "both", applied: false });
    expect(await org.surgeryClearanceProfileField([])).toEqual({});
    const patientId = await newPatient();
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS)).toBeNull();

    await use("both", true);
    expect(await clearance.surgeryClearanceRule()).toBe("both");
    expect(await clearance.clearanceSetting()).toEqual({ rule: "both", applied: true });
    expect(await org.surgeryClearanceProfileField([ANESTHESIA_RECORD_FEATURE])).toEqual({ surgeryClearance: "both" });
  });

  test("triage only (the default): setting the status is never refused", async () => {
    await use("triage");
    const patientId = await newPatient();
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS)).toBeNull();
    expect(await clearance.clearedMoveRefusal(null, null, CLEARED_STATUS)).toBeNull();
    const values: Record<string, unknown> = { status: CLEARED_STATUS, triagedBy: { firstName: "Made-up" } };
    const guard = await clearance.guardClearedMove(request({ "x-clearance-check": "1" }), patientId, NOT_CLEARED_STATUS, values);
    expect(guard).toEqual({ response: null, extra: {} });
    expect(values.status).toBe(CLEARED_STATUS);
    const marksOf = await clearance.patientClearance(patientId);
    expect(marksOf).toMatchObject({ rule: "triage", needed: ["triage"], missing: [], triageMarkByHand: false });
    expect(marksOf?.triage.cleared).toBe(false);
  });

  test("anesthesia only: the newest assessment decides", async () => {
    await use("anesthesia");
    const patientId = await newPatient();
    const none = await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS);
    expect(none).toMatchObject({ code: CLEARANCE_MISSING_CODE, missing: ["anesthesia"], rule: "anesthesia" });
    expect(none?.error).toBe(`This patient can't be set to ${CLEARED_STATUS} yet. Missing: "Anesthesia: ready".`);

    const first = await assess(patientId, true, "08:00");
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS)).toBeNull();
    const ready = await clearance.patientClearance(patientId);
    expect(ready?.anesthesia).toMatchObject({ ready: true, assessmentId: first, byName: "Made-up Clearance Tester" });
    expect(ready?.missing).toEqual([]);

    // A correction that says not ready replaces the first one.
    await assess(patientId, false, "09:00", first);
    const again = await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS);
    expect(again?.missing).toEqual(["anesthesia"]);
    expect((await clearance.patientClearance(patientId))?.anesthesia.ready).toBe(false);
  });

  test("a status that is not the step to cleared is never asked about", async () => {
    await use("both");
    const patientId = await newPatient();
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, "Peri-Op / In Surgery")).toBeNull();
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, NOT_CLEARED_STATUS)).toBeNull();
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, undefined)).toBeNull();
    // Back from a later status: they were cleared before.
    expect(await clearance.clearedMoveRefusal(patientId, "Peri-Op / In Surgery", CLEARED_STATUS)).toBeNull();
    expect(await clearance.clearedMoveRefusal(patientId, CLEARED_STATUS, CLEARED_STATUS)).toBeNull();
  });

  test("both: triage gives its mark by hand, the assessment gives the other", async () => {
    await use("both");
    const patientId = await newPatient();
    const neither = await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS);
    expect(neither?.missing).toEqual(["triage", "anesthesia"]);
    expect((await clearance.patientClearance(patientId))?.triageMarkByHand).toBe(true);

    const marked = await clearance.setTriageMark(patientId, true, actor());
    expect(marked?.triage).toMatchObject({ cleared: true, fromStatus: false, markedByName: "Made-up Clearance Tester" });
    expect(marked?.missing).toEqual(["anesthesia"]);
    expect((await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS))?.missing).toEqual(["anesthesia"]);

    await assess(patientId, true, "08:00");
    expect(await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS)).toBeNull();

    // Taking the mark back is a new row; the first stays.
    const takenBack = await clearance.setTriageMark(patientId, false, actor());
    expect(takenBack?.triage.cleared).toBe(false);
    expect(takenBack?.missing).toEqual(["triage"]);
    expect((await clearance.clearedMoveRefusal(patientId, NOT_CLEARED_STATUS, CLEARED_STATUS))?.missing).toEqual(["triage"]);
    expect(await marks(patientId)).toHaveLength(2);
  });

  test("sending the state the mark already has adds nothing", async () => {
    await use("both");
    const patientId = await newPatient();
    await clearance.setTriageMark(patientId, false, actor());
    expect(await marks(patientId)).toHaveLength(0);
    await clearance.setTriageMark(patientId, true, actor());
    await clearance.setTriageMark(patientId, true, actor());
    expect(await marks(patientId)).toHaveLength(1);
  });

  test("the hand mark is only for the setting that asks for both", async () => {
    const patientId = await newPatient();
    for (const rule of ["triage", "anesthesia"] as const) {
      await use(rule);
      await expect(clearance.setTriageMark(patientId, true, actor())).rejects.toBeInstanceOf(clearance.TriageMarkNotNeeded);
    }
    expect(await marks(patientId)).toHaveLength(0);
    await use("both");
    expect(await clearance.setTriageMark(randomUUID(), true, actor())).toBeNull();
    expect(await clearance.patientClearance("not-a-uuid")).toBeNull();
  });

  test("a patient already cleared shows both needs as past, whatever the marks", async () => {
    await use("both");
    const patientId = await newPatient(CLEARED_STATUS);
    const view = await clearance.patientClearance(patientId);
    expect(view?.triage).toMatchObject({ cleared: true, fromStatus: true });
    expect(view?.missing).toEqual([]);
    expect(view?.triageMarkByHand).toBe(false);
  });

  test("a client that asks is told plainly (409); nothing in its change is touched", async () => {
    await use("both");
    const patientId = await newPatient();
    const values: Record<string, unknown> = { status: CLEARED_STATUS, triagedBy: { firstName: "Made-up" }, priority: "High" };
    const guard = await clearance.guardClearedMove(request({ "x-clearance-check": "1" }), patientId, NOT_CLEARED_STATUS, values);
    expect(guard.response?.status).toBe(409);
    const body = await guard.response?.json();
    expect(body).toMatchObject({ code: CLEARANCE_MISSING_CODE, missing: ["triage", "anesthesia"], rule: "both" });
    expect(body.error).toContain('"Triage: cleared" and "Anesthesia: ready"');
  });

  test("an older phone: its other changes are saved, the status stays, and the answer says why", async () => {
    await use("both");
    const patientId = await newPatient();
    const values: Record<string, unknown> = { status: CLEARED_STATUS, triagedBy: { firstName: "Made-up" }, priority: "High" };
    const guard = await clearance.guardClearedMove(request(), patientId, NOT_CLEARED_STATUS, values);
    expect(guard.response).toBeNull();
    expect(values).toEqual({ priority: "High" });
    expect(guard.extra.clearance).toMatchObject({ code: CLEARANCE_MISSING_CODE, missing: ["triage", "anesthesia"] });
  });

  test("a new patient sent as cleared starts as not cleared where more than triage is asked for", async () => {
    await use("anesthesia");
    const values: Record<string, unknown> = { firstName: "Made-up", status: CLEARED_STATUS };
    const guard = await clearance.guardClearedMove(request(), null, null, values, NOT_CLEARED_STATUS);
    expect(guard.response).toBeNull();
    expect(values.status).toBe(NOT_CLEARED_STATUS);
    expect(guard.extra.clearance?.missing).toEqual(["anesthesia"]);
    // A new patient sent as not cleared, as the forms do, is not touched.
    const plain: Record<string, unknown> = { firstName: "Made-up", status: NOT_CLEARED_STATUS };
    expect(await clearance.guardClearedMove(request(), null, null, plain, NOT_CLEARED_STATUS)).toEqual({ response: null, extra: {} });
    expect(plain.status).toBe(NOT_CLEARED_STATUS);
  });

  test("the marks go with their patient: removing the patient removes them", async () => {
    await use("both");
    const patientId = await newPatient();
    await clearance.setTriageMark(patientId, true, actor());
    expect(await marks(patientId)).toHaveLength(1);
    await db.delete(schema.patients).where(eq(schema.patients.id, patientId));
    expect(await marks(patientId)).toHaveLength(0);
  });

  test("the marks are in the backup lists and restore after patients and users", async () => {
    const { backupTablesFor } = await import("@/lib/backup/tables");
    const { TABLE_RESTORE_ORDER, TABLE_COLUMN_MAPS } = await import("@/lib/backup/columnMaps");
    for (const mode of ["clinical", "full_migration"]) expect(backupTablesFor(mode)).toContain("patient_clearances");
    const order = TABLE_RESTORE_ORDER;
    expect(order.indexOf("patient_clearances")).toBeGreaterThan(order.indexOf("patients"));
    expect(order.indexOf("patient_clearances")).toBeGreaterThan(order.indexOf("users"));
    expect(Object.keys(TABLE_COLUMN_MAPS.patient_clearances.columns)).toHaveLength(7);
    expect(TABLE_COLUMN_MAPS.organization_profile.columns.surgery_clearance).toBe("surgeryClearance");
  });
});

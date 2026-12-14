// The visits service (service.ts), prescription items (lib/rx/items.ts) and restore of visits and
// prescriptions (lib/backup/restoreService.ts) against a real Postgres. Runs only when
// VISITS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds made-up
// patients, calls and prescriptions and removes them again.
//
//   VISITS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/visits
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { ObservationInput } from "@firstline/shared/visits";
import type { VisitsDbOrTx } from "./types";

const url = process.env.VISITS_TEST_DATABASE_URL;
// restoreService and the rx route helpers use the app's `db`, which reads DATABASE_URL on first use.
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("visits service on a scratch database", () => {
  let pool: Pool;
  let db: VisitsDbOrTx;
  let svc: typeof import("./service");
  let items: typeof import("@/lib/rx/items");
  let restore: typeof import("@/lib/backup/restoreService");
  let adminId: string;
  const patientIds: string[] = [];
  const callIds: string[] = [];
  const user = () => ({ id: adminId });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema }) as unknown as VisitsDbOrTx;
    svc = await import("./service");
    items = await import("@/lib/rx/items");
    restore = await import("@/lib/backup/restoreService");
    const [admin] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, "amira@demo.firstline.local"))
      .limit(1);
    adminId = admin.id;
  });

  afterAll(async () => {
    if (callIds.length) await db.delete(schema.videoCallSessions).where(inArray(schema.videoCallSessions.id, callIds));
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  async function newPatient(firstName = "Made-up Visit") {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName, lastName: "Zzvisit Testperson", gender: "Female" })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    return p.id;
  }

  const temp = (effectiveAt: string, value: number | null = 37, extra: Partial<ObservationInput> = {}): ObservationInput => ({
    category: "vital_signs",
    codeSystem: "http://loinc.org",
    code: "8310-5",
    text: "Temperature",
    valueNum: value,
    unit: "Cel",
    effectiveAt,
    ...extra,
  });

  test("a visit made with a client id is made once; the same id on another patient is refused", async () => {
    const p = await newPatient();
    const other = await newPatient();
    const id = randomUUID();
    const input = { id, class: "AMB" as const, startAt: "2026-12-10T09:00:00.000Z", reasonText: "Review" };
    const a = await svc.createEncounter(db, p, input, user());
    const b = await svc.createEncounter(db, p, { ...input, reasonText: "Changed on retry" }, user());
    expect(b).toEqual(a);
    expect(a.status).toBe("in_progress");
    expect(a.recordedById).toBe(adminId);
    expect(a.recordedByName).toBeTruthy();
    const rows = await db.select().from(schema.patientEncounters).where(eq(schema.patientEncounters.patientId, p));
    expect(rows).toHaveLength(1);
    await expect(svc.createEncounter(db, other, input, user())).rejects.toMatchObject({ code: "id_conflict" });
    await expect(svc.createEncounter(db, randomUUID(), { class: "AMB", startAt: input.startAt }, user())).rejects.toMatchObject({
      code: "patient_not_found",
    });
  });

  test("observations with client ids are made once; a retry answers the same rows and visit", async () => {
    const p = await newPatient();
    const ids = [randomUUID(), randomUUID()];
    const req = {
      localDate: "2026-12-10",
      items: [temp("2026-12-10T10:00:00.000Z", 37.2, { id: ids[0] }), temp("2026-12-10T10:00:00.000Z", 37.4, { id: ids[1] })],
    };
    const first = await svc.createObservations(db, p, req, user());
    const again = await svc.createObservations(db, p, req, user());
    expect(again.observations.map((o) => o.id)).toEqual(ids);
    expect(again.observations).toEqual(first.observations);
    expect(again.encounters.map((e) => e.id)).toEqual(first.encounters.map((e) => e.id));
    const rows = await db.select().from(schema.patientObservations).where(eq(schema.patientObservations.patientId, p));
    expect(rows).toHaveLength(2);
    expect(first.observations[0].valueNum).toBe(37.2);
    const other = await newPatient();
    await expect(svc.createObservations(db, other, req, user())).rejects.toMatchObject({ code: "id_conflict" });
  });

  test("a vital without a visit goes into the day's open visit, else a new in-person one", async () => {
    const p = await newPatient();
    const first = await svc.createObservations(db, p, { localDate: "2026-12-10", items: [temp("2026-12-10T08:00:00.000Z")] }, user());
    expect(first.encounters).toHaveLength(1);
    const made = first.encounters[0];
    expect(made).toMatchObject({ class: "AMB", status: "in_progress", source: "clinician" });
    expect(made.startAt).toBe("2026-12-10T08:00:00.000Z");

    const second = await svc.createObservations(db, p, { localDate: "2026-12-10", items: [temp("2026-12-10T16:00:00.000Z")] }, user());
    expect(second.encounters.map((e) => e.id)).toEqual([made.id]);

    const nextDay = await svc.createObservations(db, p, { localDate: "2026-12-11", items: [temp("2026-12-11T09:00:00.000Z")] }, user());
    expect(nextDay.encounters[0].id).not.toBe(made.id);

    // A finished visit of the day doesn't take new vitals without being chosen.
    await svc.updateEncounter(db, p, nextDay.encounters[0].id, { status: "finished" }, user());
    const afterFinish = await svc.createObservations(db, p, { localDate: "2026-12-11", items: [temp("2026-12-11T11:00:00.000Z")] }, user());
    expect(afterFinish.encounters[0].id).not.toBe(nextDay.encounters[0].id);
  });

  test("the day's visit across midnight in two time zones (client offset sent)", async () => {
    // UTC−5: a visit at 00:10 local on the 13th takes a vital at 23:30 local on the 13th;
    // one at 23:50 on the 12th doesn't.
    const ny = await newPatient("Made-up West");
    const before = await svc.createEncounter(db, ny, { class: "AMB", startAt: "2026-12-13T04:50:00.000Z" }, user());
    const after = await svc.createEncounter(db, ny, { class: "AMB", startAt: "2026-12-13T05:10:00.000Z" }, user());
    const westRes = await svc.createObservations(
      db,
      ny,
      { localDate: "2026-12-13", utcOffsetMinutes: -300, items: [temp("2026-12-14T04:30:00.000Z")] },
      user(),
    );
    expect(westRes.encounters.map((e) => e.id)).toEqual([after.id]);
    expect(westRes.encounters[0].id).not.toBe(before.id);

    // UTC+9: a vital at 00:30 local on the 14th; the open visit at 23:50 on the 13th was
    // yesterday there, so a new visit is made.
    const tokyo = await newPatient("Made-up East");
    const lastNight = await svc.createEncounter(db, tokyo, { class: "AMB", startAt: "2026-12-13T14:50:00.000Z" }, user());
    const eastRes = await svc.createObservations(
      db,
      tokyo,
      { localDate: "2026-12-14", utcOffsetMinutes: 540, items: [temp("2026-12-13T15:30:00.000Z")] },
      user(),
    );
    expect(eastRes.encounters).toHaveLength(1);
    expect(eastRes.encounters[0].id).not.toBe(lastNight.id);
    await svc.updateEncounter(db, tokyo, eastRes.encounters[0].id, { status: "finished" }, user());
    // The same request read in UTC−5 (10:30 on the 13th) joins it.
    const eastAsWest = await svc.createObservations(
      db,
      tokyo,
      { localDate: "2026-12-13", utcOffsetMinutes: -300, items: [temp("2026-12-13T15:35:00.000Z")] },
      user(),
    );
    expect(eastAsWest.encounters.map((e) => e.id)).toEqual([lastNight.id]);
  });

  test("an item naming a visit must name one of this patient's visits that isn't removed", async () => {
    const p = await newPatient();
    const other = await newPatient();
    const otherVisit = await svc.createEncounter(db, other, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    await expect(
      svc.createObservations(db, p, { items: [temp("2026-12-10T09:05:00.000Z", 37, { encounterId: otherVisit.id })] }, user()),
    ).rejects.toMatchObject({ code: "encounter_not_found" });
    const mine = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    await svc.updateEncounter(db, p, mine.id, { status: "entered_in_error" }, user());
    await expect(
      svc.createObservations(db, p, { items: [temp("2026-12-10T09:05:00.000Z", 37, { encounterId: mine.id })] }, user()),
    ).rejects.toMatchObject({ code: "encounter_removed" });
  });

  test("removing a visit removes its observations in the same transaction; a removed visit stays removed", async () => {
    const p = await newPatient();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    const keep = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-09T09:00:00.000Z", status: "finished" }, user());
    await svc.createObservations(
      db,
      p,
      {
        items: [
          temp("2026-12-10T09:05:00.000Z", 37, { encounterId: v.id }),
          temp("2026-12-10T09:06:00.000Z", 38, { encounterId: v.id }),
          temp("2026-12-09T09:05:00.000Z", 36.5, { encounterId: keep.id }),
        ],
      },
      user(),
    );
    const removed = await svc.updateEncounter(db, p, v.id, { status: "entered_in_error" }, user());
    expect(removed?.status).toBe("entered_in_error");
    const all = await svc.listObservations(db, p, { all: true });
    expect(all.filter((o) => o.encounterId === v.id).map((o) => o.status)).toEqual(["entered_in_error", "entered_in_error"]);
    expect(all.find((o) => o.encounterId === keep.id)?.status).toBe("final");
    expect((await svc.listObservations(db, p)).map((o) => o.encounterId)).toEqual([keep.id]);
    expect((await svc.listEncounters(db, p)).map((e) => e.id)).toEqual([keep.id]);
    expect((await svc.listEncounters(db, p, { all: true })).map((e) => e.id)).toEqual([v.id, keep.id]);

    // Removing again is a no-op; any other edit is refused.
    expect((await svc.updateEncounter(db, p, v.id, { status: "entered_in_error" }, user()))?.id).toBe(v.id);
    await expect(svc.updateEncounter(db, p, v.id, { status: "finished" }, user())).rejects.toMatchObject({
      code: "encounter_removed",
    });
    // Another patient's id is simply not found.
    expect(await svc.updateEncounter(db, await newPatient(), keep.id, { note: "x" }, user())).toBeNull();
  });

  // ── Undo of a removed visit (Q95) ──

  async function otherUserId(): Promise<string> {
    const [u] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, "omar@demo.firstline.local"))
      .limit(1);
    return u.id;
  }

  test("restore: the visit and exactly the rows removed with it come back with their statuses", async () => {
    const p = await newPatient();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z", status: "finished" }, user());
    const made = await svc.createObservations(
      db,
      p,
      {
        items: [
          temp("2026-12-10T09:05:00.000Z", 37, { encounterId: v.id }),
          temp("2026-12-10T09:06:00.000Z", 38, { encounterId: v.id }),
          temp("2026-12-10T09:07:00.000Z", 39, { encounterId: v.id }),
        ],
      },
      user(),
    );
    const [kept, amended, separate] = made.observations;
    await svc.updateObservation(db, p, amended.id, { valueNum: 38.2 }, user());
    // Removed on its own before the visit: stays removed after the restore.
    const removedAlone = await svc.updateObservation(db, p, separate.id, { status: "entered_in_error" }, user());
    const [aloneRow] = await db.select().from(schema.patientObservations).where(eq(schema.patientObservations.id, separate.id));
    expect(aloneRow).toMatchObject({ removedById: adminId, removedFromStatus: "final", removedWithVisit: false });
    expect(aloneRow.removedAt?.toISOString()).toBe(removedAlone?.updatedAt);

    const at = new Date("2026-12-14T10:00:00.000Z");
    const removed = await svc.updateEncounter(db, p, v.id, { status: "entered_in_error" }, user(), at);
    expect(removed).toMatchObject({ status: "entered_in_error", removedAt: at.toISOString(), removedById: adminId });
    const [encRow] = await db.select().from(schema.patientEncounters).where(eq(schema.patientEncounters.id, v.id));
    expect(encRow.removedFromStatus).toBe("finished");
    const withVisit = await db.select().from(schema.patientObservations).where(eq(schema.patientObservations.encounterId, v.id));
    const byId = new Map(withVisit.map((r) => [r.id, r]));
    expect(byId.get(kept.id)).toMatchObject({ status: "entered_in_error", removedFromStatus: "final", removedWithVisit: true });
    expect(byId.get(amended.id)).toMatchObject({ status: "entered_in_error", removedFromStatus: "amended", removedWithVisit: true });
    expect(byId.get(separate.id)?.removedWithVisit).toBe(false);

    const back = await svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: false }, new Date(at.getTime() + 5 * 60_000));
    expect(back?.encounter).toMatchObject({ status: "finished", removedAt: null, removedById: null });
    expect(back?.observations.map((o) => [o.id, o.status]).sort()).toEqual(
      [[kept.id, "final"], [amended.id, "amended"]].sort(),
    );
    const after = await svc.listObservations(db, p, { all: true });
    expect(after.find((o) => o.id === separate.id)?.status).toBe("entered_in_error");
    expect((await svc.listObservations(db, p)).map((o) => o.id).sort()).toEqual([kept.id, amended.id].sort());
    expect((await svc.listEncounters(db, p))[0]).toMatchObject({ id: v.id, observationCount: 2 });
    const [cleared] = await db.select().from(schema.patientObservations).where(eq(schema.patientObservations.id, kept.id));
    expect(cleared).toMatchObject({ removedAt: null, removedById: null, removedFromStatus: null, removedWithVisit: false });

    // A retried restore answers the visit unchanged and brings nothing more back.
    const again = await svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: false });
    expect(again).toMatchObject({ encounter: { status: "finished" }, observations: [] });
    // Another patient's visit id is not found.
    expect(await svc.restoreEncounter(db, await newPatient(), v.id, { id: adminId, isAdmin: true })).toBeNull();
  });

  test("restore: only the remover or an admin, and only within 20 minutes", async () => {
    const p = await newPatient();
    const omar = await otherUserId();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    await svc.createObservations(db, p, { items: [temp("2026-12-10T09:05:00.000Z", 37, { encounterId: v.id })] }, user());
    const at = new Date("2026-12-14T10:00:00.000Z");
    await svc.updateEncounter(db, p, v.id, { status: "entered_in_error" }, { id: omar }, at);

    const soon = new Date(at.getTime() + 60_000);
    await expect(svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: false }, soon)).rejects.toMatchObject({
      code: "restore_not_allowed",
      message: svc.RESTORE_MESSAGES.notAllowed,
    });
    const late = new Date(at.getTime() + 20 * 60_000 + 1);
    await expect(svc.restoreEncounter(db, p, v.id, { id: omar, isAdmin: false }, late)).rejects.toMatchObject({
      code: "restore_expired",
      message: "This visit was removed more than 20 minutes ago, so it can't be brought back. Add it again instead.",
    });
    await expect(svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: true }, late)).rejects.toMatchObject({
      code: "restore_expired",
    });
    // Nothing changed by the refusals.
    expect((await svc.listEncounters(db, p)).length).toBe(0);
    // An admin within the window may restore someone else's removal.
    const back = await svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: true }, new Date(at.getTime() + 20 * 60_000));
    expect(back?.encounter.status).toBe("in_progress");
    expect(back?.observations).toHaveLength(1);
  });

  test("restore: a visit removed before removals were recorded can't come back", async () => {
    const p = await newPatient();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    // As an older server left it: removed, with no removal facts.
    await db.update(schema.patientEncounters).set({ status: "entered_in_error" }).where(eq(schema.patientEncounters.id, v.id));
    await expect(svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: true })).rejects.toMatchObject({
      code: "restore_unavailable",
    });
  });

  test("restore of a single reading (Q108): its status back, guard as for visits, 409 cases", async () => {
    const p = await newPatient();
    const omar = await otherUserId();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z", status: "finished" }, user());
    const made = await svc.createObservations(
      db,
      p,
      { items: [temp("2026-12-10T09:05:00.000Z", 37, { encounterId: v.id }), temp("2026-12-10T09:06:00.000Z", 38, { encounterId: v.id })] },
      user(),
    );
    const [one, two] = made.observations;
    await svc.updateObservation(db, p, one.id, { valueNum: 37.4 }, user());

    // Not removed: 409.
    await expect(svc.restoreObservation(db, p, one.id, { id: adminId, isAdmin: false })).rejects.toMatchObject({
      code: "observation_not_removed",
    });

    const removed = await svc.updateObservation(db, p, one.id, { status: "entered_in_error" }, user());
    expect(removed?.removedAt).toBeTruthy();
    expect(removed?.removedById).toBe(adminId);
    const removedAt = new Date(removed!.removedAt!);

    // Someone else: refused (403); the remover after 20 minutes: refused (409).
    await expect(
      svc.restoreObservation(db, p, one.id, { id: omar, isAdmin: false }, new Date(removedAt.getTime() + 60_000)),
    ).rejects.toMatchObject({ code: "restore_not_allowed", message: svc.OBSERVATION_RESTORE_MESSAGES.notAllowed });
    await expect(
      svc.restoreObservation(db, p, one.id, { id: adminId, isAdmin: false }, new Date(removedAt.getTime() + 20 * 60_000 + 1)),
    ).rejects.toMatchObject({ code: "restore_expired" });
    // Another patient's id is not found.
    expect(await svc.restoreObservation(db, await newPatient(), one.id, { id: adminId, isAdmin: true })).toBeNull();

    const back = await svc.restoreObservation(db, p, one.id, { id: adminId, isAdmin: false }, new Date(removedAt.getTime() + 5 * 60_000));
    expect(back).toMatchObject({ id: one.id, status: "amended", removedAt: null, removedById: null });
    expect((await svc.listObservations(db, p)).map((o) => o.id).sort()).toEqual([one.id, two.id].sort());

    // An admin may bring back someone else's removal within the window.
    await svc.updateObservation(db, p, two.id, { status: "entered_in_error" }, { id: omar });
    expect((await svc.restoreObservation(db, p, two.id, { id: adminId, isAdmin: true }))?.status).toBe("final");

    // A reading in a removed visit: 409 with a plain reason, removed on its own first or with the visit.
    await svc.updateObservation(db, p, two.id, { status: "entered_in_error" }, user());
    await svc.updateEncounter(db, p, v.id, { status: "entered_in_error" }, user());
    for (const id of [one.id, two.id]) {
      await expect(svc.restoreObservation(db, p, id, { id: adminId, isAdmin: true })).rejects.toMatchObject({
        code: "encounter_removed",
        message: svc.OBSERVATION_RESTORE_MESSAGES.visitRemoved,
      });
    }
    // Bringing the visit back returns the reading removed with it, not the one removed alone,
    // which can then be brought back on its own.
    const visitBack = await svc.restoreEncounter(db, p, v.id, { id: adminId, isAdmin: false });
    expect(visitBack?.observations.map((o) => o.id)).toEqual([one.id]);
    expect((await svc.restoreObservation(db, p, two.id, { id: adminId, isAdmin: false }))?.status).toBe("final");
  });

  test("restore of a reading removed before removals were recorded can't come back", async () => {
    const p = await newPatient();
    const made = await svc.createObservations(db, p, { items: [temp("2026-12-10T09:05:00.000Z")] }, user());
    const id = made.observations[0].id;
    await db.update(schema.patientObservations).set({ status: "entered_in_error" }).where(eq(schema.patientObservations.id, id));
    await expect(svc.restoreObservation(db, p, id, { id: adminId, isAdmin: true })).rejects.toMatchObject({
      code: "restore_unavailable",
    });
  });

  test("visit edits: fields, end before start refused, unknown mission refused", async () => {
    const p = await newPatient();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    const e = await svc.updateEncounter(
      db,
      p,
      v.id,
      { reasonText: "Wound check", endAt: "2026-12-10T09:30:00.000Z", status: "finished", class: "HH" },
      user(),
    );
    expect(e).toMatchObject({ reasonText: "Wound check", endAt: "2026-12-10T09:30:00.000Z", status: "finished", class: "HH" });
    await expect(svc.updateEncounter(db, p, v.id, { startAt: "2026-12-10T10:00:00.000Z" }, user())).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(svc.updateEncounter(db, p, v.id, { missionId: randomUUID() }, user())).rejects.toMatchObject({
      code: "mission_not_found",
    });
  });

  test("observation edits: a changed value is amended; DELETE removes; removed rows can't be edited", async () => {
    const p = await newPatient();
    const res = await svc.createObservations(db, p, { localDate: "2026-12-10", items: [temp("2026-12-10T09:00:00.000Z", 37)] }, user());
    const o = res.observations[0];
    const edited = await svc.updateObservation(db, p, o.id, { valueNum: 37.5 }, user());
    expect(edited).toMatchObject({ valueNum: 37.5, status: "amended" });
    const noted = await svc.updateObservation(db, p, o.id, { note: "Rechecked" }, user());
    expect(noted?.status).toBe("amended");
    await expect(svc.updateObservation(db, p, o.id, { valueNum: null }, user())).rejects.toMatchObject({ code: "invalid" });
    const gone = await svc.updateObservation(db, p, o.id, { status: "entered_in_error" }, user());
    expect(gone?.status).toBe("entered_in_error");
    expect((await svc.updateObservation(db, p, o.id, { status: "entered_in_error" }, user()))?.id).toBe(o.id);
    await expect(svc.updateObservation(db, p, o.id, { valueNum: 36 }, user())).rejects.toMatchObject({
      code: "observation_removed",
    });
    expect(await svc.listObservations(db, p)).toHaveLength(0);
  });

  test("blood pressure as components, labs as text; filters by category and visit", async () => {
    const p = await newPatient();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    await svc.createObservations(
      db,
      p,
      {
        items: [
          {
            category: "vital_signs",
            codeSystem: "http://loinc.org",
            code: "85354-9",
            text: "Blood pressure",
            components: [
              { code: "8480-6", value: 120, unit: "mm[Hg]" },
              { code: "8462-4", value: 80, unit: "mm[Hg]" },
            ],
            effectiveAt: "2026-12-10T09:05:00.000Z",
            encounterId: v.id,
          },
          { category: "laboratory", text: "COVID-19 test", valueText: "Negative", effectiveAt: "2026-12-10T09:10:00.000Z", encounterId: v.id },
        ],
      },
      user(),
    );
    const vitals = await svc.listObservations(db, p, { category: "vital_signs", encounterId: v.id });
    expect(vitals).toHaveLength(1);
    expect(vitals[0].components).toEqual([
      { code: "8480-6", value: 120, unit: "mm[Hg]" },
      { code: "8462-4", value: 80, unit: "mm[Hg]" },
    ]);
    const labs = await svc.listObservations(db, p, { category: "laboratory" });
    expect(labs.map((l) => l.valueText)).toEqual(["Negative"]);
    const [summary] = await svc.listEncounters(db, p);
    expect(summary.observationCount).toBe(2);
  });

  test("visit summaries list the notes tied to them; notes outside keep none", async () => {
    const p = await newPatient();
    const v = await svc.createEncounter(db, p, { class: "AMB", startAt: "2026-12-10T09:00:00.000Z" }, user());
    const [tied] = await db
      .insert(schema.notes)
      .values({ patientId: p, email: "made-up@example.invalid", noteType: "blank", date: new Date(), encounterId: v.id })
      .returning({ id: schema.notes.id });
    await db.insert(schema.notes).values({ patientId: p, email: "made-up@example.invalid", noteType: "blank", date: new Date() });
    const [summary] = await svc.listEncounters(db, p);
    expect(summary.noteIds).toEqual([tied.id]);
    expect((await svc.findLinkableEncounter(db, p, v.id))?.id).toBe(v.id);
    expect(await svc.findLinkableEncounter(db, await newPatient(), v.id)).toBeNull();
  });

  test("a call's visit: planned at start, in progress on join, finished with an end; missed → cancelled", async () => {
    const p = await newPatient();
    const created = new Date("2026-12-10T09:00:00.000Z");
    const [call] = await db
      .insert(schema.videoCallSessions)
      .values({
        patientId: p,
        roomName: `made-up-room-${randomUUID()}`,
        startedById: adminId,
        inviteToken: randomUUID(),
        expiresAt: new Date(created.getTime() + 3_600_000),
        status: "pending",
        createdAt: created,
      })
      .returning();
    callIds.push(call.id);

    const visit = await (db as typeof db & { transaction: Function }).transaction((tx: never) =>
      svc.createVisitForCall(tx, call),
    );
    expect(visit).toMatchObject({ class: "VR", status: "planned", source: "video_call", videoCallSessionId: call.id });
    expect(visit.startAt).toBe(created.toISOString());
    // Calling it again (a reused call) keeps the same visit.
    const again = await (db as typeof db & { transaction: Function }).transaction((tx: never) =>
      svc.createVisitForCall(tx, call),
    );
    expect(again.id).toBe(visit.id);

    const joined = new Date("2026-12-10T09:02:00.000Z");
    const active = await svc.syncVisitWithCall(db, { id: call.id, status: "active", startedAt: joined, endedAt: null });
    expect(active).toMatchObject({ status: "in_progress", startAt: joined.toISOString(), endAt: null });
    // A repeated event writes nothing.
    const repeat = await svc.syncVisitWithCall(db, { id: call.id, status: "active", startedAt: joined, endedAt: null });
    expect(repeat?.updatedAt).toBe(active?.updatedAt);
    // Someone leaving while the call goes on doesn't end the visit.
    const left = await svc.syncVisitWithCall(db, { id: call.id, status: "active", startedAt: joined, endedAt: new Date("2026-12-10T09:05:00Z") });
    expect(left?.endAt).toBeNull();

    const ended = new Date("2026-12-10T09:20:00.000Z");
    const done = await svc.syncVisitWithCall(db, { id: call.id, status: "completed", startedAt: joined, endedAt: ended });
    expect(done).toMatchObject({ status: "finished", endAt: ended.toISOString() });

    // The transcript note finds the call's visit.
    expect(await svc.encounterIdForCall(db, p, call.id)).toBe(visit.id);
    expect(await svc.encounterIdForCall(db, await newPatient(), call.id)).toBeNull();

    const [missed] = await db
      .insert(schema.videoCallSessions)
      .values({
        patientId: p,
        roomName: `made-up-room-${randomUUID()}`,
        startedById: adminId,
        inviteToken: randomUUID(),
        expiresAt: new Date(created.getTime() + 3_600_000),
        status: "pending",
        createdAt: created,
      })
      .returning();
    callIds.push(missed.id);
    await (db as typeof db & { transaction: Function }).transaction((tx: never) => svc.createVisitForCall(tx, missed));
    const cancelled = await svc.syncVisitWithCall(db, { id: missed.id, status: "missed", startedAt: null, endedAt: ended });
    expect(cancelled).toMatchObject({ status: "cancelled", endAt: ended.toISOString() });

    // A visit a clinician removed stays removed whatever the call does.
    await svc.updateEncounter(db, p, cancelled!.id, { status: "entered_in_error" }, user());
    const after = await svc.syncVisitWithCall(db, { id: missed.id, status: "completed", startedAt: joined, endedAt: ended });
    expect(after?.status).toBe("entered_in_error");
    // A call without a visit is a no-op.
    expect(await svc.syncVisitWithCall(db, { id: randomUUID(), status: "active", startedAt: null, endedAt: null })).toBeNull();
  });

  async function newRxOrder(patientId: string, prescriptions: unknown[]) {
    const [o] = await db
      .insert(schema.rxOrders)
      .values({
        patientId,
        rxOrderId: `RX-TEST-${randomUUID().slice(0, 6)}`,
        prescribingDr: "Made-up Doctor",
        drEmail: "made-up@example.invalid",
        drId: adminId,
        prescribedDate: new Date(),
        validTill: new Date(),
        city: "Made-up City",
        prescriptions: prescriptions as never,
      })
      .returning();
    return o;
  }

  const line = (medication: string, dosage = "1 tab", frequency = "Daily", diagnosis = "Made-up") => ({
    medication,
    dosage,
    frequency,
    diagnosis,
  });

  test("writeRxItems: 3 lines → 3 rows; edited to 2 → the removed line's row is gone, codes kept", async () => {
    const p = await newPatient();
    const order = await newRxOrder(p, [line("Paracetamol"), line("Enoxaparin"), line("Omeprazole")]);
    await (db as typeof db & { transaction: Function }).transaction((tx: never) => items.writeRxItems(tx, order));
    const rows = () =>
      db.select().from(schema.rxOrderItems).where(eq(schema.rxOrderItems.rxOrderId, order.id)).orderBy(schema.rxOrderItems.position);
    const three = await rows();
    expect(three.map((r) => [r.position, r.medicationText, r.id])).toEqual([
      [0, "Paracetamol", items.rxItemId(order.id, 0)],
      [1, "Enoxaparin", items.rxItemId(order.id, 1)],
      [2, "Omeprazole", items.rxItemId(order.id, 2)],
    ]);
    // A code set on the first row survives an edit that keeps its text.
    await db.update(schema.rxOrderItems).set({ codeSystem: "made-up", code: "123" }).where(eq(schema.rxOrderItems.id, three[0].id));

    const edited = { ...order, prescriptions: [line("Paracetamol", "500 mg"), line("Ibuprofen")] };
    await (db as typeof db & { transaction: Function }).transaction((tx: never) => items.writeRxItems(tx, edited));
    const two = await rows();
    expect(two.map((r) => [r.position, r.medicationText, r.dosage])).toEqual([
      [0, "Paracetamol", "500 mg"],
      [1, "Ibuprofen", "1 tab"],
    ]);
    expect(two.map((r) => r.id)).not.toContain(items.rxItemId(order.id, 2));
    expect(two[0]).toMatchObject({ codeSystem: "made-up", code: "123" });
    expect(two[1].code).toBeNull();
  });

  test("restore of a backup from before Phase 4: items rebuilt from the JSON, no visits", async () => {
    const p = await newPatient("Made-up Restore");
    const orderId = randomUUID();
    const backup = {
      version: 1,
      tables: {
        rx_orders: {
          columns: ["id", "patient_id", "rx_order_id", "prescriptions"],
          records: [
            {
              id: orderId,
              patient_id: p,
              rx_order_id: "RX-OLD-1",
              prescribing_dr: "Made-up Doctor",
              dr_email: "made-up@example.invalid",
              dr_id: adminId,
              prescribed_date: new Date().toISOString(),
              valid_till: new Date().toISOString(),
              city: "Made-up City",
              prescriptions: JSON.stringify([line("Paracetamol"), line("", "", "", ""), line("Ibuprofen"), line("Omeprazole")]),
            },
          ],
        },
      },
    };
    const results = await restore.executeRestore({ backupData: backup, selectedTables: ["rx_orders"], conflictStrategy: "skip" });
    const rebuilt = results.find((r) => r.tableName === restore.RX_ITEMS_FROM_JSON);
    expect(rebuilt?.inserted).toBe(3);
    const rows = await db
      .select()
      .from(schema.rxOrderItems)
      .where(eq(schema.rxOrderItems.rxOrderId, orderId))
      .orderBy(schema.rxOrderItems.position);
    // The empty line keeps its place in the JSON but gets no row.
    expect(rows.map((r) => [r.position, r.medicationText])).toEqual([
      [0, "Paracetamol"],
      [2, "Ibuprofen"],
      [3, "Omeprazole"],
    ]);
    expect(rows.map((r) => r.id)).toEqual([0, 2, 3].map((i) => items.rxItemId(orderId, i)));
    expect(await svc.listEncounters(db, p, { all: true })).toEqual([]);

    // Restoring it again changes nothing.
    const second = await restore.executeRestore({ backupData: backup, selectedTables: ["rx_orders"], conflictStrategy: "overwrite" });
    expect(second.find((r) => r.tableName === restore.RX_ITEMS_FROM_JSON)).toBeUndefined();
  });

  test("restore keeps a visit whose call isn't here (link cleared), and notes and observations pointing at missing visits", async () => {
    const p = await newPatient("Made-up Restore2");
    const visitId = randomUUID();
    const missingVisit = randomUUID();
    const noteId = randomUUID();
    const obsId = randomUUID();
    const strayObs = randomUUID();
    const now = new Date().toISOString();
    const backup = {
      version: 1,
      tables: {
        patient_encounters: {
          columns: [],
          records: [
            {
              id: visitId,
              patient_id: p,
              class: "VR",
              status: "finished",
              start_at: now,
              video_call_session_id: randomUUID(),
              source: "video_call",
              recorded_by_id: randomUUID(),
              recorded_by_name: "Made-up Clinician",
              created_at: now,
              updated_at: now,
            },
          ],
        },
        patient_observations: {
          columns: [],
          records: [
            {
              id: obsId,
              patient_id: p,
              encounter_id: visitId,
              category: "vital_signs",
              text: "Pulse",
              value_num: "72",
              unit: "/min",
              components: null,
              effective_at: now,
              status: "final",
              source: "clinician",
              created_at: now,
              updated_at: now,
            },
            {
              id: strayObs,
              patient_id: p,
              encounter_id: missingVisit,
              category: "vital_signs",
              text: "Blood pressure",
              components: '[{"code":"8480-6","value":118,"unit":"mm[Hg]"},{"code":"8462-4","value":76,"unit":"mm[Hg]"}]',
              effective_at: now,
              status: "final",
              source: "clinician",
              created_at: now,
              updated_at: now,
            },
          ],
        },
        notes: {
          columns: [],
          records: [{ id: noteId, patient_id: p, email: "made-up@example.invalid", note_type: "blank", date: now, encounter_id: missingVisit }],
        },
      },
    };
    const results = await restore.executeRestore({
      backupData: backup,
      selectedTables: ["patient_encounters", "patient_observations", "notes"],
      conflictStrategy: "skip",
    });
    expect(results.reduce((n, r) => n + r.failed, 0)).toBe(0);
    const [visit] = await svc.listEncounters(db, p);
    expect(visit).toMatchObject({ id: visitId, videoCallSessionId: null, recordedById: null, recordedByName: "Made-up Clinician" });
    const obs = await svc.listObservations(db, p);
    expect(obs.find((o) => o.id === obsId)).toMatchObject({ encounterId: visitId, valueNum: 72 });
    expect(obs.find((o) => o.id === strayObs)?.encounterId).toBeNull();
    expect(obs.find((o) => o.id === strayObs)?.components?.[0]).toEqual({ code: "8480-6", value: 118, unit: "mm[Hg]" });
    const [note] = await db.select().from(schema.notes).where(eq(schema.notes.id, noteId));
    expect(note.encounterId).toBeNull();
  });
});

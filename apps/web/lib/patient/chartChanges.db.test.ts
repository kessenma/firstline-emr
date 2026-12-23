// lib/patient/chartChanges.db.test.ts
// The chart change record against a real Postgres: every write helper (createListItems,
// updateListItem, removeListItem, applyLegacyText, applyPatientDetails) leaves one row per real
// change, holding only the fields that changed, and none for a request that changes nothing; a
// failed write leaves none; the History read and the append-only trigger.
//
// Runs only when CHART_CHANGES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds one made-up
// patient and deletes it at the end (its change rows go with it).
//
//   CHART_CHANGES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5525/<scratch> \
//     bun test lib/patient/chartChanges.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import { CLINICIAN } from "@firstline/shared/user";
import type { ChartActor } from "./chartChanges";

const url = process.env.CHART_CHANGES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("the chart change record", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let listItems: typeof import("@/lib/clinical/listItems");
  let details: typeof import("./patientDetails");
  let changes: typeof import("./chartChanges");
  let patientId: string;
  let doctor: { id: string; name: string };
  let web: ChartActor;
  let phone: ChartActor;

  /** Change rows of the test patient, oldest first. */
  async function rows() {
    return db
      .select()
      .from(schema.chartChanges)
      .where(eq(schema.chartChanges.patientId, patientId))
      .orderBy(schema.chartChanges.occurredAt);
  }

  /** Runs `act` and returns the change rows it added. */
  async function added(act: () => Promise<unknown>) {
    const before = (await rows()).length;
    await act();
    return (await rows()).slice(before);
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema });
    listItems = await import("@/lib/clinical/listItems");
    details = await import("./patientDetails");
    changes = await import("./chartChanges");
    const [u] = await db
      .select({ id: schema.users.id, first: schema.users.firstName, last: schema.users.lastName })
      .from(schema.users)
      .where(eq(schema.users.email, "james@demo.firstline.local"))
      .limit(1);
    doctor = { id: u.id, name: `${u.first} ${u.last}` };
    // No name: the write looks it up from users.
    web = { actor: "staff", via: "web", userId: doctor.id };
    phone = { actor: "staff", via: "phone", userId: doctor.id, name: "Name From Token" };
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Zzchart", lastName: "Made-up", city: "Amman", phone: { countryCode: "+962", phoneNumber: "1" } })
      .returning({ id: schema.patients.id });
    patientId = p.id;
  });

  afterAll(async () => {
    if (patientId) await db.delete(schema.patients).where(eq(schema.patients.id, patientId));
    await pool.end();
  });

  test("createListItems: one create row per new item with its set fields; a retry adds none", async () => {
    const items = [
      { id: crypto.randomUUID(), kind: "allergy" as const, text: "Made-up latex", reaction: "Rash" },
      { id: crypto.randomUUID(), kind: "medication" as const, text: "Made-up ibuprofen", doseText: "200 mg" },
    ];
    const made = await added(() =>
      listItems.createListItems(db, patientId, items, { source: "clinician", user: { id: doctor.id }, actor: web }),
    );
    expect(made.map((r) => [r.action, r.targetId, r.itemKind, r.via, r.actor])).toEqual([
      ["create", items[0].id, "allergy", "web", "staff"],
      ["create", items[1].id, "medication", "web", "staff"],
    ]);
    expect(made[0].actorUserId).toBe(doctor.id);
    expect(made[0].actorName).toBe(doctor.name);
    expect(made[0].changes).toEqual([
      { field: "text", before: null, after: "Made-up latex" },
      { field: "status", before: null, after: "active" },
      { field: "reaction", before: null, after: "Rash" },
    ]);
    const retry = await added(() =>
      listItems.createListItems(db, patientId, items, { source: "clinician", user: { id: doctor.id }, actor: web }),
    );
    expect(retry).toEqual([]);
  });

  test("a real allergy retires \"no known allergies\": that change is recorded too", async () => {
    // The helper doesn't refuse NKA beside an allergy (the route's validation does), so this
    // sets up an active NKA row directly.
    const [nka] = await listItems.createListItems(
      db,
      patientId,
      [{ kind: "allergy", text: NO_KNOWN_ALLERGIES.text, code: NO_KNOWN_ALLERGIES.code, codeSystem: NO_KNOWN_ALLERGIES.codeSystem }],
      { source: "clinician", user: null, actor: web },
    );
    expect(nka.status).toBe("active");
    const fresh = await added(() =>
      listItems.createListItems(db, patientId, [{ kind: "allergy", text: "Made-up pollen" }], {
        source: "clinician",
        user: null,
        actor: phone,
      }),
    );
    expect(fresh.map((r) => [r.action, r.itemKind, r.targetId === nka.id])).toEqual([
      ["create", "allergy", false],
      ["update", "allergy", true],
    ]);
    expect(fresh[1].changes).toEqual([{ field: "status", before: "active", after: "inactive" }]);
    expect(fresh[1].via).toBe("phone");
    expect(fresh[1].actorName).toBe("Name From Token");
  });

  test("updateListItem: only the changed fields; the same values again add nothing", async () => {
    const [item] = await listItems.createListItems(
      db,
      patientId,
      [{ kind: "problem", text: "Made-up knee pain" }],
      { source: "clinician", user: null, actor: web },
    );
    const edit = await added(() =>
      listItems.updateListItem(db, patientId, item.id, { note: "worse on stairs", text: "Made-up knee pain" }, phone),
    );
    expect(edit).toHaveLength(1);
    expect(edit[0].action).toBe("update");
    expect(edit[0].changes).toEqual([{ field: "note", before: null, after: "worse on stairs" }]);
    const again = await added(() =>
      listItems.updateListItem(db, patientId, item.id, { note: "worse on stairs" }, phone),
    );
    expect(again).toEqual([]);
    // Another patient's item: null, nothing recorded.
    const other = await added(() =>
      listItems.updateListItem(db, patientId, crypto.randomUUID(), { note: "x" }, phone),
    );
    expect(other).toEqual([]);
  });

  test("removeListItem: action remove with the status change; removing twice adds nothing", async () => {
    const [item] = await listItems.createListItems(
      db,
      patientId,
      [{ kind: "surgery", text: "Made-up arthroscopy" }],
      { source: "clinician", user: null, actor: web },
    );
    const first = await added(() => listItems.removeListItem(db, patientId, item.id, web));
    expect(first.map((r) => [r.action, r.changes])).toEqual([
      ["remove", [{ field: "status", before: "active", after: "entered_in_error" }]],
    ]);
    const second = await added(() => listItems.removeListItem(db, patientId, item.id, web));
    expect(second).toEqual([]);
  });

  test("applyLegacyText: a create row per new line; the same text again adds nothing", async () => {
    const fields = { pmhx: "Made-up asthma\nMade-up gout" };
    const first = await added(() =>
      listItems.applyLegacyText(db, patientId, fields, { source: "legacy_app", user: null, actor: phone }),
    );
    expect(first.map((r) => [r.action, r.itemKind, (r.changes[0] as { after: unknown }).after])).toEqual([
      ["create", "problem", "Made-up asthma"],
      ["create", "problem", "Made-up gout"],
    ]);
    const again = await added(() =>
      listItems.applyLegacyText(db, patientId, fields, { source: "legacy_app", user: null, actor: phone }),
    );
    expect(again).toEqual([]);
  });

  test("applyPatientDetails: one row with the changed details only; none for no change or other columns", async () => {
    const one = await added(() =>
      db.transaction((tx) =>
        details.applyPatientDetails(
          tx,
          patientId,
          {
            city: "Zarqa",
            phone: { countryCode: "+962", phoneNumber: "2" },
            firstName: "Zzchart",
            priority: "Urgent",
            dob: new Date("1990-04-02T00:00:00Z"),
            updatedAt: new Date(),
          },
          web,
        ),
      ),
    );
    expect(one).toHaveLength(1);
    expect(one[0].target).toBe("patient");
    expect(one[0].targetId).toBeNull();
    expect(one[0].changes).toEqual([
      { field: "dob", before: null, after: "1990-04-02" },
      {
        field: "phone",
        before: { countryCode: "+962", phoneNumber: "1" },
        after: { countryCode: "+962", phoneNumber: "2" },
      },
      { field: "city", before: "Amman", after: "Zarqa" },
    ]);
    const same = await added(() =>
      db.transaction((tx) =>
        details.applyPatientDetails(tx, patientId, { city: "Zarqa", updatedAt: new Date() }, web),
      ),
    );
    expect(same).toEqual([]);
    const dashboardOnly = await added(() =>
      db.transaction((tx) =>
        details.applyPatientDetails(tx, patientId, { priority: "Routine", dashboardNotes: "Made-up", updatedAt: new Date() }, web),
      ),
    );
    expect(dashboardOnly).toEqual([]);
    // The helper hands back what the UPDATE wrote, as the route did before.
    const written = await db.transaction((tx) =>
      details.applyPatientDetails(tx, patientId, { occupation: "Teacher" }, web),
    );
    expect(written).toHaveLength(1);
    expect(written[0].occupation).toBe("Teacher");
    expect(written[0].priority).toBe("Routine");
    // A patient that doesn't exist: no rows written, nothing recorded.
    const none = await db.transaction((tx) =>
      details.applyPatientDetails(tx, crypto.randomUUID(), { city: "x" }, web),
    );
    expect(none).toEqual([]);
  });

  test("a write that fails leaves no change row (same transaction)", async () => {
    const before = (await rows()).length;
    await expect(
      db.transaction((tx) =>
        details.applyPatientDetails(tx, patientId, { city: "Irbid", priority: "High" as never }, web),
      ),
    ).rejects.toThrow();
    expect((await rows()).length).toBe(before);
    const [p] = await db.select({ city: schema.patients.city }).from(schema.patients).where(eq(schema.patients.id, patientId));
    expect(p.city).toBe("Zarqa");
  });

  test("recordPatientDetailsChange: an upsert over an existing row records its detail changes", async () => {
    const [before] = await db.select().from(schema.patients).where(eq(schema.patients.id, patientId));
    const after = { ...before, email: "zz.made-up@example.test", status: before.status };
    const made = await added(() =>
      db.transaction((tx) => details.recordPatientDetailsChange(tx, patientId, before, after, phone)),
    );
    expect(made.map((r) => r.changes)).toEqual([[{ field: "email", before: null, after: "zz.made-up@example.test" }]]);
    const noBefore = await added(() =>
      db.transaction((tx) => details.recordPatientDetailsChange(tx, patientId, undefined, after, phone)),
    );
    expect(noBefore).toEqual([]);
  });

  test("listChartChanges: newest first, with the account type; filters by item and by details", async () => {
    const all = await changes.listChartChanges(db, patientId);
    expect(all.length).toBe((await rows()).length);
    for (let i = 1; i < all.length; i++) {
      expect(all[i - 1].occurredAt >= all[i].occurredAt).toBe(true);
    }
    const staffRow = all.find((r) => r.actorName === doctor.name)!;
    expect(staffRow.actorRole).toBe(CLINICIAN);
    const detailsOnly = await changes.listChartChanges(db, patientId, { target: "patient" });
    expect(detailsOnly.length).toBeGreaterThan(0);
    expect(detailsOnly.every((r) => r.target === "patient")).toBe(true);
    const item = all.find((r) => r.target === "list_item")!;
    const forItem = await changes.listChartChanges(db, patientId, { target: item.targetId! });
    expect(forItem.every((r) => r.targetId === item.targetId)).toBe(true);
    expect(typeof forItem[0].occurredAt).toBe("string");
  });

  test("the trigger refuses an UPDATE of a written row", async () => {
    const [row] = await rows();
    let refused: unknown = null;
    try {
      await db.update(schema.chartChanges).set({ actorName: "Someone else" }).where(eq(schema.chartChanges.id, row.id));
    } catch (error) {
      refused = error;
    }
    expect(String((refused as { cause?: unknown })?.cause ?? refused)).toContain("chart_changes is append-only");
    const [again] = await db.select().from(schema.chartChanges).where(eq(schema.chartChanges.id, row.id));
    expect(again.actorName).toBe(row.actorName);
  });
});

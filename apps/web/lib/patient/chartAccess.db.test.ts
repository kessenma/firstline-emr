// The chart access record against a real Postgres: writes, repeats, the append-only table,
// retention, and the admin view's filters. Runs only when CHART_ACCESS_TEST_DATABASE_URL points
// at a scratch database built with `bun scripts/check-migrations.ts --apply` and
// `bun scripts/seed-demo.ts`. It adds rows for made-up ids and the seeded patients, then
// removes its own rows again (through the retention sweep's purge flag).
//
//   CHART_ACCESS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5531/<scratch> \
//     bun test lib/patient/chartAccess.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";

const url = process.env.CHART_ACCESS_TEST_DATABASE_URL;

describe.skipIf(!url)("chart access record on a scratch database", () => {
  let rec: typeof import("./chartAccessRecord");
  let q: typeof import("./chartAccessQuery");
  let dbm: typeof import("@/db");
  let sql: typeof import("drizzle-orm").sql;
  const viewer = randomUUID();
  let patientId = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    dbm = await import("@/db");
    rec = await import("./chartAccessRecord");
    q = await import("./chartAccessQuery");
    sql = (await import("drizzle-orm")).sql;
    const [p] = await dbm.db
      .select({ id: dbm.patients.id })
      .from(dbm.patients)
      .limit(1);
    patientId = p.id;
  });

  afterAll(async () => {
    await dbm.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('firstline.chart_access_purge', 'on', true)`);
      await tx.delete(dbm.chartAccessLog).where(sql`${dbm.chartAccessLog.userId} = ${viewer}`);
    });
  });

  test("an open is recorded once per person, chart and place within the repeat window", async () => {
    const at = new Date();
    expect(await rec.recordChartAccess({ userId: viewer, patientId, action: "open", source: "web", occurredAt: at })).toBe("recorded");
    expect(await rec.recordChartAccess({ userId: viewer, patientId, action: "open", source: "web" })).toBe("repeat");
    // From the phone it is a separate open.
    expect(await rec.recordChartAccess({ userId: viewer, patientId, action: "open", source: "phone" })).toBe("recorded");
    // Exports are never folded together.
    expect(await rec.recordChartAccess({ userId: viewer, patientId, action: "export", source: "web" })).toBe("recorded");
    expect(await rec.recordChartAccess({ userId: viewer, patientId, action: "export", source: "web" })).toBe("recorded");
  });

  test("a phone's queued open is recorded once however often it is sent", async () => {
    const event = {
      userId: viewer,
      patientId,
      action: "open" as const,
      source: "phone" as const,
      occurredAt: new Date(Date.now() - 3 * 3600_000),
      clientEventId: `evt-${randomUUID()}`,
    };
    expect(await rec.recordChartAccess(event)).toBe("recorded");
    expect(await rec.recordChartAccess(event)).toBe("repeat");
    const rows = await dbm.db
      .select()
      .from(dbm.chartAccessLog)
      .where(sql`${dbm.chartAccessLog.clientEventId} = ${event.clientEventId}`);
    expect(rows).toHaveLength(1);
    expect(rows[0].occurredAt.toISOString()).toBe(event.occurredAt.toISOString());
  });

  test("the table refuses changes and removals", async () => {
    // drizzle's query object is a thenable, not a promise: await it inside a try.
    const failure = async (run: () => PromiseLike<unknown>) => {
      try {
        await run();
        return "no error";
      } catch (error) {
        return String((error as { cause?: Error }).cause?.message ?? (error as Error).message);
      }
    };
    expect(
      await failure(() => dbm.db.execute(sql`update chart_access_log set reason = 'x' where user_id = ${viewer}`)),
    ).toMatch(/append-only/);
    expect(
      await failure(() => dbm.db.execute(sql`delete from chart_access_log where user_id = ${viewer}`)),
    ).toMatch(/append-only/);
    const left = await dbm.db.select().from(dbm.chartAccessLog).where(sql`${dbm.chartAccessLog.userId} = ${viewer}`);
    expect(left.length).toBeGreaterThanOrEqual(5);
  });

  test("retention removes only rows older than the setting", async () => {
    const old = new Date(Date.now() - 7 * 365 * 86_400_000);
    await rec.recordChartAccess({ userId: viewer, patientId, action: "export", source: "web", occurredAt: old });
    const before = await dbm.db.select().from(dbm.chartAccessLog).where(sql`${dbm.chartAccessLog.userId} = ${viewer}`);
    expect(await rec.chartAccessRetentionDays()).toBe(2190);
    const removed = await rec.purgeExpiredChartAccess();
    expect(removed).toBeGreaterThanOrEqual(1);
    const after = await dbm.db.select().from(dbm.chartAccessLog).where(sql`${dbm.chartAccessLog.userId} = ${viewer}`);
    expect(after.length).toBe(before.length - 1);
    expect(after.every((r) => r.occurredAt.getTime() > old.getTime())).toBe(true);
  });

  test("the admin view filters by person, patient name and date", async () => {
    const [p] = await dbm.db
      .select({ lastName: dbm.patients.lastName })
      .from(dbm.patients)
      .where(sql`${dbm.patients.id} = ${patientId}`);
    const mine = q.parseChartAccessFilters(new URLSearchParams({ userId: viewer }));
    const page = await q.readChartAccessPage(mine, 1, 50);
    expect(page.total).toBeGreaterThanOrEqual(5);
    expect(page.rows.every((r) => r.user.id === viewer && r.patient.id === patientId)).toBe(true);
    // A made-up account has no users row: it reads as an unnamed person.
    expect(page.rows[0].user.name).toBeNull();

    const byName = q.parseChartAccessFilters(
      new URLSearchParams({ userId: viewer, patient: String(p.lastName).slice(0, 4) }),
    );
    expect((await q.readChartAccessPage(byName, 1, 50)).total).toBe(page.total);
    const noMatch = q.parseChartAccessFilters(new URLSearchParams({ userId: viewer, patient: "zzqqxx" }));
    expect((await q.readChartAccessPage(noMatch, 1, 50)).total).toBe(0);

    const future = q.parseChartAccessFilters(
      new URLSearchParams({ userId: viewer, from: new Date(Date.now() + 86_400_000).toISOString() }),
    );
    expect((await q.readChartAccessPage(future, 1, 50)).total).toBe(0);

    const csv = q.chartAccessCsv(await q.readChartAccessForExport(mine));
    expect(csv.trimEnd().split("\r\n")).toHaveLength(page.total + 1);
    const people = await q.chartAccessPeople();
    expect(people.map((x) => x.id)).toContain(viewer);
  });
});

// 24-hour looks against a real Postgres: start (with a reason), the chart rule honouring it,
// an admin ending it early, and both written to the record of chart access. Runs only with
// CHART_ACCESS_TEST_DATABASE_URL (see chartAccess.db.test.ts). Uses a doctor made up for the
// test whose specialty matches no patient, and removes what it adds.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { UserSession } from "@/lib/dal";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.CHART_ACCESS_TEST_DATABASE_URL;

/** db.execute answers a pg result: its rows. */
function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
}

describe.skipIf(!url)("24-hour looks on a scratch database", () => {
  let looks: typeof import("./chartLooks");
  let access: typeof import("./chartAccessDb");
  let dbm: typeof import("@/db");
  let sql: typeof import("drizzle-orm").sql;
  const doctorId = randomUUID();
  const adminId = randomUUID();
  let patientId = "";
  let doctor: UserSession;
  let admin: UserSession;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    dbm = await import("@/db");
    looks = await import("./chartLooks");
    access = await import("./chartAccessDb");
    sql = (await import("drizzle-orm")).sql;
    // Admin is a flag on the session; in the table both are plain accounts.
    for (const [id, email, accountType] of [
      [doctorId, `look-doc-${doctorId.slice(0, 8)}@example.test`, CLINICIAN],
      [adminId, `look-admin-${adminId.slice(0, 8)}@example.test`, "Triage"],
    ] as const) {
      await dbm.db.execute(sql`
        insert into users (id, email, first_name, last_name, account_type, doctor_specialty)
        values (${id}, ${email}, 'Test', 'Person', ${accountType}, array['Nothing-Matches']::text[])`);
    }
    const [p] = rowsOf<{ id: string }>(await dbm.db.execute(sql`
      select p.id from patients p
      where not exists (select 1 from patient_care_team t where t.patient_id = p.id and t.user_id = ${doctorId})
      limit 1`));
    patientId = p.id;
    doctor = {
      userId: doctorId,
      email: "doc@example.test",
      accountType: CLINICIAN,
      isAdmin: false,
      doctorSpecialty: ["Nothing-Matches"],
    } as unknown as UserSession;
    admin = { userId: adminId, email: "admin@example.test", accountType: "Triage", isAdmin: true } as unknown as UserSession;
  });

  afterAll(async () => {
    await dbm.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('firstline.chart_access_purge', 'on', true)`);
      await tx.execute(sql`delete from chart_access_log where user_id in (${doctorId}, ${adminId})`);
      await tx.execute(sql`delete from chart_access_grants where user_id = ${doctorId}`);
      await tx.execute(sql`delete from users where id in (${doctorId}, ${adminId})`);
    });
  });

  test("the doctor is refused, starts a look with a reason, and the chart opens", async () => {
    expect((await access.checkChartAccess(doctor, patientId)).status).toBe("denied");

    const noReason = await looks.startChartLook(doctor, patientId, "   ", "web");
    expect(noReason.kind).toBe("bad-reason");

    const started = await looks.startChartLook(doctor, patientId, "Covering the ward tonight", "web");
    expect(started.kind).toBe("started");
    const check = await access.checkChartAccess(doctor, patientId);
    expect(check.status).toBe("allowed");
    if (check.status === "allowed") {
      expect(check.reason).toBe("allowed-chart-look");
      expect(Date.parse(check.lookEndsAt ?? "") - Date.now()).toBeGreaterThan(23.9 * 3600_000);
    }
    // A second start while one runs returns the running one.
    const again = await looks.startChartLook(doctor, patientId, "another reason here", "phone");
    expect(again.kind).toBe("running");
    expect(await looks.myActiveLooks(doctorId)).toHaveLength(1);

    const recorded = rowsOf<{ action: string; reason: string }>(await dbm.db.execute(sql`
      select action, reason from chart_access_log where user_id = ${doctorId} and patient_id = ${patientId}`));
    expect(recorded.map((r) => r.action)).toEqual(["look"]);
    expect(recorded[0].reason).toBe("Covering the ward tonight");
  });

  test("an admin sees the look and ends it; the chart closes again", async () => {
    const running = (await looks.activeLooksForAdmin()).filter((l) => l.user.id === doctorId);
    expect(running).toHaveLength(1);
    expect(running[0].reason).toBe("Covering the ward tonight");

    const ended = await looks.endChartLook(admin, running[0].id, "Not on shift", "web");
    expect(ended.kind).toBe("ended");
    expect((await looks.endChartLook(admin, running[0].id, "", "web")).kind).toBe("already-ended");
    expect((await access.checkChartAccess(doctor, patientId)).status).toBe("denied");
    expect(await looks.myActiveLooks(doctorId)).toHaveLength(0);

    const [row] = rowsOf<{ action: string; reason: string }>(await dbm.db.execute(sql`
      select action, reason from chart_access_log where user_id = ${adminId} and patient_id = ${patientId}`));
    expect(row.action).toBe("look-ended");
    expect(row.reason).toContain("Test Person");
    expect(row.reason).toContain("Not on shift");
  });

  test("an expired look opens nothing", async () => {
    await dbm.db.execute(sql`
      insert into chart_access_grants (user_id, patient_id, reason, granted_at, expires_at)
      values (${doctorId}, ${patientId}, 'old look from yesterday', now() - interval '25 hours', now() - interval '1 hour')`);
    expect((await access.checkChartAccess(doctor, patientId)).status).toBe("denied");
  });

  test("someone who may open the chart anyway needs no look", async () => {
    expect((await looks.startChartLook(admin, patientId, "just checking things", "web")).kind).toBe("not-needed");
  });
});

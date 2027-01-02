// Which charts each phone holds, against a real Postgres (db/migrations/chart_sync_scope.sql):
// sync_scope and patient_access follow the chart rule for every seeded account and patient,
// and follow each change (care team, specialty, approval, admin, a look started, ended early or
// run out, an anesthesia case) without anyone writing them. Runs only with
// CHART_ACCESS_TEST_DATABASE_URL (see chartAccess.db.test.ts). Uses made-up accounts and removes
// what it adds.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { UserSession } from "@/lib/dal";
import { CLINICIAN, isClinician } from "@firstline/shared/user";

const url = process.env.CHART_ACCESS_TEST_DATABASE_URL;

function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
}

describe.skipIf(!url)("chart sync scope on a scratch database", () => {
  let access: typeof import("./chartAccessDb");
  let looks: typeof import("./chartLooks");
  let sweep: typeof import("./chartSyncSweep");
  let dbm: typeof import("@/db");
  let sql: typeof import("drizzle-orm").sql;
  const doctorId = randomUUID();
  const adminId = randomUUID();
  const caseId = randomUUID();
  const staffId = randomUUID();
  let patientId = "";
  let otherPatientId = "";
  let patientSpecialty = "";
  let doctor: UserSession;
  let admin: UserSession;

  const exec = (q: ReturnType<typeof import("drizzle-orm").sql>) => dbm.db.execute(q);
  const scopeOf = async (id: string) =>
    rowsOf<{ scope: string }>(await exec(sql`select scope from sync_scope where user_id = ${id}`))[0]?.scope ??
    null;
  const accessOf = async (id: string, pid: string) =>
    rowsOf<{ reason: string; look_until: string | null }>(
      await exec(sql`select reason, look_until from patient_access where user_id = ${id} and patient_id = ${pid}`),
    )[0] ?? null;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    dbm = await import("@/db");
    access = await import("./chartAccessDb");
    looks = await import("./chartLooks");
    sweep = await import("./chartSyncSweep");
    sql = (await import("drizzle-orm")).sql;
    await exec(sql`
      insert into users (id, email, first_name, last_name, account_type, doctor_specialty, authorized)
      values (${doctorId}, ${`sync-doc-${doctorId.slice(0, 8)}@example.test`}, 'Test', 'Doctor', 'Clinician',
              array['Nothing-Matches']::text[], true),
             (${adminId}, ${`sync-admin-${adminId.slice(0, 8)}@example.test`}, 'Test', 'Admin', 'Triage',
              null, true)`);
    const ps = rowsOf<{ id: string; specialties: string[] | null }>(
      await exec(sql`
        select p.id, p.specialties from patients p
        where p.specialties is not null and cardinality(p.specialties) > 0
        order by p.created_at limit 2`),
    );
    patientId = ps[0].id;
    otherPatientId = ps[1].id;
    patientSpecialty = ps[0].specialties![0];
    doctor = {
      userId: doctorId,
      email: `sync-doc-${doctorId.slice(0, 8)}@example.test`,
      accountType: CLINICIAN,
      isAdmin: false,
      doctorSpecialty: ["Nothing-Matches"],
    } as unknown as UserSession;
    admin = { userId: adminId, email: "a@example.test", accountType: "Triage", isAdmin: true } as unknown as UserSession;
  });

  afterAll(async () => {
    await dbm.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('firstline.chart_access_purge', 'on', true)`);
      await tx.execute(sql`delete from case_staff where id = ${staffId}`);
      await tx.execute(sql`delete from surgical_cases where id = ${caseId}`);
      await tx.execute(sql`delete from chart_access_log where user_id in (${doctorId}, ${adminId})`);
      await tx.execute(sql`delete from chart_access_grants where user_id = ${doctorId}`);
      await tx.execute(sql`delete from patient_care_team where user_id = ${doctorId}`);
      await tx.execute(sql`delete from users where id in (${doctorId}, ${adminId})`);
    });
  });

  test("every seeded account holds exactly the charts the chart rule opens for it", async () => {
    const users = rowsOf<{
      id: string;
      email: string;
      account_type: string;
      doctor_specialty: string[] | null;
      authorized: boolean | null;
      is_admin: boolean;
    }>(
      await exec(sql`
        select u.id, u.email, u.account_type::text as account_type, u.doctor_specialty, u.authorized,
               exists (select 1 from admins a where a.user_id = u.id) as is_admin
        from users u`),
    );
    const patients = rowsOf<{ id: string }>(await exec(sql`select id from patients`));
    const held = new Set(
      rowsOf<{ k: string }>(await exec(sql`select user_id || ':' || patient_id as k from patient_access`)).map(
        (r) => r.k,
      ),
    );
    let compared = 0;
    const wrong: string[] = [];
    for (const u of users) {
      const expectScope = u.authorized !== true ? null : u.is_admin || !isClinician(u.account_type) ? "all" : "chart";
      if ((await scopeOf(u.id)) !== expectScope) wrong.push(`${u.email}: scope`);
      const session = {
        userId: u.id,
        email: u.email,
        accountType: u.account_type,
        isAdmin: u.is_admin,
        doctorSpecialty: u.doctor_specialty ?? [],
      } as unknown as UserSession;
      for (const p of patients) {
        const allowed = (await access.checkChartAccess(session, p.id)).status === "allowed";
        const shouldHold = expectScope === "chart" && allowed;
        if (held.has(`${u.id}:${p.id}`) !== shouldHold) wrong.push(`${u.email} / ${p.id}: ${shouldHold}`);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(20);
    expect(wrong).toEqual([]);
  });

  test("a new approved doctor gets the chart scope and no charts", async () => {
    expect(await scopeOf(doctorId)).toBe("chart");
    expect(await accessOf(doctorId, patientId)).toBeNull();
    expect(await scopeOf(adminId)).toBe("all");
  });

  test("a running look adds the chart; an admin's early end removes it", async () => {
    const started = await looks.startChartLook(doctor, patientId, "Covering the ward tonight", "web");
    expect(started.kind).toBe("started");
    const row = await accessOf(doctorId, patientId);
    expect(row?.reason).toBe("look");
    expect(row?.look_until).not.toBeNull();
    if (started.kind !== "started") return;
    const ended = await looks.endChartLook(admin, started.look.id, "Test over", "web");
    expect(ended.kind).toBe("ended");
    expect(await accessOf(doctorId, patientId)).toBeNull();
  });

  test("a look whose time is up leaves with the sweep", async () => {
    await exec(sql`
      insert into chart_access_grants (user_id, patient_id, reason, granted_at, expires_at)
      values (${doctorId}, ${otherPatientId}, 'Short test look', now(), now() + interval '1 second')`);
    expect((await accessOf(doctorId, otherPatientId))?.reason).toBe("look");
    await Bun.sleep(1500);
    // Nothing was written, so the row is still there until the sweep runs.
    expect(await accessOf(doctorId, otherPatientId)).not.toBeNull();
    expect(await sweep.sweepEndedLooks()).toBeGreaterThanOrEqual(1);
    expect(await accessOf(doctorId, otherPatientId)).toBeNull();
  });

  test("care team: joining adds the chart, leaving removes it", async () => {
    await exec(sql`
      insert into patient_care_team (patient_id, user_id, role, is_lead)
      values (${patientId}, ${doctorId}, 'consulting', false)`);
    expect((await accessOf(doctorId, patientId))?.reason).toBe("care_team");
    await exec(sql`update patient_care_team set removed_at = now() where user_id = ${doctorId}`);
    // The care_team copy on the patient row may still name the doctor until it is rewritten.
    const named = rowsOf<{ n: number }>(
      await exec(sql`
        select count(*)::int as n from patients p, json_array_elements(p.care_team) m
        where p.id = ${patientId} and m->>'userId' = ${doctorId}`),
    )[0].n;
    expect(await accessOf(doctorId, patientId)).toEqual(named > 0 ? expect.anything() : null);
  });

  test("specialty: a matching specialty adds the chart, a change removes it", async () => {
    await exec(sql`delete from patient_care_team where user_id = ${doctorId}`);
    await exec(sql`update users set doctor_specialty = array[${` ${patientSpecialty.toUpperCase()} `}]::text[] where id = ${doctorId}`);
    expect((await accessOf(doctorId, patientId))?.reason).toBe("specialty");
    await exec(sql`update users set doctor_specialty = array['Nothing-Matches']::text[] where id = ${doctorId}`);
    expect(await accessOf(doctorId, patientId)).toBeNull();
  });

  test("approval and admin: a denied account holds nothing; an admin holds everything (shared buckets)", async () => {
    await exec(sql`update users set doctor_specialty = array[${patientSpecialty}]::text[] where id = ${doctorId}`);
    expect(await accessOf(doctorId, patientId)).not.toBeNull();
    await exec(sql`update users set authorized = false where id = ${doctorId}`);
    expect(await scopeOf(doctorId)).toBeNull();
    expect(await accessOf(doctorId, patientId)).toBeNull();
    await exec(sql`update users set authorized = true where id = ${doctorId}`);
    expect(await scopeOf(doctorId)).toBe("chart");
    expect(await accessOf(doctorId, patientId)).not.toBeNull();
    await exec(sql`
      insert into admins (user_id, first_name, last_name, email)
      values (${doctorId}, 'Test', 'Doctor', 'x@example.test')`);
    expect(await scopeOf(doctorId)).toBe("all");
    expect(await accessOf(doctorId, patientId)).toBeNull();
    await exec(sql`delete from admins where user_id = ${doctorId}`);
    expect(await scopeOf(doctorId)).toBe("chart");
    await exec(sql`update users set doctor_specialty = array['Nothing-Matches']::text[] where id = ${doctorId}`);
  });

  test("named on an anesthesia case: the chart comes with it", async () => {
    await exec(sql`
      insert into surgical_cases (id, patient_id, operation, staffing_mode, monitors, created_at,
                                  created_by_name, device_id)
      values (${caseId}, ${otherPatientId}, 'Made-up operation', 'provider', '[]'::jsonb, now(),
              'Someone', 'test-device')`);
    expect(await accessOf(doctorId, otherPatientId)).toBeNull();
    await exec(sql`
      insert into case_staff (id, case_id, patient_id, user_id, name, role, from_at, created_at,
                              author_name, device_id)
      values (${staffId}, ${caseId}, ${otherPatientId}, ${doctorId}, 'Test Doctor', 'anesthesia_provider',
              now(), now(), 'Someone', 'test-device')`);
    expect((await accessOf(doctorId, otherPatientId))?.reason).toBe("case");
    await exec(sql`update case_staff set status = 'entered_in_error' where id = ${staffId}`);
    expect(await accessOf(doctorId, otherPatientId)).toBeNull();
  });

  test("note edits carry their note's patient", async () => {
    const [n] = rowsOf<{ total: number; filled: number; right: number }>(
      await exec(sql`
        select count(*)::int as total, count(e.patient_id)::int as filled,
               count(*) filter (where e.patient_id = n.patient_id)::int as right
        from note_edits e join notes n on n.id = e.note_id`),
    );
    expect(n.filled).toBe(n.total);
    expect(n.right).toBe(n.total);
  });
});

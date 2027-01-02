// A demo account of one's own, against a real Postgres (docs/features/demo-per-visitor.md):
// entering makes a visitor's copy of the role's seeded account and finds it again by the
// visitor's id; the limits; no address stored; the reset keeps copies in use and links them
// again; unused or left copies go; lists leave other visitors out.
//
// Runs only when DEMO_VISITORS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker):
//
//   DEMO_VISITORS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/demo/visitors.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { DEMO_VISITOR_EMAIL_DOMAIN } from "@firstline/shared/demo";
import { DEMO_DOMAIN, seedId } from "./seed";
import { DEMO_SAMPLE_SOURCE } from "./sampleNotices";
import { hashAddress, hashVisitorKey, VISITOR_LIMITS } from "./visitorRules";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.DEMO_VISITORS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("demo visitors' own accounts, on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let visitors: typeof import("./visitors");
  let lists: typeof import("./visitorLists");
  let activity: typeof import("./activity");
  const demoModeBefore = process.env.DEMO_MODE;

  const amira = seedId("users", "amira");
  const sara = seedId("users", "sara");
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
  /** Enter and insist it worked. */
  const enter = async (role: "admin" | "doctor", ip: string, key: string | null, now = new Date()) => {
    const entry = await session.enterDemo(role, ip, key, now);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema });
    session = await import("./session");
    reset = await import("./reset");
    visitors = await import("./visitors");
    lists = await import("./visitorLists");
    activity = await import("./activity");
    expect((await q("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    // Start from the seed with no visitors at all.
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    const first = await reset.resetDemo();
    expect(first.outcome).toBe("reset");
    expect((await q("select count(*)::int as n from demo_visitors"))[0].n).toBe(0);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  let adminKey = "";
  let adminCopy = "";
  let doctorCopy = "";

  test("entering as the admin makes a copy of amira: own id and e-mail, the same rights", async () => {
    const entry = await enter("admin", "198.51.100.1", null);
    adminKey = entry.visitor;
    adminCopy = entry.user.id;
    expect(adminCopy).not.toBe(amira);
    expect(entry.user.email.endsWith(`@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBe(true);
    expect(entry.user.firstName).toBe("Amira");
    expect(entry.user.accountType).toBe("Triage");
    expect(entry.user.admin).toBeTruthy();
    expect(entry.user.settings).toBeTruthy();
    expect(entry.user.demoVisitorId).toBeTruthy();
    // The template's notifications are the copy's too (the accounts visitors copy hold none
    // now), and the copy has its own sample notices (./sampleNotices.ts).
    const count = async (userId: string, samples: boolean) =>
      (
        await q<{ n: number }>(
          `select count(*)::int as n from user_notifications l join notifications n on n.id = l.notification_id
            where l.user_id = $1 and (n.source_id is not distinct from $2::uuid) = $3`,
          [userId, DEMO_SAMPLE_SOURCE, samples],
        )
      )[0].n;
    expect(await count(adminCopy, false)).toBe(await count(amira, false));
    expect(await count(amira, true)).toBe(0);
    expect(await count(adminCopy, true)).toBeGreaterThan(0);
  });

  test("the same id finds the same copy; the doctor role gets its own copy of sara", async () => {
    const again = await enter("admin", "198.51.100.99", adminKey);
    expect(again.user.id).toBe(adminCopy);
    expect(again.visitor).toBe(adminKey);

    const doctor = await enter("doctor", "198.51.100.1", adminKey);
    doctorCopy = doctor.user.id;
    expect(doctorCopy).not.toBe(adminCopy);
    expect(doctorCopy).not.toBe(sara);
    expect(doctor.user.admin).toBeFalsy();
    expect(doctor.user.accountType).toBe(CLINICIAN);

    // sara's places on her patients' care teams, in the copy of those patients the visitor's
    // space holds (lib/demo/spaces.ts); the patient row's copy of its care team names the copy.
    const [{ demo_space: space }] = await q<{ demo_space: string }>(
      "select demo_space from users where id = $1",
      [doctorCopy],
    );
    const [{ demo_space: adminSpace }] = await q<{ demo_space: string }>(
      "select demo_space from users where id = $1",
      [adminCopy],
    );
    expect(space).toBeTruthy();
    expect(space).toBe(adminSpace); // one visitor, one space for both roles
    const tmplPlaces = await q<{ patient_id: string; is_lead: boolean }>(
      `select demo_copy_id($2::uuid, patient_id) as patient_id, is_lead from patient_care_team
        where user_id = $1 and removed_at is null order by 1`,
      [sara, space],
    );
    const copyPlaces = await q<{ patient_id: string; is_lead: boolean }>(
      "select patient_id, is_lead from patient_care_team where user_id = $1 order by 1",
      [doctorCopy],
    );
    expect(copyPlaces).toEqual(tmplPlaces);
    expect(copyPlaces.length).toBeGreaterThan(0);
    // The seeded patients' own care teams don't change.
    const [{ n: onTemplates }] = await q<{ n: number }>(
      `select count(*)::int as n from patient_care_team ct join patients p on p.id = ct.patient_id
        where ct.user_id = $1 and p.demo_space is null`,
      [doctorCopy],
    );
    expect(onTemplates).toBe(0);
    for (const { patient_id } of copyPlaces) {
      const [row] = await q<{ care_team: Array<{ userId: string }> }>(
        "select care_team from patients where id = $1",
        [patient_id],
      );
      expect(row.care_team.map((m) => m.userId)).toContain(doctorCopy);
    }

    // An unknown id (another browser) gets a new copy and keeps its own id.
    const other = await enter("admin", "198.51.100.2", "x".repeat(22));
    expect(other.user.id).not.toBe(adminCopy);
    expect(other.visitor).toBe("x".repeat(22));
  });

  test("no address is stored anywhere; the hash changes with the day's key", async () => {
    const columns = await q<{ table_name: string; column_name: string }>(`
      select table_name, column_name from information_schema.columns
       where table_schema = current_schema()
         and data_type in ('text', 'character varying', 'json', 'jsonb', 'ARRAY')
         and table_name not in ('icd10_codes', 'cpt_codes', 'code_concepts')`);
    const hits: string[] = [];
    for (const { table_name, column_name } of columns) {
      const [{ n }] = await q<{ n: number }>(
        `select count(*)::int as n from "${table_name}" where "${column_name}"::text like '%198.51.100.%'`,
      );
      if (n > 0) hits.push(`${table_name}.${column_name}`);
    }
    expect(hits).toEqual([]);

    const today = new Date();
    const key1 = await visitors.addressKey(db as never, today);
    const key1Again = await visitors.addressKey(db as never, today);
    expect(key1Again).toBe(key1);
    const tomorrow = new Date(today.getTime() + 24 * 3_600_000);
    const key2 = await visitors.addressKey(db as never, tomorrow);
    expect(key2).not.toBe(key1);
    expect(hashAddress(key1, "198.51.100.1")).not.toBe(hashAddress(key2, "198.51.100.1"));
    // Back to a key for today, so the limits below count with one key.
    await pool.query("update demo_state set ip_key_day = null where id = 1");
  });

  test(`the ${VISITOR_LIMITS.newPerAddressPerHour + 1}th new copy from one address in an hour is refused`, async () => {
    const ip = "192.0.2.10";
    for (let i = 0; i < VISITOR_LIMITS.newPerAddressPerHour; i++) {
      await enter("admin", ip, null);
    }
    const refused = await session.enterDemo("admin", ip, null);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.status).toBe(429);
      expect(refused.error).toMatch(/network/);
    }
    // Coming back with an id that already has a copy still works.
    expect((await enter("admin", ip, adminKey)).user.id).toBe(adminCopy);
  });

  test("past the total, the demo is busy", async () => {
    const [{ n: live }] = await q<{ n: number }>(
      "select count(*)::int as n from demo_visitors where left_at is null",
    );
    const filler = VISITOR_LIMITS.liveTotal - live;
    await pool.query(
      `insert into demo_visitors (role, key_hash, ip_hash)
       select 'admin', null, 'filler' from generate_series(1, $1)`,
      [filler],
    );
    const busy = await session.enterDemo("admin", "192.0.2.77", null);
    expect(busy.ok).toBe(false);
    if (!busy.ok) {
      expect(busy.status).toBe(503);
      expect(busy.error).toMatch(/busy/);
    }
    await pool.query("delete from demo_visitors where ip_hash = 'filler'");
  });

  test("a reset keeps the copies in use, with their changes, and links them again", async () => {
    await pool.query("update users set first_name = 'Changed' where id = $1", [adminCopy]);
    // A staff session of the copy in use and one of a seeded account (lib/sessions/).
    const sessionOf = async (userId: string) =>
      (
        await q<{ id: string }>(
          "insert into staff_sessions (user_id, kind, expires_at) values ($1, 'phone', now() + interval '1 day') returning id",
          [userId],
        )
      )[0].id;
    const keptSession = await sessionOf(adminCopy);
    const seededSession = await sessionOf(amira);
    await markWritten();
    const result = await reset.resetDemo();
    const sessionsLeft = await q<{ id: string }>("select id from staff_sessions where id = any($1)", [
      [keptSession, seededSession],
    ]);
    expect(sessionsLeft.map((r) => r.id)).toEqual([keptSession]);
    expect(result.outcome).toBe("reset");
    if (result.outcome === "reset") expect(result.visitorsKept).toBeGreaterThanOrEqual(2);

    const [copy] = await q<{ first_name: string }>("select first_name from users where id = $1", [adminCopy]);
    expect(copy.first_name).toBe("Changed");
    const [{ n: admins }] = await q<{ n: number }>(
      "select count(*)::int as n from admins where user_id = $1",
      [adminCopy],
    );
    expect(admins).toBe(1);
    const [{ n: places }] = await q<{ n: number }>(
      "select count(*)::int as n from patient_care_team where user_id = $1",
      [doctorCopy],
    );
    expect(places).toBeGreaterThan(0);
    const [{ n: notes }] = await q<{ n: number }>(
      "select count(*)::int as n from user_notifications where user_id = $1",
      [adminCopy],
    );
    expect(notes).toBeGreaterThan(0);
    // The seeded accounts are back as they were.
    const [tmpl] = await q<{ first_name: string }>("select first_name from users where id = $1", [amira]);
    expect(tmpl.first_name).toBe("Amira");
  });

  test("lists leave other visitors out; the viewer's own copies stay", async () => {
    const seen = async (viewer: string) =>
      (
        await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(lists.notAnotherVisitor(viewer))
      ).map((r) => r.id);
    const forAdmin = await seen(adminCopy);
    expect(forAdmin).toContain(adminCopy);
    expect(forAdmin).toContain(doctorCopy); // the same visitor's other role
    // The visitor is amira (and sara) here: the seeded originals are left out, so no name shows
    // twice; every other seeded account stays.
    expect(forAdmin).not.toContain(amira);
    expect(forAdmin).not.toContain(sara);
    expect(forAdmin).toContain(seedId("users", "omar"));
    const strangers = await q<{ id: string }>(
      `select u.id from users u join demo_visitors v on v.id = u.demo_visitor_id
        where v.key_hash is distinct from $1`,
      [hashVisitorKey(adminKey)],
    );
    expect(strangers.length).toBeGreaterThan(0);
    for (const { id } of strangers) expect(forAdmin).not.toContain(id);
    // A real account (no visitor) sees every non-visitor account and no copy at all.
    const forSeeded = await seen(seedId("users", "omar"));
    expect(forSeeded).not.toContain(adminCopy);
    expect(forSeeded).toContain(amira);
  });

  test("by id, another visitor's account, request or look answers like a missing one", async () => {
    const targets = await import("./visitorTargets");
    const omar = seedId("users", "omar");
    const [stranger] = await q<{ id: string }>(
      `select u.id from users u join demo_visitors v on v.id = u.demo_visitor_id
        where v.key_hash is distinct from $1 limit 1`,
      [hashVisitorKey(adminKey)],
    );
    expect(stranger).toBeTruthy();

    // Accounts: other visitors' copies are refused, a bulk request with one of them too.
    expect(await targets.isAnotherVisitorsAccount(adminCopy, stranger.id)).toBe(true);
    expect(await targets.namesAnotherVisitor(adminCopy, [omar, stranger.id])).toBe(true);
    // The visitor's own accounts (both roles) and seeded staff, templates included, stay reachable.
    expect(await targets.namesAnotherVisitor(adminCopy, [adminCopy, doctorCopy, omar, amira, sara])).toBe(false);
    // Someone who isn't a visitor (the reviewer, seeded staff) reaches no copy.
    expect(await targets.isAnotherVisitorsAccount(omar, adminCopy)).toBe(true);
    expect(await targets.isAnotherVisitorsAccount(omar, amira)).toBe(false);

    // Rows found through their user: a profile update request.
    const request = async (userId: string) =>
      (
        await q<{ id: string }>(
          `insert into user_profile_update_requests (user_id, field_name, requested_value, user_email, user_name)
           values ($1, 'accountType', '"Clinician"', 'x@demo.firstline.local', 'X') returning id`,
          [userId],
        )
      )[0].id;
    const rowOf = (id: string) =>
      targets.isAnotherVisitorsRow(
        adminCopy,
        schema.userProfileUpdateRequests,
        schema.userProfileUpdateRequests.id,
        schema.userProfileUpdateRequests.userId,
        id,
      );
    expect(await rowOf(await request(stranger.id))).toBe(true);
    expect(await rowOf(await request(doctorCopy))).toBe(false);
    expect(await rowOf(await request(omar))).toBe(false);
  });

  test("the chart access record and the 24-hour looks show seeded staff and the visitor's own", async () => {
    const targets = await import("./visitorTargets");
    const query = await import("@/lib/patient/chartAccessQuery");
    const looks = await import("@/lib/patient/chartLooks");
    const omar = seedId("users", "omar");
    const [stranger] = await q<{ id: string }>(
      `select u.id from users u join demo_visitors v on v.id = u.demo_visitor_id
        where v.key_hash is distinct from $1 limit 1`,
      [hashVisitorKey(adminKey)],
    );
    const [patient] = await q<{ id: string }>("select id from patients order by id limit 1");
    for (const userId of [stranger.id, doctorCopy, omar]) {
      await pool.query(
        `insert into chart_access_log (user_id, patient_id, action, source, occurred_at)
         values ($1, $2, 'open', 'web', now())`,
        [userId, patient.id],
      );
      await pool.query(
        `insert into chart_access_grants (user_id, patient_id, reason, expires_at)
         values ($1, $2, 'test', now() + interval '1 hour')`,
        [userId, patient.id],
      );
    }

    const visible = await targets.demoVisitorRowFilter(schema.chartAccessLog.userId, adminCopy);
    expect(visible).toBeTruthy();
    const all = query.parseChartAccessFilters(new URLSearchParams());
    const page = await query.readChartAccessPage({ ...all, visible }, 1, 200);
    const people = page.rows.map((r) => r.user.id);
    expect(people).toContain(doctorCopy);
    expect(people).toContain(omar);
    expect(people).not.toContain(stranger.id);
    expect(page.total).toBe(page.rows.length);
    const exported = await query.readChartAccessForExport({ ...all, visible });
    expect(exported.map((r) => r.user.id)).not.toContain(stranger.id);
    // Asking for the other visitor by id finds nothing.
    const byId = query.parseChartAccessFilters(new URLSearchParams({ userId: stranger.id }));
    expect((await query.readChartAccessPage({ ...byId, visible }, 1, 50)).total).toBe(0);
    const names = (await query.chartAccessPeople(visible)).map((p) => p.id);
    expect(names).toContain(omar);
    expect(names).not.toContain(stranger.id);
    // Without the filter (any server that isn't a demo) every entry is there.
    expect((await query.readChartAccessPage(all, 1, 200)).rows.map((r) => r.user.id)).toContain(stranger.id);

    const lookFilter = await targets.demoVisitorRowFilter(schema.chartAccessGrants.userId, adminCopy);
    const running = (await looks.activeLooksForAdmin(new Date(), lookFilter)).map((l) => l.user.id);
    expect(running).toContain(doctorCopy);
    expect(running).toContain(omar);
    expect(running).not.toContain(stranger.id);
    // Ending another visitor's look by id is refused like a missing one.
    const [strangersLook] = await q<{ id: string }>(
      "select id from chart_access_grants where user_id = $1",
      [stranger.id],
    );
    const lookOf = (id: string) =>
      targets.isAnotherVisitorsRow(
        adminCopy,
        schema.chartAccessGrants,
        schema.chartAccessGrants.id,
        schema.chartAccessGrants.userId,
        id,
      );
    expect(await lookOf(strangersLook.id)).toBe(true);
    const [omarsLook] = await q<{ id: string }>("select id from chart_access_grants where user_id = $1", [omar]);
    expect(await lookOf(omarsLook.id)).toBe(false);
  });

  test("specialty statistics and the call log count the seeded clinic and the visitor's own", async () => {
    const { readDoctorSpecialtyCounts } = await import("@/lib/admin/doctorSpecialtyCounts");
    const { readCallLog } = await import("@/lib/admin/callLog");
    const { clearDemoCache } = await import("./config");
    const omar = seedId("users", "omar");
    const [stranger] = await q<{ id: string }>(
      `select u.id from users u join demo_visitors v on v.id = u.demo_visitor_id
        where v.key_hash is distinct from $1 limit 1`,
      [hashVisitorKey(adminKey)],
    );
    expect(stranger).toBeTruthy();
    // Another visitor's copy as an approved doctor of a specialty of its own.
    const specialty = "Orthopedic Oncology";
    const [before] = await q<{ account_type: string; authorized: boolean | null; doctor_specialty: string[] | null }>(
      "select account_type, authorized, doctor_specialty from users where id = $1",
      [stranger.id],
    );
    await pool.query(
      "update users set account_type = 'Clinician', authorized = true, doctor_specialty = $2 where id = $1",
      [stranger.id, [specialty]],
    );

    // What a viewer may count, worked out without the helper: approved doctors, minus copies
    // made for another visitor id, minus the seeded accounts the viewer's own (both roles of
    // the same visitor id) were copied from.
    const expected = async (viewer: string) => {
      const rows = await q<{ doctor_specialty: string[] | null }>(
        `select u.doctor_specialty from users u
          where u.account_type = 'Clinician' and u.authorized = true
            and (u.demo_visitor_id is null or exists (
                  select 1 from demo_visitors v
                   where v.id = u.demo_visitor_id
                     and v.key_hash = (select v2.key_hash from users u2
                                         join demo_visitors v2 on v2.id = u2.demo_visitor_id
                                        where u2.id = $1)))
            and u.email not in (
                  select case v.role when 'admin' then 'amira@${DEMO_DOMAIN}' when 'doctor' then 'sara@${DEMO_DOMAIN}' else '' end
                    from demo_visitors v
                   where v.key_hash = (select v3.key_hash from users u3
                                         join demo_visitors v3 on v3.id = u3.demo_visitor_id
                                        where u3.id = $1))`,
        [viewer],
      );
      const counts = new Map<string, number>();
      for (const r of rows) for (const s of r.doctor_specialty ?? []) counts.set(s, (counts.get(s) ?? 0) + 1);
      return [...counts].sort(([a], [b]) => a.localeCompare(b));
    };
    const asMap = (list: { specialty: string; count: number }[]) =>
      list
        .filter((x) => x.count > 0)
        .map((x): [string, number] => [x.specialty, x.count])
        .sort(([a], [b]) => a.localeCompare(b));

    const forAdmin = await readDoctorSpecialtyCounts(adminCopy);
    // The statistics list the names of the fields in use: the seeded anesthesia clinician's
    // Anesthesia (a field not in use on the demo) is not one of them, and is not counted.
    const listed = new Set(forAdmin.map((x) => x.specialty));
    expect(listed.has("Anesthesia")).toBe(false);
    const expectedListed = async (viewer: string) => (await expected(viewer)).filter(([name]) => listed.has(name));
    expect(asMap(forAdmin)).toEqual(await expectedListed(adminCopy));
    expect(forAdmin.find((x) => x.specialty === specialty)?.count).toBe(0);
    // The visitor's own doctor counts once; sara, whom that doctor was copied from, doesn't.
    const [own] = await q<{ doctor_specialty: string[] }>("select doctor_specialty from users where id = $1", [doctorCopy]);
    const [saras] = await q<{ doctor_specialty: string[] }>("select doctor_specialty from users where id = $1", [sara]);
    expect(own.doctor_specialty).toEqual(saras.doctor_specialty);
    const seededOnly = new Map(await expected(omar));
    for (const s of own.doctor_specialty) {
      expect(forAdmin.find((x) => x.specialty === s)?.count).toBe(seededOnly.get(s) ?? 0);
    }
    // Someone who isn't a visitor counts the seeded clinic only.
    const forSeeded = await readDoctorSpecialtyCounts(omar);
    expect(asMap(forSeeded)).toEqual(await expectedListed(omar));
    expect(forSeeded.find((x) => x.specialty === specialty)?.count).toBe(0);
    // Every known specialty is listed, with 0 where nobody has it.
    expect(forAdmin.length).toBe(forSeeded.length);

    // Calls: started by or ringing another visitor's copy stay out of the rows and the total.
    const page = { page: 1, limit: 200 };
    const totalFor = async (viewer: string) => (await readCallLog(viewer, page)).pagination.total;
    const totalsBefore = { admin: await totalFor(adminCopy), seeded: await totalFor(omar) };
    const call = async (caller: string, callee: string) => {
      const [row] = await q<{ id: string }>(
        `insert into calls (room_name, status, initiator_id) values ('staff-' || gen_random_uuid(), 'missed', $1) returning id`,
        [caller],
      );
      await pool.query(
        `insert into call_participants (call_id, user_id, role, status)
         values ($1, $2, 'caller', 'left'), ($1, $3, 'callee', 'missed')`,
        [row.id, caller, callee],
      );
      return row.id;
    };
    const strangerCalls = await call(stranger.id, omar);
    const strangerRung = await call(omar, stranger.id);
    const ownRung = await call(omar, adminCopy);
    const ownCall = await call(adminCopy, doctorCopy);
    const seededCall = await call(omar, amira);

    const adminLog = await readCallLog(adminCopy, page);
    const adminIds = adminLog.calls.map((c) => c.callId);
    expect(adminIds).toEqual(expect.arrayContaining([ownRung, ownCall, seededCall]));
    expect(adminIds).not.toContain(strangerCalls);
    expect(adminIds).not.toContain(strangerRung);
    expect(adminLog.pagination.total).toBe(totalsBefore.admin + 3);
    const people = adminLog.calls.flatMap((c) => [c.caller?.id, ...c.callees.map((x) => x.id)]);
    expect(people).not.toContain(stranger.id);

    const seededLog = await readCallLog(omar, page);
    const seededIds = seededLog.calls.map((c) => c.callId);
    expect(seededIds).toContain(seededCall);
    for (const id of [strangerCalls, strangerRung, ownRung, ownCall]) expect(seededIds).not.toContain(id);
    expect(seededLog.pagination.total).toBe(totalsBefore.seeded + 1);

    // Not a demo (an organization's server): no condition at all, every doctor and every call.
    const demoMode = process.env.DEMO_MODE;
    delete process.env.DEMO_MODE;
    clearDemoCache();
    try {
      const all = await q<{ s: string; n: number }>(
        `select s, count(*)::int as n from users, unnest(doctor_specialty) s
          where account_type = 'Clinician' and authorized = true group by s`,
      );
      const plain = await readDoctorSpecialtyCounts(adminCopy);
      expect(asMap(plain)).toEqual(
        all
          .map((r): [string, number] => [r.s, r.n])
          .filter(([name]) => listed.has(name))
          .sort(([a], [b]) => a.localeCompare(b)),
      );
      expect(plain.find((x) => x.specialty === specialty)?.count).toBe(1);
      const [{ n: callCount }] = await q<{ n: number }>("select count(*)::int as n from calls");
      for (const viewer of [adminCopy, omar]) {
        const log = await readCallLog(viewer, page);
        expect(log.pagination.total).toBe(callCount);
        expect(log.calls.map((c) => c.callId)).toEqual(
          expect.arrayContaining([strangerCalls, strangerRung, ownRung, ownCall, seededCall]),
        );
      }
    } finally {
      process.env.DEMO_MODE = demoMode;
      clearDemoCache();
    }

    await pool.query("delete from calls where id = any($1::uuid[])", [
      [strangerCalls, strangerRung, ownRung, ownCall, seededCall],
    ]);
    await pool.query(
      "update users set account_type = $2, authorized = $3, doctor_specialty = $4 where id = $1",
      [stranger.id, before.account_type, before.authorized, before.doctor_specialty],
    );
  });

  test("a signed-in request moves the copy's last use forward", async () => {
    await pool.query(
      "update demo_visitors set last_seen_at = now() - interval '23 hours' where id = (select demo_visitor_id from users where id = $1)",
      [adminCopy],
    );
    activity.noteDemoActivity(adminCopy, Date.now() + 3_600_000);
    await Bun.sleep(300);
    const [row] = await q<{ age: number }>(
      `select extract(epoch from now() - last_seen_at)::int as age from demo_visitors
        where id = (select demo_visitor_id from users where id = $1)`,
      [adminCopy],
    );
    expect(row.age).toBeLessThan(60);
  });

  test("the nightly call removes copies unused for a day; the rest stay", async () => {
    await pool.query(
      "update demo_visitors set last_seen_at = now() - interval '25 hours' where id = (select demo_visitor_id from users where id = $1)",
      [doctorCopy],
    );
    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");
    expect((await q("select id from users where id = $1", [doctorCopy])).length).toBe(0);
    expect((await q("select id from patient_care_team where user_id = $1", [doctorCopy])).length).toBe(0);
    expect((await q("select id from users where id = $1", [adminCopy])).length).toBe(1);
    // Nothing left that points at the removed copy.
    const [{ n }] = await q<{ n: number }>(
      "select count(*)::int as n from user_settings where user_id = $1",
      [doctorCopy],
    );
    expect(n).toBe(0);
  });

  test("leaving lets the copy go: the id finds nothing, sessions end, the next entry is new", async () => {
    const [before] = await q<{ token_version: number }>(
      "select token_version from users where id = $1",
      [adminCopy],
    );
    expect(await visitors.forgetVisitor(hashVisitorKey(adminKey), new Date())).toBeGreaterThan(0);
    const [after] = await q<{ token_version: number }>(
      "select token_version from users where id = $1",
      [adminCopy],
    );
    expect(after.token_version).toBe(before.token_version + 1);
    expect(await visitors.findVisitorCopy(hashVisitorKey(adminKey), "admin")).toBeNull();

    const fresh = await enter("admin", "203.0.113.50", adminKey);
    expect(fresh.user.id).not.toBe(adminCopy);

    // The left copy goes at the next nightly call.
    await reset.resetDemo();
    expect((await q("select id from users where id = $1", [adminCopy])).length).toBe(0);
    expect((await q("select id from users where id = $1", [fresh.user.id])).length).toBe(1);
  });

  test("the reset never lets a copy keep a row pointing at removed data", async () => {
    // Every foreign key into users is satisfied (the transaction would have failed otherwise),
    // and every remaining copy has its visitor row.
    const orphans = await q(
      `select u.id from users u left join demo_visitors v on v.id = u.demo_visitor_id
        where u.demo_visitor_id is not null and v.id is null`,
    );
    expect(orphans).toEqual([]);
  });
});

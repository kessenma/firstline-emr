// My cases against a real Postgres: the import's surgeon lookup by email (a dry run once
// answered 500, Postgres 22P02) and who a call reaches when nobody is a mission member. Runs
// only when MY_CASES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (with or without
// --my-cases). It plans one case on the seeded Amman mission and removes it again; mission
// membership is put back as it was.
//
//   MY_CASES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/my-cases
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { isClinician } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";

const url = process.env.MY_CASES_TEST_DATABASE_URL;
// The services use the app's `db`, which reads DATABASE_URL on first use.
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("my cases on a scratch database", () => {
  let pool: Pool;
  let calls: typeof import("./calls");
  let imports: typeof import("./importList");
  let missionId: string;
  let patientId: string;
  let patientMrn: string;
  let admin: UserSession;
  let caseId: string | null = null;
  let holders: string[] = [];
  const savedMembers: string[] = [];

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const sessionOf = async (email: string): Promise<UserSession> => {
    const u = await one<{ id: string; email: string; account_type: string; first_name: string; last_name: string; admin: boolean }>(
      `select u.id, u.email, u.account_type, u.first_name, u.last_name,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.email = $1`,
      [email],
    );
    return { isAuth: true, userId: u.id, email: u.email, accountType: u.account_type, isAdmin: u.admin, firstName: u.first_name, lastName: u.last_name, demoSpace: null };
  };
  const day = (n: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    // The services outside a running Next server (lib/my-cases/http.ts imports the DAL).
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    pool = new Pool({ connectionString: url, max: 3 });
    calls = await import("./calls");
    imports = await import("./importList");
    missionId = (await one<{ id: string }>("select id from missions where name = 'Amman Orthopedic Mission'")).id;
    const p = await one<{ id: string; mrn: string }>(
      "select id, mrn::text as mrn from patients where first_name = 'Ahmad' and demo_space is null",
    );
    patientId = p.id;
    patientMrn = p.mrn;
    admin = await sessionOf("amira@demo.firstline.local");
    // Membership is team_members since round 2 (users.missions is the trigger's copy).
    for (const r of await q<{ id: string }>("select id from team_members where demo_space is null and left_at is null")) {
      savedMembers.push(r.id);
    }
  });

  afterAll(async () => {
    if (caseId) {
      await pool.query("delete from case_calls where case_id = $1", [caseId]);
      await pool.query("delete from case_assignments where case_id = $1", [caseId]);
      await pool.query("delete from surgical_cases where id = $1", [caseId]);
    }
    await pool.query("delete from team_members where demo_space is null and not (id = any($1::uuid[]))", [savedMembers]);
    await pool.query("update team_members set left_at = null, left_by_id = null where id = any($1::uuid[])", [savedMembers]);
    await pool.end();
  });

  test("import dry run: a surgeon email (any case) finds the clinician, nothing is written", async () => {
    const james = await sessionOf("james@demo.firstline.local");
    const before = await one<{ n: number }>("select count(*)::int as n from case_list_drafts");
    const out = await imports.importList(
      {
        missionId,
        dryRun: true,
        rows: [
          { mrn: patientMrn, plannedOn: day(3), operation: "Revision", surgeonEmail: "  James@Demo.Firstline.Local " },
          { mrn: patientMrn, plannedOn: day(3), operation: "Biopsy", surgeonEmail: "nobody@demo.firstline.local" },
        ],
      },
      admin,
    );
    expect(out.written).toBe(0);
    expect(out.matched).toHaveLength(2);
    expect(out.matched[0]!.surgeonId).toBe(james.userId);
    expect(out.matched[1]!.surgeonId).toBeNull();
    expect(out.matched[1]!.notes.join(" ")).toContain("nobody@demo.firstline.local");
    expect((await one<{ n: number }>("select count(*)::int as n from case_list_drafts")).n).toBe(before.n);
  });

  test("a call on a mission nobody is a member of reaches every approved clinician holding the specialty", async () => {
    await pool.query("update team_members set left_at = now() where demo_space is null and left_at is null");
    // The trigger keeps the copy: nobody lists a mission any more.
    expect((await one<{ n: number }>("select count(*)::int as n from users where cardinality(missions) > 0 and demo_space is null")).n).toBe(0);
    // Written straight in: planning through the routes depends on the mission's style and planners.
    caseId = (
      await one<{ id: string }>(
        `insert into surgical_cases (id, patient_id, mission_id, operation, status, created_at, created_by_name, device_id, planned_on)
         values (gen_random_uuid(), $1, $2, 'Made-up review', 'planned', now(), 'Made-up test', 'test', $3) returning id`,
        [patientId, missionId, day(4)],
      )
    ).id;
    // Who holds a specialty of the patient (the same names the server reads).
    const rows = await q<{ id: string; account_type: string }>(
      `select distinct u.id, u.account_type from users u
         join user_specialties held on held.user_id = u.id
         join patient_specialties pt on pt.specialty_id = held.specialty_id and pt.patient_id = $1
        where u.authorized and u.demo_space is null and u.doctor_specialty is not null and u.id <> $2`,
      [patientId, admin.userId],
    );
    holders = rows.filter((r) => isClinician(r.account_type)).map((r) => r.id).sort();
    expect(holders.length).toBeGreaterThan(0);
    const sent = await calls.sendCall(caseId, "surgeon", admin);
    expect(sent.recipients).toBe(holders.length);
  });

  test("once the mission has a member, only members are called", async () => {
    const member = holders[0]!;
    await pool.query("insert into team_members (kind, mission_id, user_id, how) values ('mission', $1, $2, 'admin')", [missionId, member]);
    expect((await one<{ missions: string[] }>("select missions from users where id = $1", [member])).missions).toEqual([missionId]);
    // A new gap on the same case: the assistant place.
    const sent = await calls.sendCall(caseId!, "assistant", admin);
    expect(sent.recipients).toBe(1);
    const reached = await q<{ user_id: string }>(
      `select un.user_id from user_notifications un join notifications n on n.id = un.notification_id
        where n.category = 'case_list' and n.message like 'Can you take this? An assistant%' and n.patient_id = $1`,
      [patientId],
    );
    expect(reached.map((r) => r.user_id)).toEqual([member]);
  });
});

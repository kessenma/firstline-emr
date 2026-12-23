// The demo's portal entry and the portal's rows in visitors' spaces, against a real Postgres
// (docs/features/patient-portal/phases/10-demo.md): a visitor opens the portal of their own copy
// of a patient, never another visitor's; a new space gets the template's message routes; a reset
// keeps the portal rows of spaces in use (message routes, portal state, change record), ends every
// portal sign-in and notice, and puts the rest back to the seed.
//
// Runs only when DEMO_PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker):
//
//   DEMO_PORTAL_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5570/<scratch> bun test lib/demo/portalEntry.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at: give it a throwaway copy and nothing else. It
// sets DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import type { UserSession } from "@/lib/dal";
import { seedId } from "./seed";

const url = process.env.DEMO_PORTAL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const PORTAL_TABLES = [
  "portal_settings",
  "portal_mission_settings",
  "portal_notice_texts",
  "portal_patient_state",
  "portal_sessions",
  "portal_signin_links",
  "portal_pairings",
  "portal_code_attempts",
  "portal_notices",
  "portal_message_meta",
  "chart_changes",
] as const;

describe.skipIf(!url)("the demo's portal entry, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let entry: typeof import("./portalEntry");
  let read: typeof import("@/lib/portal/session/read");
  const demoModeBefore = process.env.DEMO_MODE;
  const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
  // The seeded patient the demo shows in the portal (lib/demo/seed.ts).
  const template = seedId("patients", "Daniel Morales");

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await q<T>(text, values))[0];
  const count = async (table: string, where = "true", values: unknown[] = []) =>
    (await one<{ n: number }>(`select count(*)::int as n from "${table}" where ${where}`, values)).n;
  const counts = async () => {
    const out: Record<string, number> = {};
    for (const t of PORTAL_TABLES) out[t] = await count(t);
    return out;
  };
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
  const enter = async (ip: string) => {
    const e = await session.enterDemo("admin", ip, null, new Date());
    if (!e.ok) throw new Error(`${e.status} ${e.error}`);
    return e.user.id as string;
  };
  const sessionOf = async (userId: string): Promise<UserSession> => {
    const u = await one<{ email: string; account_type: string; demo_space: string | null; admin: boolean }>(
      `select u.email, u.account_type, u.demo_space,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.id = $1`,
      [userId],
    );
    return {
      isAuth: true,
      userId,
      email: u.email,
      accountType: u.account_type,
      isAdmin: u.admin,
      doctorSpecialty: [],
      demoSpace: u.demo_space,
    } as UserSession;
  };
  const copyOf = async (userId: string) =>
    (
      await one<{ id: string }>(
        "select demo_copy_id(u.demo_space, $2::uuid)::text as id from users u where u.id = $1",
        [userId, template],
      )
    ).id;
  const open = async (userId: string, patientId: string) =>
    entry.enterPatientPortal(JSON.stringify({ patientId }), { session: async () => sessionOf(userId) });

  let seedCounts: Record<string, number> = {};
  let adminA = "";
  let adminB = "";
  let copyA = "";
  let copyB = "";
  let tokenA = "";

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    process.env.DEMO_REVIEWER_PASSWORD = `portal-entry-test-${Date.now()}`;
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    entry = await import("./portalEntry");
    read = await import("@/lib/portal/session/read");
    expect((await one<{ n: number }>("select count(*)::int as n from demo_state")).n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    // The template patient talks through the portal (the seed's follow-up clinic does this; an
    // older seed gets it here, on this throwaway database only).
    await pool.query(
      `insert into portal_mission_settings (mission_id, mode)
       select mission_id, 'portal' from patients where id = $1
       on conflict (mission_id) do update set mode = 'portal'`,
      [template],
    );
    seedCounts = await counts();
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
    else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("each visitor has their own copy of the portal patient, with the template's message routes", async () => {
    adminA = await enter("198.51.100.31");
    adminB = await enter("198.51.100.32");
    copyA = await copyOf(adminA);
    copyB = await copyOf(adminB);
    expect(copyA).not.toBe(copyB);
    const routes = async (patientId: string) =>
      (
        await q<{ via: string }>(
          `select m.via from portal_message_meta m
             join telegram_messages t on t.id = m.message_id
             join telegram_threads th on th.id = t.thread_id
            where th.patient_id = $1 order by t.created_at, m.via`,
          [patientId],
        )
      ).map((r) => r.via);
    expect(await routes(copyA)).toEqual(await routes(template));
    expect(await routes(copyB)).toEqual(await routes(template));
  });

  test("a visitor opens the portal of their own copy: a Demo session for that copy", async () => {
    const out = await open(adminA, copyA);
    expect(out.status).toBe(200);
    if (out.status !== 200) return;
    tokenA = out.cookie.token;
    const check = await read.checkPortalSession(tokenA);
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.session.patientId).toBe(copyA);
      expect(check.session.deviceLabel).toBe("Demo");
      expect(check.session.channel).toBe("portal");
    }
  });

  test("another visitor's copy, and the seeded template, answer 404 and make no session", async () => {
    const before = await count("portal_sessions");
    expect(await open(adminB, copyA)).toEqual({ status: 404 });
    expect(await open(adminA, copyB)).toEqual({ status: 404 });
    expect(await open(adminB, template)).toEqual({ status: 404 });
    expect(await count("portal_sessions")).toBe(before);
    const notice = await entry.patientNoticeOnDemo(copyA, { session: async () => sessionOf(adminB) });
    expect(notice).toEqual({ status: 404 });
  });

  test("a patient who isn't on the portal answers 404", async () => {
    const other = await one<{ id: string }>(
      `select p.id from patients p
        where p.demo_space = (select demo_space from users where id = $1)
          and p.mission_id is distinct from (select mission_id from patients where id = $2)
          and p.telegram_chat_id is not null
        limit 1`,
      [adminA, copyA],
    );
    expect(await open(adminA, other.id)).toEqual({ status: 404 });
  });

  test("a reset keeps the portal rows of spaces in use and ends every portal sign-in and notice", async () => {
    // What a visitor's use leaves: a read marker, a change record row, a waiting notice.
    await pool.query(
      "insert into portal_patient_state (patient_id, read_through, last_opened_at) values ($1, now(), now()) on conflict (patient_id) do update set read_through = now()",
      [copyA],
    );
    await pool.query(
      `insert into chart_changes (patient_id, actor, actor_user_id, actor_name, via, target, action, changes)
       values ($1, 'staff', $2, 'Visitor', 'web', 'patient', 'update', '[{"field":"city","before":"a","after":"b"}]'::jsonb)`,
      [copyA, adminA],
    );
    await pool.query(
      "insert into portal_notices (patient_id, chat_id, kind, due_at) select id, telegram_chat_id, 'doorbell', now() from patients where id = $1",
      [copyA],
    );
    const metaA = await count(
      "portal_message_meta",
      "message_id in (select t.id from telegram_messages t join telegram_threads th on th.id = t.thread_id where th.patient_id = $1)",
      [copyA],
    );
    await markWritten();
    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");
    expect(await count("portal_sessions")).toBe(0);
    expect(await count("portal_notices")).toBe(0);
    expect(await count("portal_patient_state", "patient_id = $1", [copyA])).toBe(1);
    expect(await count("chart_changes", "patient_id = $1 and actor_user_id = $2", [copyA, adminA])).toBe(1);
    expect(
      await count(
        "portal_message_meta",
        "message_id in (select t.id from telegram_messages t join telegram_threads th on th.id = t.thread_id where th.patient_id = $1)",
        [copyA],
      ),
    ).toBe(metaA);
    const check = await read.checkPortalSession(tokenA);
    expect(check.ok).toBe(false);
  });

  test("once the visitors are gone, a reset puts every portal table back to the seed", async () => {
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    await pool.query(
      `insert into portal_mission_settings (mission_id, mode)
       select mission_id, 'portal' from patients where id = $1
       on conflict (mission_id) do update set mode = 'portal'`,
      [template],
    );
    expect(await counts()).toEqual(seedCounts);
  });
});

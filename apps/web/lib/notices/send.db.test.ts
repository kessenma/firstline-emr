// `firstline notices send` against a real Postgres (notification-taps plan, D9): the accounts
// `--to` names, their own records, and notices sent through the real path (rows, the unread
// count), every refusal that needs the database (not a test account, no such set, time run
// out, a test account's own key). The switch and the key are faked (http.test.ts covers them).
//
// Runs only when NOTICES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   NOTICES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/notices/send.db.test.ts
//
// It makes and removes test accounts (e-mails ending in @testaccount.invalid), their notices,
// one command-line key and log rows. Give it a throwaway copy. No push leaves: push isn't set up there.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { NOTICES_PATH, NOTICES_SCOPE, NOTICE_TEST_PREFIX, noticeKind, type NoticesSendResponse } from "@firstline/shared/notifications";
import { seedId } from "@/lib/demo/seed";

const url = process.env.NOTICES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("test notices, on a scratch database", () => {
  let pool: Pool;
  let db: typeof import("@/db").db;
  let create: typeof import("@/lib/testAccounts/create");
  let send: typeof import("./send");
  let http: typeof import("./http");
  let limit: typeof import("./limit");
  const amira = seedId("users", "amira");
  let keyId = "";
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];
  const wipe = async () => {
    await pool.query(
      `delete from notifications where id in (select notification_id from user_notifications l join users u on u.id = l.user_id
        where u.email like '%@testaccount.invalid')`,
    );
    await pool.query("delete from missions where created_by in (select id from users where email like '%@testaccount.invalid')");
    await pool.query("delete from patients where created_by_id in (select id from users where email like '%@testaccount.invalid')");
    await pool.query("delete from users where email like '%@testaccount.invalid'");
  };
  const as = (userId: string) => async () => ({ userId, keyId, keyName: "notices-rig", scopes: [NOTICES_SCOPE] });
  const post = (body: unknown) =>
    new Request(`https://test.emr.example.org${NOTICES_PATH}`, {
      method: "POST",
      headers: { authorization: "Bearer flc_made-up", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const route = (body: unknown, caller = amira, now = new Date()) =>
    http.sendNoticesRoute(post(body), { on: () => true, verify: as(caller), limiter: new limit.NoticeLimiter(), now: () => now });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    ({ db } = await import("@/db"));
    create = await import("@/lib/testAccounts/create");
    send = await import("./send");
    http = await import("./http");
    limit = await import("./limit");
    await wipe();
    await pool.query("delete from cli_keys where name = 'notices-rig'");
    keyId = (await q<{ id: string }>("insert into cli_keys (user_id, name, expires_at) values ($1, 'notices-rig', now() + interval '30 days') returning id", [amira]))[0].id;
    const account = (kind: "triage" | "clinician", admin: boolean) => ({ kind, admin, state: "approved" as const, specialties: [], specialtySlot: null, firstName: "Test" });
    const by = { userId: amira, keyId, keyName: "notices-rig" };
    await create.createTestAccounts(db, by, { label: "ntc-full", ttlSeconds: 3600, keep: false, patients: true, missionShape: "on_ground", accounts: [account("triage", true), account("clinician", false)] }, { hashRounds: 4 });
    await create.createTestAccounts(db, by, { label: "ntc-bare", ttlSeconds: 3600, keep: false, patients: false, accounts: [account("clinician", false)] }, { hashRounds: 4 });
  });

  afterAll(async () => {
    await wipe();
    await pool.query("delete from data_exchange_log where action like 'test_accounts_%' and detail like 'ntc-%'");
    await pool.query("delete from cli_keys where name = 'notices-rig'");
    await pool.end();
    await (await import("@/db/connection")).getPool().end();
  });

  test("a set's label: every account of it, its role, a patient and the mission of the set", async () => {
    const got = await send.resolveTargets(db, "ntc-full", new Date());
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.targets.map((t) => [t.kind, t.admin])).toEqual([
      ["triage", true],
      ["clinician", false],
    ]);
    const setPatients = (await q<{ id: string }>("select p.id from patients p join test_accounts t on t.user_id = p.created_by_id where t.label = 'ntc-full'")).map((r) => r.id);
    const [mission] = await q<{ id: string }>("select m.id from missions m join test_accounts t on t.user_id = m.created_by where t.label = 'ntc-full'");
    for (const t of got.targets) {
      expect(setPatients).toContain(t.refs.patientId!);
      expect(t.refs.missionId).toBe(mission.id);
      expect(t.refs.threadId).toBeNull();
    }
  });

  test("not a test account, no such set, time run out: refused", async () => {
    const seeded = (await q<{ email: string }>("select email from users where id = $1", [amira]))[0].email;
    expect(await send.resolveTargets(db, seeded, new Date())).toMatchObject({ ok: false, status: 404 });
    expect(await send.resolveTargets(db, "ntc-nobody", new Date())).toMatchObject({ ok: false, status: 404 });
    expect(await send.resolveTargets(db, "ntc-full", new Date(Date.now() + 2 * 3600_000))).toMatchObject({ ok: false, status: 409 });
    const answer = await route({ kind: "all", to: seeded });
    expect(answer.status).toBe(404);
  });

  test("--kind all to a set: rows for each account, the unread count, test words, the set's own records", async () => {
    const ids = (await q<{ user_id: string }>("select user_id from test_accounts where label = 'ntc-full' order by user_id")).map((r) => r.user_id);
    const unread = async () =>
      Object.fromEntries((await q<{ user_id: string; n: number }>("select user_id, unread_count as n from user_messages where user_id = any($1::uuid[])", [ids])).map((r) => [r.user_id, Number(r.n)]));
    const before = await unread();
    const answer = await route({ kind: "all", to: "ntc-full" });
    expect(answer.status).toBe(200);
    const body = (await answer.json()) as NoticesSendResponse;
    expect(body.sent.length).toBeGreaterThan(40);
    const rows = await q<{ id: string; message: string; type: string; redirect_to: string | null; patient_id: string | null; user_id: string }>(
      `select n.id, n.message, n.type::text as type, n.redirect_to, n.patient_id, l.user_id
         from notifications n join user_notifications l on l.notification_id = n.id
        where n.id = any($1::uuid[])`,
      [body.sent.flatMap((s) => (s.notificationId ? [s.notificationId] : []))],
    );
    expect(rows.length).toBe(body.sent.filter((s) => s.notificationId).length);
    for (const r of rows) {
      expect(r.message.startsWith(NOTICE_TEST_PREFIX)).toBe(true);
      expect(ids).toContain(r.user_id);
    }
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const s of body.sent.filter((x) => x.notificationId)) {
      const r = byId.get(s.notificationId!)!;
      expect(r.type).toBe(noticeKind(s.kind).rowType!);
      expect(r.redirect_to).toBe(s.redirectTo);
    }
    // Patient notices are about the set's own patient.
    const setPatients = (await q<{ id: string }>("select p.id from patients p join test_accounts t on t.user_id = p.created_by_id where t.label = 'ntc-full'")).map((r) => r.id);
    for (const r of rows.filter((x) => x.patient_id)) expect(setPatients).toContain(r.patient_id!);
    // One more unread per row.
    const after = await unread();
    for (const id of ids) {
      const mine = rows.filter((r) => r.user_id === id).length;
      expect(after[id] - (before[id] ?? 0)).toBe(mine);
    }
    // The staff message is skipped (no staff chat), with what to do.
    expect(body.skipped.find((s) => s.kind === "messages.staff_message")?.reason).toContain("staff chat");
  });

  test("a set without patients: patient kinds asked by id are refused (409), nothing written", async () => {
    const before = (await q<{ n: number }>("select count(*)::int as n from notifications"))[0].n;
    const answer = await route({ kind: "patient.prescription_cancelled", to: "ntc-bare" });
    expect(answer.status).toBe(409);
    expect(((await answer.json()) as { error: string }).error).toContain("--with-patients");
    expect((await q<{ n: number }>("select count(*)::int as n from notifications"))[0].n).toBe(before);
  });

  test("a staff chat the account is in: the staff message opens it", async () => {
    const [clin] = await q<{ user_id: string }>("select user_id from test_accounts where label = 'ntc-bare'");
    const [thread] = await q<{ id: string }>(
      "insert into internal_message_threads (participants, created_by, is_group_chat) values (array[$1::text, $2::text], $3::uuid, false) returning id",
      [clin.user_id, amira, amira],
    );
    const answer = await route({ kind: "messages.staff_message", to: "ntc-bare" });
    expect(answer.status).toBe(200);
    const body = (await answer.json()) as NoticesSendResponse;
    expect(body.sent[0].redirectTo).toBe(`/messages/${thread.id}`);
    await pool.query("delete from internal_message_threads where id = $1", [thread.id]);
  });

  test("a test account's own key: refused (403)", async () => {
    const [testAdmin] = await q<{ user_id: string }>(
      "select t.user_id from test_accounts t join admins a on a.user_id = t.user_id where t.label = 'ntc-full'",
    );
    const answer = await route({ kind: "account.approved", to: "ntc-bare" }, testAdmin.user_id);
    expect(answer.status).toBe(403);
    expect(((await answer.json()) as { error: string }).error).toBe("A test account can't send notices to test accounts.");
  });

  test("removing the set takes its test notices with it", async () => {
    const before = (await q<{ n: number }>(
      `select count(*)::int as n from notifications n join user_notifications l on l.notification_id = n.id
        join test_accounts t on t.user_id = l.user_id where t.label = 'ntc-full'`,
    ))[0].n;
    expect(before).toBeGreaterThan(0);
    const { removeTestAccounts } = await import("@/lib/testAccounts/remove");
    await removeTestAccounts(db, { userId: amira, keyId, keyName: "notices-rig" }, { label: "ntc-full" });
    const left = (await q<{ n: number }>("select count(*)::int as n from notifications where message like $1 and id not in (select notification_id from user_notifications)", [`${NOTICE_TEST_PREFIX}%`]))[0].n;
    expect(left).toBe(0);
  });
});

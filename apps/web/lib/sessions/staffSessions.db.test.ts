// apps/web/lib/sessions/staffSessions.db.test.ts
// Staff sessions over Postgres (table staff_sessions): rows written at sign-in, ended once,
// phones' last activity moved at most once a minute, and rows removed with their account.
// The rules over a Map: staffSessions.test.ts.
//
// Runs only when STAFF_SESSIONS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`. It makes and removes its own made-up account and
// ends the app's connection pool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

const url = process.env.STAFF_SESSIONS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const RUN = crypto.randomUUID().slice(0, 8);
const T0 = new Date(Math.floor(Date.now() / 1000) * 1000);
const later = (ms: number) => new Date(T0.getTime() + ms);

type Sessions = typeof import("./index");

describe.skipIf(!url)("staff sessions on a scratch database", () => {
  let S: Sessions;
  let pool: Pool;
  let userId = "";

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    const { rows } = await pool.query(
      `insert into users (email, first_name, last_name, account_type)
       values ($1, 'Made', 'Up', 'Triage') returning id`,
      [`sessions-${RUN}@example.test`],
    );
    userId = rows[0].id;
    S = await import("./index");
    S._useStaffSessionStore(null);
  });

  afterAll(async () => {
    if (userId) await pool.query("delete from users where id = $1", [userId]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("a sign-in writes one row with everything the plan lists", async () => {
    const id = await S.startStaffSession({
      userId,
      kind: "phone",
      headers: new Headers({ "user-agent": "okhttp/4.12.0", "x-forwarded-for": "203.0.113.7" }),
      dataShape: 1,
      now: T0,
    });
    expect(S.isStaffSessionId(id)).toBe(true);
    expect(await S.readStaffSession(id)).toEqual({
      id: id!,
      userId,
      kind: "phone",
      createdAt: T0,
      lastActiveAt: T0,
      expiresAt: new Date(T0.getTime() + 30 * 24 * 3600 * 1000),
      idleMinutes: null,
      endedAt: null,
      endReason: null,
      deviceLabel: "Firstline on Android",
      lastIp: "203.0.113.7",
      appVersion: null,
      dataShape: 1,
    });
  });

  test("ending is one statement and the first reason stays", async () => {
    const id = await S.startStaffSession({ userId, kind: "web", now: T0 });
    expect(await S.endStaffSession(id, "signed_out", later(1000))).toBe(true);
    expect(await S.endStaffSession(id, "ended_by_admin", later(2000))).toBe(false);
    expect(await S.readStaffSession(id)).toMatchObject({ endedAt: later(1000), endReason: "signed_out" });
    expect(await S.readStaffSession(crypto.randomUUID())).toBeNull();
  });

  test("a phone's last activity moves at most once a minute; a browser's and an ended row's never", async () => {
    const phone = await S.startStaffSession({ userId, kind: "phone", now: T0 });
    const web = await S.startStaffSession({ userId, kind: "web", now: T0 });
    const ended = await S.startStaffSession({ userId, kind: "phone", now: T0 });
    await S.endStaffSession(ended, "ended_by_admin", later(1000));

    expect(await S.noteStaffSessionActivity(phone, later(10_000))).toBe(false);
    const t1 = later(10_000 + S.ACTIVITY_NOTE_EVERY_MS);
    expect(await S.noteStaffSessionActivity(phone, t1)).toBe(true);
    expect((await S.readStaffSession(phone))!.lastActiveAt).toEqual(t1);

    expect(await S.noteStaffSessionActivity(web, later(5 * S.ACTIVITY_NOTE_EVERY_MS))).toBe(false);
    expect(await S.noteStaffSessionActivity(ended, later(5 * S.ACTIVITY_NOTE_EVERY_MS))).toBe(false);
    expect((await S.readStaffSession(web))!.lastActiveAt).toEqual(T0);
    expect((await S.readStaffSession(ended))!.lastActiveAt).toEqual(T0);
  });

  test("a row for an account that doesn't exist is not written, and the sign-in gets null", async () => {
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args.map(String).join(" "));
    try {
      expect(await S.startStaffSession({ userId: crypto.randomUUID(), kind: "web" })).toBeNull();
    } finally {
      console.error = original;
    }
    // Only the kind of error and its code reach the log.
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^\[sessions\] could not start a session: \w+ \(23503\)$/);
  });

  test("the open rows of an account are found by the index, and go with the account", async () => {
    const { rows: plan } = await pool.query(
      "select indexdef from pg_indexes where tablename = 'staff_sessions' and indexname = 'staff_sessions_open_user_id_idx'",
    );
    expect(plan[0].indexdef).toContain("WHERE (ended_at IS NULL)");
    const { rows: before } = await pool.query("select count(*)::int as n from staff_sessions where user_id = $1", [userId]);
    expect(before[0].n).toBeGreaterThan(0);
    await pool.query("delete from users where id = $1", [userId]);
    const { rows: after } = await pool.query("select count(*)::int as n from staff_sessions where user_id = $1", [userId]);
    expect(after[0].n).toBe(0);
    userId = "";
  });
});

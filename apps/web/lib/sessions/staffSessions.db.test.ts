// apps/web/lib/sessions/staffSessions.db.test.ts
// Staff sessions over Postgres (table staff_sessions): rows written at sign-in, ended once,
// phones' last activity moved at most once a minute, a token's check, an account's sessions
// ended together, the sweep of ended rows, and rows removed with their account.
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

  test("ending an account's sessions: by kind, keeping one, first reason kept (Phase 1)", async () => {
    const web = (await S.startStaffSession({ userId, kind: "web", now: T0 }))!;
    const phone = (await S.startStaffSession({ userId, kind: "phone", now: T0 }))!;
    const kept = (await S.startStaffSession({ userId, kind: "phone", now: T0 }))!;
    const earlier = (await S.startStaffSession({ userId, kind: "phone", now: T0 }))!;
    await S.endStaffSession(earlier, "signed_out", later(1000));

    expect(await S.endStaffSessionsOf(userId, { kinds: ["web"], reason: "ended_by_admin", now: later(2000) })).toBeGreaterThan(0);
    expect(await S.readStaffSession(web)).toMatchObject({ endReason: "ended_by_admin", endedAt: later(2000) });
    expect((await S.readStaffSession(phone))!.endedAt).toBeNull();

    await S.endStaffSessionsOf(userId, { reason: "ended_by_you", keep: kept, now: later(3000) });
    expect(await S.readStaffSession(phone)).toMatchObject({ endReason: "ended_by_you" });
    expect((await S.readStaffSession(kept))!.endedAt).toBeNull();
    expect(await S.readStaffSession(earlier)).toMatchObject({ endReason: "signed_out", endedAt: later(1000) });
    const { rows } = await pool.query(
      "select count(*)::int as n from staff_sessions where user_id = $1 and ended_at is null",
      [userId],
    );
    expect(rows[0].n).toBe(1);
  });

  test("a token's check over Postgres: open, ended, another account's, past its end", async () => {
    const open = (await S.startStaffSession({ userId, kind: "phone" }))!;
    expect((await S.checkStaffSession(open, userId)).ok).toBe(true);
    expect(await S.checkStaffSession(open, crypto.randomUUID())).toEqual({ ok: false, reason: "missing" });
    await S.endStaffSession(open, "ended_by_admin");
    expect(await S.checkStaffSession(open, userId)).toEqual({ ok: false, reason: "ended_by_admin" });
    const old = (await S.startStaffSession({ userId, kind: "phone", now: new Date(Date.now() - 31 * 86_400_000) }))!;
    expect(await S.checkStaffSession(old, userId)).toEqual({ ok: false, reason: "max_age" });
    expect(await S.readStaffSession(old)).toMatchObject({ endReason: "max_age" });
  });

  test("the sweep deletes rows 30 days after their end and keeps the rest", async () => {
    const now = new Date();
    const day = 86_400_000;
    const insert = async (endedAt: Date | null, expiresAt: Date) =>
      String(
        (
          await pool.query(
            `insert into staff_sessions (user_id, kind, created_at, last_active_at, expires_at, ended_at, end_reason)
             values ($1, 'phone', $2, $2, $3, $4, $5) returning id`,
            [userId, new Date(now.getTime() - 90 * day), expiresAt, endedAt, endedAt ? "signed_out" : null],
          )
        ).rows[0].id,
      );
    const longEnded = await insert(new Date(now.getTime() - 31 * day), new Date(now.getTime() - 20 * day));
    const longExpired = await insert(null, new Date(now.getTime() - 31 * day));
    const recentlyEnded = await insert(new Date(now.getTime() - 29 * day), new Date(now.getTime() + day));
    const open = await insert(null, new Date(now.getTime() + day));
    expect(await S.sweepStaffSessions(now)).toBeGreaterThanOrEqual(2);
    expect(await S.readStaffSession(longEnded)).toBeNull();
    expect(await S.readStaffSession(longExpired)).toBeNull();
    expect(await S.readStaffSession(recentlyEnded)).not.toBeNull();
    expect(await S.readStaffSession(open)).not.toBeNull();
  });

  test("a phone's token from before sessions: first requests together write one row; an admin's end holds (Q31)", async () => {
    const id = S.adoptedSessionId(`made-up-phone-token-${RUN}`);
    const adoption = { createdAt: later(-3600_000), expiresAt: later(29 * 86_400_000) };
    const checks = await Promise.all(Array.from({ length: 8 }, () => S.checkStaffSession(id, userId, T0, adoption)));
    expect(checks.every((c) => c.ok)).toBe(true);
    const { rows } = await pool.query("select count(*)::int as n from staff_sessions where id = $1", [id]);
    expect(rows[0].n).toBe(1);
    expect(await S.readStaffSession(id)).toMatchObject({
      userId,
      kind: "phone",
      createdAt: adoption.createdAt,
      lastActiveAt: T0,
      expiresAt: adoption.expiresAt,
      endedAt: null,
    });
    expect(await S.endStaffSessionsOf(userId, { kinds: ["phone"], reason: "ended_by_admin" })).toBeGreaterThanOrEqual(1);
    expect(await S.checkStaffSession(id, userId, T0, adoption)).toEqual({ ok: false, reason: "ended_by_admin" });
    // Another account presenting the same id gets nothing.
    expect(await S.checkStaffSession(id, crypto.randomUUID(), T0, adoption)).toEqual({ ok: false, reason: "missing" });
  });

  test("an adopted row that can't be written (no such account): the generic error, no row", async () => {
    const id = S.adoptedSessionId(`made-up-phone-token-gone-${RUN}`);
    const adoption = { createdAt: later(-3600_000), expiresAt: later(29 * 86_400_000) };
    const original = console.error;
    console.error = () => {};
    try {
      await expect(S.checkStaffSession(id, crypto.randomUUID(), T0, adoption)).rejects.toThrow(S.SESSION_NOT_STARTED);
    } finally {
      console.error = original;
    }
    expect(await S.readStaffSession(id)).toBeNull();
  });

  test("denial and an admin's two-step reset end every session of the account (D10)", async () => {
    const { denyAccounts } = await import("@/lib/account/denyAccounts");
    const { adminResetTwoFactor } = await import("@/lib/recoveryCodes");
    const openRows = async () =>
      (
        await pool.query("select count(*)::int as n from staff_sessions where user_id = $1 and ended_at is null", [
          userId,
        ])
      ).rows[0].n as number;

    const web = (await S.startStaffSession({ userId, kind: "web" }))!;
    const phone = (await S.startStaffSession({ userId, kind: "phone" }))!;
    await adminResetTwoFactor({ adminId: userId, userId });
    expect(await openRows()).toBe(0);
    expect(await S.readStaffSession(web)).toMatchObject({ endReason: "ended_by_admin" });
    expect(await S.readStaffSession(phone)).toMatchObject({ endReason: "ended_by_admin" });

    const again = (await S.startStaffSession({ userId, kind: "phone" }))!;
    await denyAccounts([userId], userId);
    expect(await openRows()).toBe(0);
    expect(await S.readStaffSession(again)).toMatchObject({ endReason: "ended_by_admin" });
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

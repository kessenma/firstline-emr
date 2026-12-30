// Setting up the authenticator again after a backup code (lib/setUpAgain.ts,
// D10) against a real database. Runs only with RECOVERY_TEST_DATABASE_URL
// pointing at a migrated, seeded scratch database (scripts/seed-demo.ts); it
// changes the seeded account "karim".
//
//   RECOVERY_TEST_DATABASE_URL=postgres://... bun test lib/setUpAgain.db.test.ts
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";

const url = process.env.RECOVERY_TEST_DATABASE_URL;
const H = 3_600_000;

describe.skipIf(!url)("set up again after a backup code (database)", () => {
  let codes: typeof import("./recoveryCodes");
  let lib: typeof import("./setUpAgain");
  let pool: import("pg").Pool;
  let userId = "";

  const one = async <T>(text: string, values: unknown[] = []): Promise<T> =>
    (await pool.query(text, values)).rows[0] as T;

  const addAuthenticator = (createdAt: Date) =>
    pool.query(
      `insert into totp_credentials (user_id, encrypted_secret, encryption_iv, encryption_tag, is_active, is_verified, created_at)
       values ($1, 'x', 'x', 'x', true, true, $2)`,
      [userId, createdAt],
    );

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    // The reminder's push goes nowhere in this test: push stays off (no gateway settings).
    process.env.PUSH_GATEWAY_ENABLED = "";
    process.env.PUSH_GATEWAY_KEY = "";
    codes = await import("./recoveryCodes");
    lib = await import("./setUpAgain");
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    userId = (await one<{ id: string }>("select id from users where email = $1", [
      "karim@demo.firstline.local",
    ])).id;
  });

  beforeEach(async () => {
    await pool.query("delete from two_factor_recovery_codes where user_id = $1", [userId]);
    await pool.query("delete from totp_credentials where user_id = $1", [userId]);
    await pool.query("delete from passkey_credentials where user_id = $1", [userId]);
    await pool.query(
      "update users set two_factor_status = null, two_factor_grace_deadline = null where id = $1",
      [userId],
    );
  });

  test("a backup code gives three days; more backup codes don't extend them", async () => {
    await addAuthenticator(new Date(Date.now() - 30 * 24 * H));
    const made = await codes.createBackupCodes(userId);
    const t0 = new Date();
    const first = await codes.redeemRecoveryCode(userId, made.codes[0], t0);
    expect(first?.kind).toBe("backup");
    expect(first?.setUpAgain).toBe(true);
    expect(first?.setUpBy).toBe(new Date(t0.getTime() + 72 * H).toISOString());

    const second = await codes.redeemRecoveryCode(userId, made.codes[1], new Date(t0.getTime() + 10 * H));
    expect(second?.setUpBy).toBe(first!.setUpBy!);
    expect(await lib.loadSetUpAgainStatus(userId, new Date(t0.getTime() + 11 * H))).toEqual({
      setUpBy: first!.setUpBy!,
      overdue: false,
    });
    const user = await one<{ two_factor_status: string | null }>(
      "select two_factor_status from users where id = $1",
      [userId],
    );
    expect(user.two_factor_status).toBeNull();
  });

  test("an authenticator sign-in, a new authenticator or a passkey sign-in ends it", async () => {
    await addAuthenticator(new Date(Date.now() - 30 * 24 * H));
    const made = await codes.createBackupCodes(userId);
    const t0 = new Date(Date.now() - 2 * H);
    await codes.redeemRecoveryCode(userId, made.codes[0], t0);
    expect(await lib.loadSetUpAgainStatus(userId)).not.toBeNull();

    // Signed in with the old phone after all.
    await pool.query("update totp_credentials set last_used_at = now() where user_id = $1", [userId]);
    expect(await lib.loadSetUpAgainStatus(userId)).toBeNull();

    // Another backup code later starts a new window; a new authenticator ends it.
    await codes.redeemRecoveryCode(userId, made.codes[1], new Date(Date.now() + H));
    expect(await lib.loadSetUpAgainStatus(userId, new Date(Date.now() + 2 * H))).not.toBeNull();
    await pool.query("update totp_credentials set is_active = false where user_id = $1", [userId]);
    await addAuthenticator(new Date(Date.now() + 1.5 * H));
    expect(await lib.loadSetUpAgainStatus(userId, new Date(Date.now() + 2 * H))).toBeNull();

    await codes.redeemRecoveryCode(userId, made.codes[2], new Date(Date.now() + 3 * H));
    expect(await lib.loadSetUpAgainStatus(userId, new Date(Date.now() + 4 * H))).not.toBeNull();
    await pool.query(
      `insert into passkey_credentials (user_id, credential_id, public_key, counter, is_active, created_at, last_used_at)
       values ($1, 'cred-' || gen_random_uuid(), 'x', 0, true, now() - interval '90 days', now() + interval '3.5 hours')`,
      [userId],
    );
    expect(await lib.loadSetUpAgainStatus(userId, new Date(Date.now() + 4 * H))).toBeNull();
  });

  test("after three days, a backup code sign-in goes to setup first (like a temporary code)", async () => {
    await addAuthenticator(new Date(Date.now() - 30 * 24 * H));
    const made = await codes.createBackupCodes(userId);
    const t0 = new Date(Date.now() - 80 * H);
    await codes.redeemRecoveryCode(userId, made.codes[0], t0);
    expect((await lib.loadSetUpAgainStatus(userId))?.overdue).toBe(true);

    const later = await codes.redeemRecoveryCode(userId, made.codes[1]);
    expect(later).toMatchObject({ kind: "backup", setUpAgain: true, setUpBy: null, remaining: 8 });
    const user = await one<{ two_factor_status: string; overdue: boolean }>(
      "select two_factor_status, two_factor_grace_deadline <= now() overdue from users where id = $1",
      [userId],
    );
    expect(user).toEqual({ two_factor_status: "setup_pending", overdue: true });
  });

  test("a temporary code still answers setUpAgain with no date", async () => {
    const { id: adminId } = await one<{ id: string }>("select id from users where email = $1", [
      "amira@demo.firstline.local",
    ]);
    const reset = await codes.adminResetTwoFactor({ adminId, userId });
    expect(await codes.redeemRecoveryCode(userId, reset.code)).toEqual({
      kind: "admin_reset",
      remaining: 0,
      setUpAgain: true,
      setUpBy: null,
    });
    expect(await lib.loadSetUpAgainStatus(userId)).toBeNull();
  });

  test("the reminder goes out once, in the last day", async () => {
    await addAuthenticator(new Date(Date.now() - 30 * 24 * H));
    const made = await codes.createBackupCodes(userId);
    const t0 = new Date(Date.now() - 10 * H);
    await codes.redeemRecoveryCode(userId, made.codes[0], t0);

    // Not yet: more than a day left.
    expect(await lib.remindToSetUpAgain(userId, await lib.loadSetUpAgainWindow(userId))).toBe(false);

    const inLastDay = new Date(t0.getTime() + 60 * H);
    const window = await lib.loadSetUpAgainWindow(userId, inLastDay);
    expect(window?.remindNow).toBe(true);
    const sent = await Promise.all(
      Array.from({ length: 4 }, () => lib.remindToSetUpAgain(userId, window, { now: inLastDay })),
    );
    expect(sent.filter(Boolean)).toHaveLength(1);
    expect(await lib.remindToSetUpAgain(userId, window, { now: inLastDay })).toBe(false);

    const rows = await pool.query(
      `select n.message, n.redirect_to, un.user_id
         from notifications n join user_notifications un on un.notification_id = n.id
        where n.source_id = $1`,
      [window!.startedBy],
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].user_id).toBe(userId);
    expect(rows.rows[0].message).toStartWith("About 12 hours left");
    expect(rows.rows[0].redirect_to).toBe(lib.SET_UP_AGAIN_PROFILE_PATH);
  });
});

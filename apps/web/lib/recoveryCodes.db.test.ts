// Recovery codes against a real database (lib/recoveryCodes.ts). Runs only
// with RECOVERY_TEST_DATABASE_URL pointing at a migrated, seeded scratch
// database (scripts/seed-demo.ts); it changes the seeded account "huda".
//
//   RECOVERY_TEST_DATABASE_URL=postgres://... bun test lib/recoveryCodes.db.test.ts
import { beforeAll, describe, expect, test } from "bun:test";

const url = process.env.RECOVERY_TEST_DATABASE_URL;

// Each of these hashes a set of ten codes; on a busy machine that passes the default 5 s.
const SLOW = 30_000;

describe.skipIf(!url)("recovery codes (database)", () => {
  let lib: typeof import("./recoveryCodes");
  let pool: import("pg").Pool;
  let userId = "";
  let adminId = "";

  const one = async <T>(text: string, values: unknown[] = []): Promise<T> =>
    (await pool.query(text, values)).rows[0] as T;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    lib = await import("./recoveryCodes");
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    userId = (await one<{ id: string }>("select id from users where email = $1", [
      "huda@demo.firstline.local",
    ])).id;
    adminId = (await one<{ id: string }>("select id from users where email = $1", [
      "amira@demo.firstline.local",
    ])).id;
    await pool.query("delete from two_factor_recovery_codes where user_id = $1", [userId]);
    await pool.query("delete from totp_credentials where user_id = $1", [userId]);
    await pool.query("delete from passkey_credentials where user_id = $1", [userId]);
    await pool.query(
      "update users set two_factor_status = null, two_factor_grace_deadline = null where id = $1",
      [userId],
    );
  });

  test("backup codes: ten, each works once, typed loosely", async () => {
    const made = await lib.createBackupCodes(userId);
    expect(made.codes).toHaveLength(10);
    expect(new Set(made.codes).size).toBe(10);
    for (const c of made.codes) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
    expect((await lib.backupCodesStatus(userId)).remaining).toBe(10);

    const stored = await one<{ n: number; plain: number }>(
      "select count(*)::int n, count(*) filter (where code_hash = any($2))::int plain from two_factor_recovery_codes where user_id = $1",
      [userId, made.codes],
    );
    expect(stored).toEqual({ n: 10, plain: 0 });

    const typed = made.codes[3].toLowerCase().replace("-", " ");
    const used = await lib.redeemRecoveryCode(userId, typed);
    expect(used).toMatchObject({ kind: "backup", remaining: 9, setUpAgain: true });
    expect(typeof used?.setUpBy).toBe("string");
    expect(await lib.redeemRecoveryCode(userId, made.codes[3])).toBeNull();
    expect(await lib.redeemRecoveryCode(userId, "ABCDE-FGHJK")).toBeNull();
    expect(await lib.redeemRecoveryCode(userId, "123456")).toBeNull();

    const facts = await lib.loadRecoveryFacts(userId);
    expect(facts).toEqual({ hasRecoveryCode: true, hasPendingReset: false });
  }, SLOW);

  test("a new set replaces the old one", async () => {
    const first = await lib.createBackupCodes(userId);
    const second = await lib.createBackupCodes(userId);
    expect(await lib.redeemRecoveryCode(userId, first.codes[0])).toBeNull();
    expect((await lib.redeemRecoveryCode(userId, second.codes[0]))?.remaining).toBe(9);
  }, SLOW);

  test("two sign-ins racing with one code: only one gets in", async () => {
    const made = await lib.createBackupCodes(userId);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => lib.redeemRecoveryCode(userId, made.codes[0])),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  }, SLOW);

  test("an administrator's reset removes the old second steps and gives one code", async () => {
    await lib.createBackupCodes(userId);
    await pool.query(
      `insert into totp_credentials (user_id, encrypted_secret, encryption_iv, encryption_tag, is_active, is_verified)
       values ($1, 'x', 'x', 'x', true, true)`,
      [userId],
    );
    await pool.query(
      `insert into passkey_credentials (user_id, credential_id, public_key, counter, is_active)
       values ($1, 'cred-' || gen_random_uuid(), 'x', 0, true)`,
      [userId],
    );
    const before = await one<{ token_version: number; web_session_version: number }>(
      "select token_version, web_session_version from users where id = $1",
      [userId],
    );

    const reset = await lib.adminResetTwoFactor({ adminId, userId });
    expect(reset.code).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
    expect(reset.removed).toEqual({ authenticator: true, passkeys: 1, backupCodes: 10 });
    const hours = (new Date(reset.expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    const after = await one<{ token_version: number; web_session_version: number }>(
      "select token_version, web_session_version from users where id = $1",
      [userId],
    );
    expect(after.token_version).toBe(before.token_version + 1);
    expect(after.web_session_version).toBe(before.web_session_version + 1);
    expect(
      (await one<{ n: number }>(
        "select count(*)::int n from totp_credentials where user_id = $1 and is_active",
        [userId],
      )).n,
    ).toBe(0);
    expect(
      (await one<{ n: number }>(
        "select count(*)::int n from passkey_credentials where user_id = $1 and is_active",
        [userId],
      )).n,
    ).toBe(0);
    expect(await lib.loadRecoveryFacts(userId)).toEqual({
      hasRecoveryCode: true,
      hasPendingReset: true,
    });
    const log = await one<{ changed_by: string; is_admin_action: boolean }>(
      "select changed_by, is_admin_action from user_profile_logs where user_id = $1 order by changed_at desc limit 1",
      [userId],
    );
    expect(log).toEqual({ changed_by: adminId, is_admin_action: true });

    const used = await lib.redeemRecoveryCode(userId, reset.code);
    expect(used).toEqual({ kind: "admin_reset", remaining: 0, setUpAgain: true, setUpBy: null });
    expect(await lib.redeemRecoveryCode(userId, reset.code)).toBeNull();
    const user = await one<{ two_factor_status: string; overdue: boolean }>(
      "select two_factor_status, two_factor_grace_deadline <= now() overdue from users where id = $1",
      [userId],
    );
    expect(user).toEqual({ two_factor_status: "setup_pending", overdue: true });
    expect(await lib.loadRecoveryFacts(userId)).toEqual({
      hasRecoveryCode: false,
      hasPendingReset: false,
    });
  }, SLOW);

  test("a temporary code stops working after 24 hours, and a new one replaces the old", async () => {
    const old = await lib.adminResetTwoFactor({ adminId, userId });
    const fresh = await lib.adminResetTwoFactor({ adminId, userId });
    expect(await lib.redeemRecoveryCode(userId, old.code)).toBeNull();
    const later = new Date(Date.now() + 25 * 3_600_000);
    expect(await lib.redeemRecoveryCode(userId, fresh.code, later)).toBeNull();
    expect((await lib.loadRecoveryFacts(userId, later)).hasPendingReset).toBe(false);
    expect((await lib.redeemRecoveryCode(userId, fresh.code))?.kind).toBe("admin_reset");
  });

  test("the administrator's summary", async () => {
    await lib.createBackupCodes(userId);
    const facts = await lib.loadAdminResetFacts(userId);
    expect(facts).toEqual({
      hasAuthenticator: false,
      passkeyCount: 0,
      backupCodesLeft: 10,
      pendingReset: null,
    });
    await lib.adminResetTwoFactor({ adminId, userId });
    const pending = await lib.loadAdminResetFacts(userId);
    expect(pending.backupCodesLeft).toBe(0);
    expect(pending.pendingReset).not.toBeNull();
  });
});

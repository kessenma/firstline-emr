// The one limit on sign-in tries over Postgres (table sign_in_limits): counts
// that a restart keeps, tries sent all at once, the lock and clearing it,
// marks of used codes and proofs, and removing rows past their expiry.
// The rules themselves: signInLimits.test.ts.
//
// Runs only when SIGN_IN_LIMITS_TEST_DATABASE_URL points at a scratch database
// built with `bun scripts/check-migrations.ts --apply`. It writes and removes
// its own rows only (made-up ids) and ends the app's connection pool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { Pool } from "pg";

const url = process.env.SIGN_IN_LIMITS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const RUN = crypto.randomUUID().slice(0, 8);
const ACCOUNT = `${RUN}0000-1111-4111-8111-111111111111`;
const OTHER = `${RUN}0000-2222-4222-8222-222222222222`;
const NOTE = { path: "web", factor: "password" } as const;

type Limits = typeof import("./signInLimits");

describe.skipIf(!url)("sign-in limits on a scratch database", () => {
  let L: Limits;
  let pool: Pool;
  const rowsOf = async (pattern: string) =>
    (await pool.query("select id, kind, failures from sign_in_limits where id like $1 order by id", [pattern])).rows;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    L = await import("./signInLimits");
    L._useSignInLimitStore(null);
  });

  afterAll(async () => {
    await pool.query("delete from sign_in_limits where id like $1", [`%${RUN}%`]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("wrong tries are kept in the table: a restarted server sees the same count and wait", async () => {
    const now = new Date();
    for (let i = 0; i < 10; i++) {
      const t = await L.startSignInTry({ account: ACCOUNT }, now);
      expect(t.allowed).toBe(true);
      await L.noteSignIn(t, "failure", NOTE, now);
    }
    expect(await rowsOf(`account:${ACCOUNT}`)).toEqual([{ id: `account:${ACCOUNT}`, kind: "account", failures: 10 }]);

    // A fresh copy of the module, as after a restart: nothing about the count lives in memory.
    const restarted: Limits = await import(`${join(import.meta.dir, "signInLimits.ts")}?restart`);
    restarted._useSignInLimitStore(null);
    const view = await restarted.signInLimitOf(ACCOUNT, now);
    expect(view.failures).toBe(10);
    expect(view.waitUntil).toBe(new Date(now.getTime() + 30_000).toISOString());
    expect((await restarted.startSignInTry({ account: ACCOUNT }, now)).allowed).toBe(false);

    await restarted.clearSignInLimit(ACCOUNT);
    expect(await rowsOf(`account:${ACCOUNT}`)).toEqual([]);
    expect((await L.startSignInTry({ account: ACCOUNT }, now)).allowed).toBe(true);
    await L.clearSignInLimit(ACCOUNT);
  });

  test("tries sent all at once get only the free tries", async () => {
    const now = new Date();
    const tries = await Promise.all(
      Array.from({ length: 30 }, () => L.startSignInTry({ account: OTHER }, now)),
    );
    expect(tries.filter((t) => t.allowed).length).toBe(10);
    expect((await L.signInLimitOf(OTHER, now)).failures).toBe(10);
    await L.clearSignInLimit(OTHER);
  });

  test("a right password with a second step to come gives its try back; a success clears the row", async () => {
    const now = new Date();
    for (let i = 0; i < 3; i++) await L.noteSignIn(await L.startSignInTry({ account: ACCOUNT }, now), "failure", NOTE, now);
    await L.noteSignIn(await L.startSignInTry({ account: ACCOUNT }, now), "next-step", NOTE, now);
    expect((await L.signInLimitOf(ACCOUNT, now)).failures).toBe(3);
    await L.noteSignIn(await L.startSignInTry({ account: ACCOUNT }, now), "success", NOTE, now);
    expect(await rowsOf(`account:${ACCOUNT}`)).toEqual([]);
  });

  test("the lock stays until it is cleared", async () => {
    const saved = { free: process.env.SIGN_IN_FREE_TRIES, lock: process.env.SIGN_IN_LOCK_AFTER };
    process.env.SIGN_IN_FREE_TRIES = "1";
    process.env.SIGN_IN_LOCK_AFTER = "2";
    try {
      const t0 = new Date();
      await L.noteSignIn(await L.startSignInTry({ account: ACCOUNT }, t0), "failure", NOTE, t0);
      const t1 = new Date(t0.getTime() + 31_000);
      await L.noteSignIn(await L.startSignInTry({ account: ACCOUNT }, t1), "failure", NOTE, t1);
      const muchLater = new Date(t0.getTime() + 40 * 86_400_000);
      expect(await L.signInLimitOf(ACCOUNT, muchLater)).toEqual({ failures: 2, waitUntil: null, locked: true });
      expect((await L.startSignInTry({ account: ACCOUNT }, muchLater)).allowed).toBe(false);
      await L.clearSignInLimit(ACCOUNT);
      expect((await L.signInLimitOf(ACCOUNT, muchLater)).locked).toBe(false);
    } finally {
      for (const [k, v] of [["SIGN_IN_FREE_TRIES", saved.free], ["SIGN_IN_LOCK_AFTER", saved.lock]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      await L.clearSignInLimit(ACCOUNT);
    }
  });

  test("a code step and a proof are marked once, also when asked at the same moment", async () => {
    const now = new Date();
    const step = Math.floor(now.getTime() / 30_000);
    const marks = await Promise.all(Array.from({ length: 8 }, () => L.useAuthenticatorStepOnce(ACCOUNT, step, now)));
    expect(marks.filter(Boolean).length).toBe(1);
    expect(await L.useAuthenticatorStepOnce(OTHER, step, now)).toBe(true);

    const proof = { userId: ACCOUNT, email: "rana@example.test", authMethod: "totp" as const, issuedAt: Math.floor(now.getTime() / 1000) };
    const token = `made-up-proof-${RUN}`;
    expect(await L.useSecondStepProofOnce(token, proof, now)).toBe(true);
    expect(await L.useSecondStepProofOnce(token, proof, now)).toBe(false);
    // No token is stored in plain text.
    const ids = (await pool.query("select id from sign_in_limits where kind = 'used-proof'")).rows.map((r) => r.id);
    expect(ids.join(" ")).not.toContain(token);
  });

  test("rows past their expiry count as nothing and are removed", async () => {
    const now = new Date();
    const step = Math.floor(now.getTime() / 30_000);
    // Later than the step's end, the code's mark is gone and a new mark is accepted.
    const later = new Date((step + 3) * 30_000);
    expect(await L.useAuthenticatorStepOnce(ACCOUNT, step, later)).toBe(true);
    await pool.query(
      "insert into sign_in_limits (id, kind, failures, expires_at) values ($1, 'account', 5, now() - interval '1 minute')",
      [`account:${OTHER}`],
    );
    expect((await L.signInLimitOf(OTHER)).failures).toBe(0);
    const removedLater = new Date(Date.now() + 120_000);
    await L.startSignInTry({ account: null }, removedLater);
    expect(await rowsOf(`account:${OTHER}`)).toEqual([]);
  });
});

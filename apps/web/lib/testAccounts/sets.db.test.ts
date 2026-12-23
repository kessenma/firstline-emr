// Sets of test accounts against a real Postgres: whose set it is, what `remove` takes, what the
// list says, kept sets and new passwords. The routes (http.ts) and the screens call the same
// functions; the switch is not asked here (that is http.test.ts and gate.test.ts).
//
// Runs only when TEST_ACCOUNTS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   TEST_ACCOUNTS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/testAccounts/sets.db.test.ts
//
// It makes and removes accounts whose e-mail ends in @testaccount.invalid, two command-line
// keys and log rows. Give it a throwaway copy.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { TEST_ACCOUNTS_LOG, TEST_ACCOUNT_LIMITS } from "@firstline/shared/test-accounts";
import { seedId } from "@/lib/demo/seed";
import type { CreatePlan } from "./recipe";

const url = process.env.TEST_ACCOUNTS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("sets of test accounts, on a scratch database", () => {
  let pool: Pool;
  let db: typeof import("@/db").db;
  let create: typeof import("./create");
  let remove: typeof import("./remove");
  let list: typeof import("./list");
  let use: typeof import("./use");

  const amira = seedId("users", "amira");
  const omar = seedId("users", "omar");
  let amiraKey = "";
  let omarKey = "";
  const NOW = new Date("2026-12-23T10:00:00Z");
  const later = (hours: number) => new Date(NOW.getTime() + hours * 3600_000);

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];
  const count = async (text: string, values: unknown[] = []) => Number((await q<{ n: string }>(text, values))[0].n);
  const plan = (label: string, over: Partial<CreatePlan> = {}): CreatePlan => ({
    label,
    ttlSeconds: 3600,
    keep: false,
    patients: false,
    accounts: [{ kind: "triage", admin: false, state: "approved", specialties: [], specialtySlot: null, firstName: "Test" }],
    ...over,
  });
  const asAmira = () => ({ userId: amira, keyId: amiraKey, keyName: "rig-a" });
  const asOmar = () => ({ userId: omar, keyId: omarKey, keyName: "ci-o" });
  const make = (who: ReturnType<typeof asAmira>, label: string, over: Partial<CreatePlan> = {}, now = NOW) =>
    create.createTestAccounts(db, who, plan(label, over), { now, hashRounds: 4 });
  const refusal = async (run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (err) {
      if (err instanceof create.TestAccountsRefusal) return { status: err.status, message: err.message };
      throw err;
    }
    return null;
  };
  const labelsLeft = async () => (await q<{ label: string }>("select distinct label from test_accounts order by 1")).map((r) => r.label);
  const logRows = (action: string) =>
    q<{ user_id: string; cli_key_id: string | null; detail: string; counts: Record<string, number> }>(
      "select user_id, cli_key_id, detail, counts from data_exchange_log where action = $1 order by created_at, detail",
      [action],
    );
  const wipe = async () => {
    await pool.query("delete from users where email like '%@testaccount.invalid'");
    await pool.query("delete from data_exchange_log where action like 'test_accounts_%'");
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    ({ db } = await import("@/db"));
    create = await import("./create");
    remove = await import("./remove");
    list = await import("./list");
    use = await import("./use");
    await wipe();
    await pool.query("delete from cli_keys where name in ('rig-a', 'ci-o')");
    const key = async (userId: string, name: string) =>
      (await q<{ id: string }>("insert into cli_keys (user_id, name, expires_at) values ($1, $2, now() + interval '30 days') returning id", [userId, name]))[0].id;
    amiraKey = await key(amira, "rig-a");
    omarKey = await key(omar, "ci-o");
  });

  afterAll(async () => {
    await wipe();
    await pool.query("delete from cli_keys where name in ('rig-a', 'ci-o')");
    await pool.end();
  });

  describe("whose set it is", () => {
    beforeAll(async () => {
      await wipe();
      await make(asAmira(), "mine-1");
      await make(asOmar(), "his-1");
    });

    test("a set records the admin and the key that made it, by id and by the names they had", async () => {
      const [row] = await q<Record<string, string>>("select * from test_accounts where label = 'his-1'");
      expect(row.created_by).toBe(omar);
      expect(row.created_by_key).toBe(omarKey);
      expect(row.created_by_key_name).toBe("ci-o");
      expect(row.created_by_name).toMatch(/Omar/);
    });

    test("the list says who made each set, and which are the asking admin's own", async () => {
      const sets = await list.listTestAccounts(db, NOW, amira);
      const byLabel = Object.fromEntries(sets.map((s) => [s.label, s]));
      expect(byLabel["mine-1"].mine).toBe(true);
      expect(byLabel["his-1"].mine).toBe(false);
      expect(byLabel["his-1"].createdBy).toMatch(/Omar/);
      expect(byLabel["his-1"].createdByKey).toBe("ci-o");
      expect(byLabel["mine-1"].createdByKey).toBe("rig-a");
      // Without an asking admin (no one to compare with) nothing is "mine".
      expect((await list.listTestAccounts(db, NOW)).every((s) => !s.mine)).toBe(true);
    });

    test("removing someone else's set by label is refused, names the owner and says how to go on", async () => {
      const refused = await refusal(() => remove.removeTestAccounts(db, asAmira(), { label: "his-1" }, { now: NOW }));
      expect(refused?.status).toBe(403);
      expect(refused?.message).toMatch(/Omar/);
      expect(refused?.message).toContain("key ci-o");
      expect(refused?.message).toContain("--others");
      expect(await labelsLeft()).toEqual(["his-1", "mine-1"]);
      expect(await logRows(TEST_ACCOUNTS_LOG.removed)).toEqual([]);
      expect(await logRows(TEST_ACCOUNTS_LOG.removedOther)).toEqual([]);
    });

    test("--expired takes the asking admin's own expired sets and names the others it left", async () => {
      const out = await remove.removeTestAccounts(db, asAmira(), { expired: true }, { now: later(2) });
      expect(out.labels).toEqual(["mine-1"]);
      expect(out.skipped).toHaveLength(1);
      expect(out.skipped[0].label).toBe("his-1");
      expect(out.skipped[0].madeBy).toMatch(/Omar.*key ci-o/);
      expect(await labelsLeft()).toEqual(["his-1"]);
      const own = await logRows(TEST_ACCOUNTS_LOG.removed);
      expect(own).toHaveLength(1);
      expect(own[0].user_id).toBe(amira);
      expect(own[0].cli_key_id).toBe(amiraKey);
      expect(own[0].detail).toBe("label mine-1");
      expect(own[0].counts.accounts).toBe(1);
    });

    test("with others: the set goes, and the log says whose it was and who removed it", async () => {
      const out = await remove.removeTestAccounts(db, asAmira(), { label: "his-1", others: true }, { now: NOW });
      expect(out.labels).toEqual(["his-1"]);
      expect(out.skipped).toEqual([]);
      expect(await labelsLeft()).toEqual([]);
      const rows = await logRows(TEST_ACCOUNTS_LOG.removedOther);
      expect(rows).toHaveLength(1);
      expect(rows[0].user_id).toBe(amira);
      expect(rows[0].cli_key_id).toBe(amiraKey);
      expect(rows[0].detail).toMatch(/^label his-1; made by .*Omar.*\(key ci-o\)$/);
      // The other log holds only the caller's own set from the test before.
      expect(await logRows(TEST_ACCOUNTS_LOG.removed)).toHaveLength(1);
    });

    test("--all without others leaves other people's sets and accounts that lost their row", async () => {
      await wipe();
      await make(asAmira(), "mine-2");
      await make(asOmar(), "his-2");
      await make(asOmar(), "lost-1");
      await pool.query("delete from test_accounts where label = 'lost-1'");
      const out = await remove.removeTestAccounts(db, asAmira(), { all: true }, { now: NOW });
      expect(out.labels).toEqual(["mine-2"]);
      expect(out.skipped.map((s) => s.label)).toEqual(["his-2"]);
      expect(await count("select count(*) n from users where email like '%@testaccount.invalid'")).toBe(2);
      const all = await remove.removeTestAccounts(db, asAmira(), { all: true, others: true }, { now: NOW });
      expect(all.labels).toEqual(["his-2"]);
      expect(all.accounts).toBe(2);
      expect(await count("select count(*) n from users where email like '%@testaccount.invalid'")).toBe(0);
      const rows = await logRows(TEST_ACCOUNTS_LOG.removedOther);
      expect(rows.map((r) => r.detail)).toEqual(["accounts without a set", expect.stringMatching(/^label his-2; made by /)]);
    });

    test("a set whose maker is gone belongs to nobody: anyone removes it, with others", async () => {
      await wipe();
      await make(asOmar(), "left-1");
      await pool.query("update test_accounts set created_by = null, created_by_key = null where label = 'left-1'");
      const [set] = await list.listTestAccounts(db, NOW, omar);
      expect(set.mine).toBe(false);
      expect(set.createdBy).toMatch(/Omar/);
      expect((await refusal(() => remove.removeTestAccounts(db, asOmar(), { label: "left-1" }, { now: NOW })))?.status).toBe(403);
      expect((await remove.removeTestAccounts(db, asAmira(), { label: "left-1", others: true }, { now: NOW })).labels).toEqual(["left-1"]);
    });

    test("an admin's session (the dashboard) removes like a key does, with no key in the log", async () => {
      await wipe();
      await make(asAmira(), "dash-1");
      const out = await remove.removeTestAccounts(db, { userId: amira, keyId: null }, { label: "dash-1" }, { now: NOW });
      expect(out.labels).toEqual(["dash-1"]);
      const [row] = await logRows(TEST_ACCOUNTS_LOG.removed);
      expect(row.user_id).toBe(amira);
      expect(row.cli_key_id).toBe(null);
    });
  });

  describe("last used", () => {
    let id = "";
    beforeAll(async () => {
      await wipe();
      const made = await make(asAmira(), "used-1", {
        accounts: [
          { kind: "triage", admin: false, state: "approved", specialties: [], specialtySlot: null, firstName: "Test" },
          { kind: "triage", admin: false, state: "approved", specialties: [], specialtySlot: null, firstName: "Test" },
        ],
      });
      id = made.accounts[0].id;
    });
    const setNow = async (now: Date) => (await list.listTestAccounts(db, now, amira))[0];

    test("never used: empty, for the accounts and for the set", async () => {
      const set = await setNow(NOW);
      expect(set.lastUsedAt).toBe(null);
      expect(set.accounts.map((a) => a.lastUsedAt)).toEqual([null, null]);
    });

    test("a sign-in counts (the app writes users.last_login)", async () => {
      await pool.query("update users set last_login = $1 where id = $2", [later(1), id]);
      const set = await setNow(later(2));
      expect(set.lastUsedAt).toBe(later(1).toISOString());
      expect(set.accounts.find((a) => a.id === id)?.lastUsedAt).toBe(later(1).toISOString());
      expect(set.accounts.find((a) => a.id !== id)?.lastUsedAt).toBe(null);
    });

    test("an accepted request is noted, at most once in the noting interval", async () => {
      const row = async () => (await q<{ last_used_at: Date | null }>("select last_used_at from test_accounts where user_id = $1", [id]))[0].last_used_at;
      expect(await row()).toBe(null);
      await use.noteTestAccountUse({ id, testAccount: { lastUsedAt: null } }, later(3));
      expect((await row())?.toISOString()).toBe(later(3).toISOString());
      // Again a minute later, with the row as a session check reads it: nothing is written.
      const minute = new Date(later(3).getTime() + 60_000);
      await use.noteTestAccountUse({ id, testAccount: { lastUsedAt: later(3) } }, minute);
      expect((await row())?.toISOString()).toBe(later(3).toISOString());
      const after = new Date(later(3).getTime() + (TEST_ACCOUNT_LIMITS.useNoteSeconds + 1) * 1000);
      await use.noteTestAccountUse({ id, testAccount: { lastUsedAt: later(3) } }, after);
      expect((await row())?.toISOString()).toBe(after.toISOString());
      // The list takes the later of the sign-in and the noted request.
      expect((await setNow(later(5))).lastUsedAt).toBe(after.toISOString());
    });

    test("an account that is no test account is never written for", async () => {
      const before = await count("select count(*) n from test_accounts where last_used_at is not null");
      await use.noteTestAccountUse({ id: amira, testAccount: null }, later(9));
      await use.noteTestAccountUse({ id: amira }, later(9));
      expect(await count("select count(*) n from test_accounts where last_used_at is not null")).toBe(before);
    });
  });
});

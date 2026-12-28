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
import bcrypt from "bcryptjs";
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
  let rotate: typeof import("./rotate");
  let overview: typeof import("./overview");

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
    rotate = await import("./rotate");
    overview = await import("./overview");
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

  describe("kept sets", () => {
    const triage = { kind: "triage" as const, admin: false, state: "approved" as const, specialties: [], specialtySlot: null, firstName: "Test" };
    beforeAll(wipe);

    test("a kept set has no end, says so in the list, and outlives --expired", async () => {
      const made = await make(asAmira(), "bot-1", { keep: true });
      expect(made.expiresAt).toBe(null);
      const [row] = await q<{ expires_at: Date | null }>("select expires_at from test_accounts where label = 'bot-1'");
      expect(row.expires_at).toBe(null);
      await make(asAmira(), "short-1");
      const tenYears = later(24 * 3650);
      const sets = Object.fromEntries((await list.listTestAccounts(db, tenYears, amira)).map((s) => [s.label, s]));
      expect(sets["bot-1"]).toMatchObject({ kept: true, expired: false, expiresAt: null });
      expect(sets["short-1"]).toMatchObject({ kept: false, expired: true });
      const out = await remove.removeTestAccounts(db, asAmira(), { expired: true }, { now: tenYears });
      expect(out.labels).toEqual(["short-1"]);
      expect(await labelsLeft()).toEqual(["bot-1"]);
      // By its label it goes like any other set.
      expect((await remove.removeTestAccounts(db, asAmira(), { label: "bot-1" }, { now: NOW })).labels).toEqual(["bot-1"]);
    });

    test("a server holds few kept accounts; sets that end by themselves are not counted", async () => {
      await wipe();
      const cap = TEST_ACCOUNT_LIMITS.keptPerServer;
      await make(asAmira(), "bots-a", { keep: true, accounts: Array.from({ length: cap - 1 }, () => triage) });
      await make(asOmar(), "bots-b", { keep: true });
      expect(await count("select count(*) n from test_accounts where expires_at is null")).toBe(cap);
      const refused = await refusal(() => make(asAmira(), "bots-c", { keep: true }));
      expect(refused?.status).toBe(409);
      expect(refused?.message).toContain(`${cap} kept test accounts`);
      expect(refused?.message).toContain("list --stale");
      expect(await labelsLeft()).toEqual(["bots-a", "bots-b"]);
      await make(asAmira(), "short-2");
      expect(await labelsLeft()).toEqual(["bots-a", "bots-b", "short-2"]);
      await wipe();
    });
  });

  describe("new passwords for a set", () => {
    let made: Awaited<ReturnType<typeof make>>;
    const versions = () =>
      q<{ email: string; password: string; token_version: number; web_session_version: number }>(
        "select email, password, token_version, web_session_version from users where email like 'rot-1.%' order by email",
      );
    beforeAll(async () => {
      await wipe();
      made = await make(asAmira(), "rot-1", {
        keep: true,
        accounts: [
          { kind: "triage", admin: false, state: "approved", specialties: [], specialtySlot: null, firstName: "Test" },
          { kind: "triage", admin: false, state: "pending", specialties: [], specialtySlot: null, firstName: "Test" },
        ],
      });
    });

    test("every account gets a new password; the old one and every old session stop", async () => {
      const before = await versions();
      const out = await rotate.rotateTestAccounts(db, asAmira(), { label: "rot-1" }, { now: later(1), hashRounds: 4 });
      expect(out.label).toBe("rot-1");
      expect(out.accounts.map((a) => a.email).sort()).toEqual(made.accounts.map((a) => a.email).sort());
      const after = await versions();
      for (const row of after) {
        const was = before.find((b) => b.email === row.email)!;
        const old = made.accounts.find((a) => a.email === row.email)!.password;
        const fresh = out.accounts.find((a) => a.email === row.email)!.password;
        expect(fresh).not.toBe(old);
        expect(fresh).toHaveLength(20);
        expect(await bcrypt.compare(old, row.password)).toBe(false);
        expect(await bcrypt.compare(fresh, row.password)).toBe(true);
        // Phone tokens carry token_version, web sessions web_session_version: both moved on.
        expect(row.token_version).toBe(was.token_version + 1);
        expect(row.web_session_version).toBe(was.web_session_version + 1);
      }
      const [log] = await logRows(TEST_ACCOUNTS_LOG.rotated);
      expect(log.user_id).toBe(amira);
      expect(log.cli_key_id).toBe(amiraKey);
      expect(log.detail).toBe("label rot-1");
      expect(log.counts).toEqual({ accounts: 2 });
      // Nothing of a password is in the log.
      const text = JSON.stringify(await q("select * from data_exchange_log where action like 'test_accounts_%'"));
      for (const a of [...made.accounts, ...out.accounts]) expect(text.includes(a.password)).toBe(false);
    });

    test("one account of the set by its e-mail; an address outside the set is refused and nothing changes", async () => {
      const before = await versions();
      const target = made.accounts[0].email;
      const out = await rotate.rotateTestAccounts(db, asAmira(), { label: "rot-1", emails: [target] }, { now: later(2), hashRounds: 4 });
      expect(out.accounts.map((a) => a.email)).toEqual([target]);
      const after = await versions();
      expect(after.find((r) => r.email === target)!.password).not.toBe(before.find((r) => r.email === target)!.password);
      expect(after.find((r) => r.email !== target)).toEqual(before.find((r) => r.email !== target)!);
      const refused = await refusal(() => rotate.rotateTestAccounts(db, asAmira(), { label: "rot-1", emails: [target, "amira@demo.firstline.local"] }, { now: later(3) }));
      expect(refused?.status).toBe(404);
      expect(await versions()).toEqual(after);
    });

    test("someone else's set: refused like a removal, done with others and logged with whose it was", async () => {
      const refused = await refusal(() => rotate.rotateTestAccounts(db, asOmar(), { label: "rot-1" }, { now: later(4) }));
      expect(refused?.status).toBe(403);
      expect(refused?.message).toMatch(/Amira.*key rig-a/);
      expect(refused?.message).toContain("--others");
      const out = await rotate.rotateTestAccounts(db, asOmar(), { label: "rot-1", others: true }, { now: later(4), hashRounds: 4 });
      expect(out.accounts).toHaveLength(2);
      const rows = await logRows(TEST_ACCOUNTS_LOG.rotated);
      expect(rows[rows.length - 1].user_id).toBe(omar);
      expect(rows[rows.length - 1].detail).toMatch(/^label rot-1; made by .*Amira.*\(key rig-a\)$/);
    });

    test("a test account, or an account one of them made, may not even list the sets", async () => {
      const test1 = made.accounts[0].id;
      const refused = await refusal(() => create.refuseTestAccountCaller(db, test1, "list"));
      expect(refused).toEqual({ status: 403, message: "A test account can't list test accounts." });
      await pool.query("update users set admin_created_by = $1 where id = $2", [JSON.stringify({ adminId: test1 }), omar]);
      const child = await refusal(() => create.refuseTestAccountCaller(db, omar, "list"));
      await pool.query("update users set admin_created_by = null where id = $1", [omar]);
      expect(child).toEqual({ status: 403, message: "An account made by a test account can't list test accounts." });
      // An ordinary admin passes.
      expect(await refusal(() => create.refuseTestAccountCaller(db, amira, "list"))).toBe(null);
    });

    test("no such set, an ended set, a test account asking: refused", async () => {
      expect((await refusal(() => rotate.rotateTestAccounts(db, asAmira(), { label: "nope" }, { now: NOW })))?.status).toBe(404);
      await make(asAmira(), "rot-short");
      const ended = await refusal(() => rotate.rotateTestAccounts(db, asAmira(), { label: "rot-short" }, { now: later(2) }));
      expect(ended?.status).toBe(409);
      expect(ended?.message).toContain("has ended");
      const asTest = { userId: made.accounts[0].id, keyId: null };
      expect((await refusal(() => rotate.rotateTestAccounts(db, asTest, { label: "rot-1" }, { now: NOW })))?.status).toBe(403);
    });
  });

  describe("what the server says about itself (status, the Testing section)", () => {
    beforeAll(wipe);

    test("counts, the kept set unused for longest, and whose sets are the asking admin's", async () => {
      await make(asAmira(), "st-run");
      await make(asOmar(), "st-bot", { keep: true }, later(-24 * 40));
      const { sets, status } = await overview.testAccountsOverview(db, NOW, amira);
      expect(sets.map((set) => set.label).sort()).toEqual(["st-bot", "st-run"]);
      expect(status.on).toBe(true);
      expect(status.sets).toEqual({ total: 2, mine: 1, kept: 1, expired: 0, stale: 1 });
      expect(status.accounts).toEqual({ total: 2, limit: TEST_ACCOUNT_LIMITS.perServer, kept: 1, keptLimit: TEST_ACCOUNT_LIMITS.keptPerServer });
      expect(status.oldestUnusedKept).toEqual({ label: "st-bot", since: later(-24 * 40).toISOString() });
      // Nothing of an account is in it.
      expect(JSON.stringify(status)).not.toContain("@testaccount.invalid");
    });

    test("the warning sign: patients made by an account that is neither a test account nor the seed's", async () => {
      // The seed's patients and a test account's patients do not count.
      const before = await overview.patientsMadeByOthers(db);
      const made = await make(asAmira(), "st-pat", { patients: true });
      expect(made.patients.length).toBeGreaterThan(0);
      expect(await overview.patientsMadeByOthers(db)).toBe(before);
      // An ordinary account's do: here a seeded maker, given an ordinary address for the test.
      const [maker] = await q<{ id: string; email: string; n: string }>(
        "select u.id, u.email, count(*) n from patients p join users u on u.id = p.created_by_id where u.email like '%@demo.firstline.local' group by u.id, u.email order by count(*) desc limit 1",
      );
      await pool.query("update users set email = 'someone@clinic.example' where id = $1", [maker.id]);
      try {
        expect(await overview.patientsMadeByOthers(db)).toBe(before + Number(maker.n));
        const { status } = await overview.testAccountsOverview(db, NOW, amira);
        expect(status.warnings).toHaveLength(1);
        expect(status.warnings[0]).toContain("neither test accounts nor the seed's");
      } finally {
        await pool.query("update users set email = $2 where id = $1", [maker.id, maker.email]);
      }
      expect(await overview.patientsMadeByOthers(db)).toBe(before);
      // The set's patients go with it (a plain delete of the accounts would be refused).
      expect((await remove.removeTestAccounts(db, asAmira(), { label: "st-pat" }, { now: NOW })).patients).toBe(made.patients.length);
    });
  });

  describe("a made-up My cases mission (--mission-shape)", () => {
    const clinicians = (n: number): CreatePlan["accounts"] => [
      { kind: "triage", admin: true, state: "approved", specialties: [], specialtySlot: null, firstName: "Test" },
      ...Array.from({ length: n }, () => ({ kind: "clinician" as const, admin: false, state: "approved" as const, specialties: [], specialtySlot: 1, firstName: "Test" })),
    ];
    const ofMission = async (id: string) => ({
      settings: await count("select count(*) n from mission_case_settings where mission_id = $1", [id]),
      roles: await count("select count(*) n from mission_roles where mission_id = $1", [id]),
      patients: await count("select count(*) n from patients where mission_id = $1", [id]),
      cases: await count("select count(*) n from surgical_cases where mission_id = $1", [id]),
      assignments: await count("select count(*) n from case_assignments where mission_id = $1", [id]),
      publications: await count("select count(*) n from case_list_publications where mission_id = $1", [id]),
      members: await count("select count(*) n from team_members where mission_id = $1", [id]),
      roomTeams: await count("select count(*) n from case_room_teams where mission_id = $1", [id]),
      missions: await count("select count(*) n from missions where id = $1", [id]),
    });
    const gone = { settings: 0, roles: 0, patients: 0, cases: 0, assignments: 0, publications: 0, members: 0, roomTeams: 0, missions: 0 };

    test("before arrival: the mission, its planner, twelve patients, eight published cases; all gone with the set", async () => {
      await wipe();
      const made = await make(asAmira(), "ms-before", { accounts: clinicians(2), patients: true, missionShape: "before_arrival" });
      const m = made.mission!;
      expect(m.shape).toBe("before_arrival");
      expect(m.startDate).toBe("2026-12-30");
      // Twelve cleared, three with a finished case (round 2).
      expect([m.patients, m.plannedCases, m.waiting, m.finishedCases]).toEqual([15, 8, 4, 3]);
      const rows = await ofMission(m.id);
      // Eight planned cases and three finished ones; every approved account a member.
      expect(rows).toMatchObject({ missions: 1, settings: 1, roles: 1, patients: 15, cases: 11, publications: 5, members: 3 });
      expect(rows.roomTeams).toBe(m.roomTeam!.people.length);
      expect(rows.assignments).toBeGreaterThanOrEqual(11);
      const [settings] = await q<{ style: string; itinerary: string; time_zone: string; day_start: string }>(
        "select style, itinerary, time_zone, day_start from mission_case_settings where mission_id = $1",
        [m.id],
      );
      expect(settings).toEqual({ style: "planner_assigns", itinerary: "before_arrival", time_zone: "UTC", day_start: "07:30" });
      // None of the planned ones confirmed yet; the accounts are members (the trigger copies it).
      expect(await count("select count(*) n from surgical_cases where mission_id = $1 and status = 'planned' and confirmed_at is not null", [m.id])).toBe(0);
      expect(await count("select count(*) n from users where $1 = any(missions) and email like 'ms-before.%'", [m.id])).toBe(3);
      // Finished cases carry both times; cleared patients carry their clearing plan.
      expect(await count("select count(*) n from surgical_cases where mission_id = $1 and started_at is not null and ended_at > started_at", [m.id])).toBe(3);
      expect(await count("select count(*) n from patients where mission_id = $1 and planned_operation is not null and planned_minutes > 0", [m.id])).toBe(12);
      // Import rows carry the waiting patients' record numbers (two of them) and names (two).
      const mrns = (await q<{ mrn: number }>("select mrn from patients where mission_id = $1", [m.id])).map((r) => String(r.mrn));
      expect(m.importRows.filter((r) => r.mrn && mrns.includes(r.mrn))).toHaveLength(3);
      expect(m.importRows.filter((r) => r.dob)).toHaveLength(3);

      const out = await remove.removeTestAccounts(db, asAmira(), { label: "ms-before" }, { now: NOW });
      expect(out.patients).toBe(15 + made.patients.length);
      expect(await ofMission(m.id)).toEqual(gone);
    });

    test("on the ground: patients arriving each day so far, nothing planned, no planner", async () => {
      await wipe();
      const made = await make(asAmira(), "ms-ground", { accounts: clinicians(1), missionShape: "on_ground" });
      const m = made.mission!;
      expect([m.startDate, m.endDate]).toEqual(["2026-12-21", "2026-12-25"]);
      expect([m.patients, m.plannedCases, m.waiting, m.importRows.length]).toEqual([9, 0, 4, 0]);
      // Three finished cases, a Room 1 team today (surgeon and the typed anesthetist), two members.
      expect(await ofMission(m.id)).toMatchObject({ missions: 1, settings: 1, roles: 0, patients: 9, cases: 3, members: 2, roomTeams: 2 });
      await remove.removeTestAccounts(db, asAmira(), { label: "ms-ground" }, { now: NOW });
      expect(await ofMission(m.id)).toEqual(gone);
    });
  });

  describe("notices", () => {
    test("a notice only the set's accounts received goes with them; one someone else got stays", async () => {
      await wipe();
      const made = await make(asAmira(), "notices-1");
      const id = made.accounts[0]!.id;
      const notice = async (to: string[]) => {
        const [n] = await q<{ id: string }>("insert into notifications (message) values ('Made-up notice') returning id");
        for (const userId of to) await pool.query("insert into user_notifications (user_id, notification_id) values ($1, $2)", [userId, n!.id]);
        return n!.id;
      };
      const onlyTheirs = await notice([id]);
      const shared = await notice([id, amira]);
      const viaRecipients = (await q<{ id: string }>("insert into notifications (message) values ('Made-up notice') returning id"))[0]!.id;
      await pool.query("insert into notification_recipients (notification_id, user_id) values ($1, $2)", [viaRecipients, id]);
      await remove.removeTestAccounts(db, asAmira(), { label: "notices-1" }, { now: NOW });
      const left = (await q<{ id: string }>("select id from notifications where id = any($1::uuid[])", [[onlyTheirs, shared, viaRecipients]])).map((r) => r.id);
      expect(left).toEqual([shared]);
      expect(await count("select count(*) as n from user_notifications where notification_id = $1", [shared])).toBe(1);
      await pool.query("delete from notifications where id = $1", [shared]);
    });
  });
});

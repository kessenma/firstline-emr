// Command-line keys against a real Postgres (OpenEMR plan, Phase 8 → P8-A tests): create, pair
// (wrong code x5, expired, reused), tokens (replayed jti, rate limit, last used address and CLI
// version), the per-request check (revoked, expired, owner no longer admin, missing scope),
// expiry notices with a moved clock, and the hand-over notice (once; dismissed on confirm and
// cancel for every admin). Runs only when CLI_KEYS_TEST_DATABASE_URL points at a scratch
// database built with `bun scripts/check-migrations.ts --apply` and the demo seed. Adds made-up
// users and keys and leaves them (the database is thrown away).
//
//   CLI_KEYS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/cli/keys/keys.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { makeTestKey, signAssertion, type TestKey } from "@/lib/fhir/api/auth/testKeys";
import type { TokenResponse } from "@firstline/shared/cli";
import type { AdminNotice, Notifier } from "../notices";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.CLI_KEYS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const SERVER = "https://emr.example.org";
const TOKEN_URL = `${SERVER}/api/cli/token`;
const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!url)("command-line keys on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let store: typeof import("./store");
  let notices: typeof import("../notices");
  let admin: { userId: string; name: string };
  const sent: AdminNotice[] = [];
  const dismissed: string[] = [];
  const notifier: Notifier = {
    send: async (n) => void sent.push(n),
    dismiss: async (id) => void dismissed.push(id),
  };
  let clock = Date.parse("2027-03-01T12:00:00Z");
  const now = () => new Date(clock);

  async function madeUpAdmin(tag: string): Promise<{ userId: string; name: string }> {
    const email = `zz-cli-${tag}-${randomUUID().slice(0, 6)}@example.org`;
    const [u] = await db
      .insert(schema.users)
      .values({ email, firstName: "Zz", lastName: `Cli ${tag}`, accountType: CLINICIAN, authorized: true })
      .returning({ id: schema.users.id });
    await db.insert(schema.admins).values({ userId: u.id, firstName: "Zz", lastName: `Cli ${tag}`, email });
    return { userId: u.id, name: `Zz Cli ${tag}` };
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema });
    store = await import("./store");
    notices = await import("../notices");
    admin = await madeUpAdmin("main");
  });

  afterAll(async () => {
    await pool.end();
  });

  async function newKey(scopes: string[] = ["export"], by = admin, days = 90) {
    store.resetPairLimiter();
    return store.createCliKey(db, by, { name: `Zz key ${randomUUID().slice(0, 4)}`, scopes, expiresInDays: days }, { now: now(), serverUrl: SERVER });
  }

  function publicJwkOf(key: TestKey) {
    const { kty, crv, x, y } = key.publicJwk as Record<string, string>;
    return { kty, crv, x, y };
  }

  async function pair(code: string, key: TestKey) {
    store.resetPairLimiter();
    return store.pairCliKey(db, { code, publicJwk: publicJwkOf(key), cliVersion: "0.1.0" }, { now: now(), serverUrl: SERVER });
  }

  async function paired(scopes: string[] = ["export"], by = admin, days = 90) {
    const created = await newKey(scopes, by, days);
    const key = makeTestKey("ES384", { kid: created.key.id });
    const res = await pair(created.code, key);
    expect(res.status).toBe(200);
    return { id: created.key.id, key };
  }

  function form(assertion: string) {
    return new URLSearchParams({
      grant_type: "client_credentials",
      client_assertion_type: ASSERTION_TYPE,
      client_assertion: assertion,
      cli_version: "0.1.0",
    }).toString();
  }

  async function token(id: string, key: TestKey, o: { jti?: string; ip?: string } = {}) {
    const assertion = signAssertion(key, { clientId: id, tokenUrl: TOKEN_URL, now: Math.floor(clock / 1000), jti: o.jti });
    return store.issueCliToken(db, form(assertion), {
      now: now(),
      serverUrl: SERVER,
      ip: o.ip ?? "198.51.100.20",
      userAgent: "firstline/0.1.0",
      notifier,
    });
  }

  async function keyRow(id: string) {
    const [row] = await db.select().from(schema.cliKeys).where(eq(schema.cliKeys.id, id));
    return row;
  }

  test("create: waiting for pairing, the code shown once and only its hash stored; logged", async () => {
    const created = await newKey(["export", "import"]);
    expect(created.key.state).toBe("waiting_for_pairing");
    expect(created.code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{5}-[0-9A-Z]{5}$/);
    expect(created.command).toBe(`firstline login ${SERVER}`);
    const row = await keyRow(created.key.id);
    expect(row.pairHandle).toBe(created.code.slice(0, 4));
    expect(row.pairSecretHash).not.toContain(created.code.slice(5, 10));
    expect(row.expiresAt.getTime() - clock).toBe(90 * DAY);
    const log = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.cliKeyId, created.key.id));
    expect(log.map((l) => l.action)).toEqual(["cli_key_created"]);
    await expect(store.createCliKey(db, admin, { name: "x", scopes: [], expiresInDays: 90 }, { now: now(), serverUrl: SERVER })).rejects.toThrow();
    await expect(store.createCliKey(db, admin, { name: "x", scopes: ["export"], expiresInDays: 1000 }, { now: now(), serverUrl: SERVER })).rejects.toThrow();
  });

  test("wrong code x5 ends the code; the right one no longer works; failures counted in one row per hour", async () => {
    const created = await newKey();
    const key = makeTestKey("ES384", { kid: created.key.id });
    const handle = created.code.slice(0, 4);
    const before = await pairFailuresThisHour();
    const realSecret = created.code.slice(5).replace(/-/g, "");
    const wrongSecret = (realSecret[0] === "Z" ? "Y" : "Z") + realSecret.slice(1);
    for (let i = 1; i <= 5; i++) {
      const res = await pair(`${handle}-${wrongSecret}`, key);
      expect(res.status).toBe(401);
      if (i === 5) expect((res.body as { error: string }).error).toContain("Too many wrong codes");
    }
    const right = await pair(created.code, key);
    expect(right.status).toBe(401);
    expect((await keyRow(created.key.id)).publicJwk).toBeNull();
    const views = await store.listCliKeys(db, now());
    expect(views.find((v) => v.id === created.key.id)?.state).toBe("code_expired");
    expect((await pairFailuresThisHour()) - before).toBe(6);
  });

  async function pairFailuresThisHour(): Promise<number> {
    const rows = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.action, "cli_pair_failed"));
    const hour = Math.floor(clock / 3_600_000);
    const mine = rows.filter((r) => Math.floor(r.createdAt.getTime() / 3_600_000) === hour);
    expect(mine.length).toBeLessThanOrEqual(1);
    return mine[0]?.counts?.failures ?? 0;
  }

  test("a code not used within 10 minutes has expired", async () => {
    const created = await newKey();
    clock += 11 * 60_000;
    const res = await pair(created.code, makeTestKey("ES384", { kid: created.key.id }));
    expect(res.status).toBe(401);
    expect((res.body as { error: string }).error).toContain("expired");
  });

  test("a code works once: pairing again with it is refused; pairing is logged", async () => {
    const created = await newKey();
    const key = makeTestKey("ES384", { kid: created.key.id });
    const first = await pair(created.code, key);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ keyId: created.key.id, server: SERVER, scopes: ["export"] });
    const again = await pair(created.code, makeTestKey("ES384"));
    expect(again.status).toBe(401);
    const row = await keyRow(created.key.id);
    expect(row.pairHandle).toBeNull();
    expect((row.publicJwk as { kid: string }).kid).toBe(created.key.id);
    expect(row.fingerprint).toMatch(/^SHA256:/);
    const log = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.cliKeyId, created.key.id));
    expect(log.map((l) => l.action).sort()).toEqual(["cli_key_created", "cli_key_paired"]);
  });

  test("a private key is refused at pairing", async () => {
    const created = await newKey();
    const key = makeTestKey("ES384");
    const priv = { ...(key.privateKey.export({ format: "jwk" }) as Record<string, string>) };
    store.resetPairLimiter();
    const res = await store.pairCliKey(db, { code: created.code, publicJwk: priv, cliVersion: "0.1.0" }, { now: now(), serverUrl: SERVER });
    expect(res.status).toBe(400);
  });

  test("token: 300 s flc_ token, hash stored, last used time, address and CLI version; replayed jti refused", async () => {
    const { id, key } = await paired(["export"]);
    const jti = randomUUID();
    const res = await token(id, key, { jti, ip: "203.0.113.9" });
    expect(res.status).toBe(200);
    const body = res.body as TokenResponse;
    expect(body.access_token.startsWith("flc_")).toBe(true);
    expect(body.expires_in).toBe(300);
    expect(body.scope).toBe("export");
    expect(body.warning).toBeUndefined();
    const tokens = await db.select().from(schema.cliTokens).where(eq(schema.cliTokens.keyId, id));
    expect(tokens).toHaveLength(1);
    expect(tokens[0].tokenHash).not.toContain(body.access_token.slice(4));
    const row = await keyRow(id);
    expect(row.lastUsedIp).toBe("203.0.113.9");
    expect(row.lastCliVersion).toBe("0.1.0");
    expect(row.lastUsedAt?.getTime()).toBe(clock);

    const replay = await token(id, key, { jti });
    expect(replay.status).toBe(401);
    expect((replay.body as { error_description: string }).error_description).toContain("already used");

    const ok = await store.verifyCliToken(db, body.access_token, "export", now());
    expect(ok).toMatchObject({ keyId: id, userId: admin.userId, scopes: ["export"] });
    const any = await store.verifyCliToken(db, body.access_token, "any", now());
    expect("refused" in any).toBe(false);
  });

  test("missing scope is 403 (forbidden), not 401", async () => {
    const { id, key } = await paired(["export"]);
    const t = ((await token(id, key)).body as { access_token: string }).access_token;
    expect(await store.verifyCliToken(db, t, "openemr", now())).toMatchObject({ refused: "forbidden" });
    expect(await store.verifyCliToken(db, t, "import", now())).toMatchObject({ refused: "forbidden" });
  });

  test("a token dies after 300 s", async () => {
    const { id, key } = await paired();
    const t = ((await token(id, key)).body as { access_token: string }).access_token;
    expect(await store.verifyCliToken(db, t, "any", new Date(clock + 301_000))).toMatchObject({ refused: "unauthorized" });
  });

  test("revoked key: the next call and the next token are refused; logged; its notices dismissed", async () => {
    const { id, key } = await paired();
    const t = ((await token(id, key)).body as { access_token: string }).access_token;
    const view = await store.revokeCliKey(db, admin, id, { now: now(), notifier });
    expect(view.state).toBe("revoked");
    expect(view.revokedByName).toBe(admin.name);
    expect(await store.verifyCliToken(db, t, "any", now())).toMatchObject({ refused: "unauthorized" });
    const again = await token(id, key);
    expect(again.status).toBe(401);
    expect((again.body as { error_description: string }).error_description).toContain("revoked");
    expect(dismissed).toContain(id);
    const log = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.cliKeyId, id));
    expect(log.map((l) => l.action)).toContain("cli_key_revoked");
  });

  test("expired key: refused for calls and tokens with the date", async () => {
    const { id, key } = await paired(["export"], admin, 30);
    const t = ((await token(id, key)).body as { access_token: string }).access_token;
    const expiredCheck = await store.verifyCliToken(db, t, "any", new Date(clock + 30 * DAY));
    expect(expiredCheck).toMatchObject({ refused: "unauthorized" });
    clock += 30 * DAY + 1000;
    const res = await token(id, key);
    expect(res.status).toBe(401);
    expect((res.body as { error_description: string }).error_description).toContain("expired on");
  });

  test("owner no longer an admin (or deactivated): calls and tokens refused at once", async () => {
    const other = await madeUpAdmin("lost");
    const { id, key } = await paired(["export"], other);
    const t = ((await token(id, key)).body as { access_token: string }).access_token;
    await db.delete(schema.admins).where(eq(schema.admins.userId, other.userId));
    expect(await store.verifyCliToken(db, t, "any", now())).toMatchObject({ refused: "unauthorized" });
    const res = await token(id, key);
    expect(res.status).toBe(401);
    expect((res.body as { error_description: string }).error_description).toContain("no longer an active admin");

    const third = await madeUpAdmin("off");
    const k3 = await paired(["export"], third);
    const t3 = ((await token(k3.id, k3.key)).body as { access_token: string }).access_token;
    await db.update(schema.users).set({ authorized: false }).where(eq(schema.users.id, third.userId));
    expect(await store.verifyCliToken(db, t3, "any", now())).toMatchObject({ refused: "unauthorized" });
  });

  test("an assertion for another server address is refused (aud)", async () => {
    const { id, key } = await paired();
    const assertion = signAssertion(key, { clientId: id, tokenUrl: "https://old.example.org/api/cli/token", now: Math.floor(clock / 1000) });
    const res = await store.issueCliToken(db, form(assertion), { now: now(), serverUrl: SERVER, ip: null, userAgent: null, notifier });
    expect(res.status).toBe(401);
    expect((res.body as { error_description: string }).error_description).toContain("firstline login again");
  });

  test("tokens per key are rate limited (30 a minute)", async () => {
    const { id, key } = await paired();
    for (let i = 0; i < 30; i++) expect((await token(id, key)).status).toBe(200);
    const res = await token(id, key);
    expect(res.status).toBe(429);
    expect(Number(res.headers?.["Retry-After"])).toBeGreaterThan(0);
    clock += 61_000;
    expect((await token(id, key)).status).toBe(200);
  });

  test("expiry notices: 7 days, 3 days, 24 hours, expired, once each; the token answer warns", async () => {
    const { id, key } = await paired(["export"], admin, 30);
    const expiresAt = (await keyRow(id)).expiresAt.getTime();
    const mine = () => sent.filter((n) => n.sourceId === id);
    const check = async (at: number) => {
      await notices.checkExpiryNotices(db, { now: new Date(at), notifier });
    };
    await check(expiresAt - 8 * DAY);
    expect(mine()).toHaveLength(0);
    await check(expiresAt - 7 * DAY + 60_000);
    await check(expiresAt - 7 * DAY + 120_000);
    expect(mine()).toHaveLength(1);
    expect(mine()[0].message).toContain("in 7 days");
    await check(expiresAt - 3 * DAY + 60_000);
    await check(expiresAt - 2 * DAY);
    expect(mine()).toHaveLength(2);
    clock = expiresAt - 60 * 60 * 1000;
    const res = await token(id, key); // a token request checks this key too
    expect(res.status).toBe(200);
    expect((res.body as TokenResponse).warning).toContain("within 24 hours");
    expect(mine()).toHaveLength(3);
    await check(expiresAt + 1000);
    await check(expiresAt + 2000);
    expect(mine()).toHaveLength(4);
    expect(mine().map((n) => n.title)).toEqual([
      "Command-line key expires soon",
      "Command-line key expires soon",
      "Command-line key expires soon",
      "Command-line key expired",
    ]);
    expect((await keyRow(id)).expiryNoticeStage).toBe(4);
  });

  test("after a gap only the newest step is sent; a revoked key gets none", async () => {
    const a = await paired(["export"], admin, 30);
    const b = await paired(["export"], admin, 30);
    await store.revokeCliKey(db, admin, b.id, { now: now(), notifier });
    const expiresAt = (await keyRow(a.id)).expiresAt.getTime();
    await notices.checkExpiryNotices(db, { now: new Date(expiresAt - 60 * 60 * 1000), notifier });
    expect(sent.filter((n) => n.sourceId === a.id).map((n) => n.message)).toEqual([expect.stringContaining("within 24 hours")]);
    expect(sent.filter((n) => n.sourceId === b.id)).toEqual([]);
    expect((await keyRow(a.id)).expiryNoticeStage).toBe(3);
  });

  test("whoami view and logout (the key revokes itself)", async () => {
    const { id, key } = await paired(["export", "openemr"]);
    await token(id, key, { ip: "192.0.2.44" });
    const view = await store.selfKeyView(db, id, now());
    expect(view).toMatchObject({ id, state: "active", scopes: ["export", "openemr"], lastUsedIp: "192.0.2.44", lastCliVersion: "0.1.0" });
    // keys/self's readiness reads the connection and its settings (no connection on a seed DB).
    const { serverReadiness } = await import("../readiness");
    expect(await serverReadiness(db as never, { objectStorage: () => true, connectionKey: () => true })).toEqual({
      objectStorage: true,
      connectionKey: true,
      autoSend: null,
    });
    const out = await store.revokeSelf(db, { userId: admin.userId, keyId: id, keyName: view.name, scopes: ["export"] }, { now: now(), notifier });
    expect(out.state).toBe("revoked");
  });

  describe("hand-over (CD16)", () => {
    let service: typeof import("@/lib/fhir/jobs/service");
    let helpers: typeof import("@/lib/notification-helpers");
    beforeAll(async () => {
      service = await import("@/lib/fhir/jobs/service");
      helpers = await import("@/lib/notification-helpers");
    });

    async function waitingJob(): Promise<string> {
      const [job] = await db
        .insert(schema.fhirJobs)
        .values({
          kind: "import_file",
          status: "awaiting_confirmation",
          createdById: admin.userId,
          report: { byType: {}, possibleDuplicates: [] },
          options: { missionId: null },
        })
        .returning({ id: schema.fhirJobs.id });
      return job.id;
    }

    test("twice → one notice; Past runs data says handed over", async () => {
      const jobId = await waitingJob();
      const job = (await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, jobId)))[0];
      expect(await notices.handOverJob(db, job, "backup host", { now: now(), notifier })).toBe(true);
      expect(await notices.handOverJob(db, job, "backup host", { now: now(), notifier })).toBe(false);
      expect(sent.filter((n) => n.sourceId === jobId)).toHaveLength(1);
      const view = await service.getJobView(jobId);
      expect(view.handedOver).toBe(true);
    });

    test("a web admin leaves it for another admin: one notice, not to themselves; CLI-only no more", async () => {
      const other = await madeUpAdmin("other");
      const jobId = await waitingJob();
      const actor = { userId: admin.userId, name: admin.name };
      const first = await service.handOverToAdmins(jobId, actor);
      expect(first.notified).toBe(true);
      expect(first.job.handedOver).toBe(true);
      expect((await service.handOverToAdmins(jobId, actor)).notified).toBe(false);
      const ns = await db.select().from(schema.notifications).where(eq(schema.notifications.sourceId, jobId));
      expect(ns).toHaveLength(1);
      expect(ns[0].message).toContain("left it for another admin");
      const to = await db
        .select({ userId: schema.userNotifications.userId })
        .from(schema.userNotifications)
        .where(eq(schema.userNotifications.notificationId, ns[0].id));
      const ids = to.map((r) => r.userId);
      expect(ids).toContain(other.userId);
      expect(ids).not.toContain(admin.userId);
      // Someone decides: every copy is dismissed.
      await service.cancelJob(jobId, { userId: other.userId, name: other.name });
      const c = await copies(jobId);
      expect(c.length).toBeGreaterThan(0);
      expect(c.every((x) => x.dismissed)).toBe(true);
    });

    async function noticeFor(jobId: string, adminIds: string[]) {
      const { notificationService } = await import("@/lib/NotificationService");
      await notificationService.send({
        sourceId: jobId,
        message: "An import from the command line (Zz) is waiting.",
        type: "system_notification",
        subject: "Import waiting for an admin",
        redirectTo: "/admin",
        recipientIds: adminIds,
        external: false,
      });
      await db.update(schema.fhirJobs).set({ adminNoticeAt: now() }).where(eq(schema.fhirJobs.id, jobId));
    }

    async function copies(jobId: string) {
      const [n] = await db.select({ id: schema.notifications.id }).from(schema.notifications).where(eq(schema.notifications.sourceId, jobId));
      return db
        .select({ dismissed: schema.userNotifications.dismissed, read: schema.userNotifications.read })
        .from(schema.userNotifications)
        .where(eq(schema.userNotifications.notificationId, n.id));
    }

    test("cancel dismisses it for every admin", async () => {
      const second = await madeUpAdmin("second");
      const jobId = await waitingJob();
      await noticeFor(jobId, [admin.userId, second.userId]);
      await service.cancelJob(jobId, { userId: admin.userId, name: admin.name });
      const c = await copies(jobId);
      expect(c).toHaveLength(2);
      expect(c.every((x) => x.dismissed && x.read)).toBe(true);
    });

    test("confirm dismisses it for every admin", async () => {
      const second = await madeUpAdmin("third");
      const jobId = await waitingJob();
      await noticeFor(jobId, [admin.userId, second.userId]);
      await service.confirmImport(jobId, { userId: admin.userId, name: admin.name }, { decisions: [] });
      const c = await copies(jobId);
      expect(c.every((x) => x.dismissed && x.read)).toBe(true);
      const [job] = await db.select().from(schema.fhirJobs).where(and(eq(schema.fhirJobs.id, jobId), inArray(schema.fhirJobs.status, ["applying"])));
      expect(job).toBeDefined();
    });

    test("a job started from the command line carries the key in Past runs", async () => {
      const { id } = await paired(["import"]);
      const [job] = await db
        .insert(schema.fhirJobs)
        .values({ kind: "import_file", status: "cancelled", createdById: admin.userId, cliKeyId: id })
        .returning({ id: schema.fhirJobs.id });
      const view = await service.getJobView(job.id);
      expect(view.commandLine?.keyName).toMatch(/^Zz key /);
    });

    test("GET /jobs?kind= lists only that kind; an unknown kind is 400", async () => {
      await db.insert(schema.fhirJobs).values({ kind: "export_all", status: "cancelled", createdById: admin.userId });
      const imports = await service.listJobViews(100, "import_file");
      expect(imports.length).toBeGreaterThan(0);
      expect(imports.every((j) => j.kind === "import_file")).toBe(true);
      const exports = await service.listJobViews(100, service.parseJobKindFilter("export_all"));
      expect(exports.length).toBeGreaterThan(0);
      expect(exports.every((j) => j.kind === "export_all")).toBe(true);
      expect(new Set((await service.listJobViews(100)).map((j) => j.kind)).size).toBeGreaterThan(1);
      expect(service.parseJobKindFilter(null)).toBeNull();
      expect(service.parseJobKindFilter("")).toBeNull();
      expect(() => service.parseJobKindFilter("everything")).toThrow(/Unknown job kind/);
    });
  });
});

// apps/web/lib/push/settings.db.test.ts
// The push gateway settings against a real database: the key is sealed at rest, registration
// through the real store and the real /.well-known route, the admin card's overview and actions.
// Runs only with PUSH_TEST_DATABASE_URL pointing at a migrated scratch database; it rewrites
// push_gateway_settings. The push gateway is a fake (global fetch replaced).
//
//   PUSH_TEST_DATABASE_URL=postgres://... bun test lib/push/settings.db.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";

const url = process.env.PUSH_TEST_DATABASE_URL;

describe.skipIf(!url)("push gateway settings (database)", () => {
  let pool: import("pg").Pool;
  let settings: typeof import("./settings");
  let config: typeof import("./config");
  let admin: typeof import("./admin");
  let route: typeof import("../../app/.well-known/firstline-push/[token]/route");
  let adminId = "";
  const realFetch = globalThis.fetch;
  const saved: Record<string, string | undefined> = {};
  const ENV = ["TOTP_ENCRYPTION_KEY", "NEXTAUTH_URL", "PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY", "PUSH_GATEWAY_URL", "DEMO_MODE"];

  // The fake gateway. On POST /v1/installs it does what the real one does: fetch this server's
  // /.well-known address, here by calling the route handler itself.
  let issued = 0;
  let wellKnownAnswers: { status: number; body: string }[] = [];
  const gateway = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input));
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (u.pathname === "/v1/installs/challenge") {
      return Response.json({ challenge_id: "ch_db", token: "0123456789abcdef0123456789abcdef", path: "/.well-known/firstline-push/0123456789abcdef0123456789abcdef", expires_in_s: 600 });
    }
    if (u.pathname === "/v1/installs") {
      const res = await route.GET(new Request("http://emr.test/.well-known/firstline-push/0123456789abcdef0123456789abcdef"), {
        params: Promise.resolve({ token: "0123456789abcdef0123456789abcdef" }),
      });
      const body = await res.text();
      wellKnownAnswers.push({ status: res.status, body });
      if (body !== "0123456789abcdef0123456789abcdef") return Response.json({ error: "check_failed", detail: "the answer does not match" }, { status: 422 });
      issued += 1;
      return Response.json({ install_id: "in_db", key: `k-db-issued-${issued}-${"x".repeat(12)}` }, { status: 201 });
    }
    if (u.pathname === "/v1/installs/rotate") {
      issued += 1;
      return Response.json({ key: `k-db-rotated-${issued}-${"y".repeat(12)}` });
    }
    if (u.pathname === "/v1/whoami") {
      return Response.json({ install_id: "in_db" }, { status: headers.Authorization?.startsWith("Bearer k-db-") ? 200 : 401 });
    }
    if (u.pathname === "/health") return Response.json({ status: "ok", apple_key: true });
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  beforeAll(async () => {
    for (const k of ENV) saved[k] = process.env[k];
    process.env.DATABASE_URL = url;
    process.env.TOTP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.NEXTAUTH_URL = "https://emr.example.org";
    process.env.PUSH_GATEWAY_URL = "http://gw.test";
    process.env.PUSH_GATEWAY_ENABLED = "";
    process.env.PUSH_GATEWAY_KEY = "";
    process.env.DEMO_MODE = "";
    settings = await import("./settings");
    config = await import("./config");
    admin = await import("./admin");
    route = await import("../../app/.well-known/firstline-push/[token]/route");
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    const existing = await pool.query("select user_id from admins limit 1");
    if (existing.rows[0]) adminId = existing.rows[0].user_id;
    else {
      const { CLINICIAN } = await import("@firstline/shared/user");
      const u = await pool.query(
        `insert into users (email, first_name, last_name, account_type, authorized)
         values ('push-db-test@example.org', 'Push', 'Test', $1, true)
         on conflict (email) do update set authorized = true returning id`,
        [CLINICIAN],
      );
      adminId = u.rows[0].id;
    }
    globalThis.fetch = gateway;
  });

  beforeEach(async () => {
    await pool.query("delete from push_gateway_settings");
    config.invalidatePushGatewayConfig();
    wellKnownAnswers = [];
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await pool.query("delete from push_gateway_settings");
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the key is sealed at rest: the row isn't the key, and it opens again", async () => {
    const key = `k-db-plain-${randomBytes(6).toString("hex")}`;
    await settings.writePushSettings({ enabled: true, ...settings.sealKey(key) });
    const raw = (await pool.query("select key_encrypted, key_iv, key_tag from push_gateway_settings")).rows[0];
    expect(raw.key_encrypted).not.toBe(key);
    expect(JSON.stringify(raw)).not.toContain(key);
    expect(JSON.stringify(raw)).not.toContain(Buffer.from(key).toString("base64"));
    expect((await settings.loadStoredPushSettings())?.key).toBe(key);
    const c = await config.pushGatewayConfig();
    expect([c.active, c.keySource, c.key]).toEqual([true, "stored", key]);
  });

  test("another TOTP_ENCRYPTION_KEY can't open it: no key, and it says so", async () => {
    await settings.writePushSettings({ enabled: true, ...settings.sealKey("k-db-other") });
    const before = process.env.TOTP_ENCRYPTION_KEY;
    process.env.TOTP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    try {
      const s = await settings.loadStoredPushSettings();
      expect([s?.key, s?.keyUnreadable]).toEqual([null, true]);
    } finally {
      process.env.TOTP_ENCRYPTION_KEY = before;
    }
  });

  test("switching on from the admin card registers: the route answered during the check, then closed", async () => {
    const r = await admin.setPushEnabled(true, adminId);
    expect(r.ok).toBe(true);
    expect(r.message).toBe("Registered with the push gateway.");
    expect(wellKnownAnswers).toEqual([{ status: 200, body: "0123456789abcdef0123456789abcdef" }]);

    const row = (await pool.query("select * from push_gateway_settings")).rows[0];
    expect(row.enabled).toBe(true);
    expect(row.install_id).toBe("in_db");
    expect(row.challenge_token).toBeNull();
    expect(row.key_encrypted).not.toContain("k-db-issued");
    expect(row.updated_by).toBe(adminId);
    expect(row.last_check_ok).toBe(true);

    // The card: registered, a hint only.
    expect(r.overview.registered).toBe(true);
    expect(r.overview.keyHint).toBe("k-…xx");
    expect(JSON.stringify(r.overview)).not.toContain("k-db-issued");

    // The challenge is closed now: the same token is a 404.
    const after = await route.GET(new Request("http://emr.test/x"), {
      params: Promise.resolve({ token: "0123456789abcdef0123456789abcdef" }),
    });
    expect(after.status).toBe(404);
  });

  test("an expired challenge is not answered", async () => {
    const token = "abcdefabcdefabcdefabcdefabcdefab";
    await settings.writePushSettings({ challengeToken: token, challengeExpiresAt: new Date(Date.now() - 1000) });
    const res = await route.GET(new Request("http://emr.test/x"), { params: Promise.resolve({ token }) });
    expect(res.status).toBe(404);
    await settings.writePushSettings({ challengeExpiresAt: new Date(Date.now() + 60_000) });
    const open = await route.GET(new Request("http://emr.test/x"), { params: Promise.resolve({ token }) });
    expect([open.status, await open.text()]).toEqual([200, token]);
  });

  test("New key and Check from the card", async () => {
    await admin.setPushEnabled(true, adminId);
    const firstKey = (await config.pushGatewayConfig()).key;
    const rotated = await admin.runPushAdminAction("rotate");
    expect(rotated.ok).toBe(true);
    config.invalidatePushGatewayConfig();
    const secondKey = (await config.pushGatewayConfig()).key;
    expect(secondKey).not.toBe(firstKey);
    expect(secondKey).toContain("k-db-rotated");
    const checked = await admin.runPushAdminAction("check");
    expect([checked.ok, checked.message]).toEqual([true, "The push gateway accepts this server's key."]);
    expect(checked.overview.lastCheck?.ok).toBe(true);
  });

  test("switching off keeps the key; push stops", async () => {
    await admin.setPushEnabled(true, adminId);
    const off = await admin.setPushEnabled(false, adminId);
    expect([off.overview.enabled, off.overview.registered]).toEqual([false, true]);
    expect((await config.pushGatewayConfig()).active).toBe(false);
  });
});

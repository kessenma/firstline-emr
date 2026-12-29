// Phone builds and the minimum build against a real Postgres and the real routes (PRG10):
// a phone states its build in X-Firstline-App on the sync token refresh and on API calls; the
// build is kept on its session row; a phone below its platform's minimum gets 426 "update
// required" from the refresh and no token; a phone that states nothing is never refused; the
// admin route lists every open phone sign-in of an approved account with the counts.
//
// Routes: POST /api/auth/refresh-powersync, GET /api/user/[id] (any route through the session
// check), GET /api/admin/GET/phone-builds. Bearer session tokens; no cookie session.
//
// Runs only when PHONE_BUILDS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (a throwaway copy: it
// writes session rows and replaces modules for its whole process). Made-up secrets and minimum
// settings for this process only.
import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { seedId } from "@/lib/demo/seed";

const url = process.env.PHONE_BUILDS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("phone builds, on a scratch database with the real routes", () => {
  let pool: Pool;
  const ENV = [
    "JWT_SECRET",
    "NEXTAUTH_SECRET",
    "PHONE_MIN_BUILD_IOS",
    "PHONE_MIN_BUILD_ANDROID",
    "APP_STORE_URL",
    "PLAY_STORE_URL",
    "DEMO_MODE",
  ] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const huda = seedId("users", "huda");
  const amira = seedId("users", "amira");
  const tom = seedId("users", "tom"); // not approved: never listed

  let refresh: (token: string, app?: string) => Promise<Response>;
  let ownAccount: (token: string, app?: string) => Promise<Response>;
  let phoneBuilds: (token: string) => Promise<Response>;
  let tokenFor: (userId: string) => Promise<{ token: string; sid: string }>;
  let forget: () => void;
  const row = async (sid: string) =>
    (await pool.query("select app_platform, app_version, app_build from staff_sessions where id = $1", [sid])).rows[0];

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-phone-builds-test-0123456789";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-phone-builds-test";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 2 });
    await pool.query("delete from staff_sessions where user_id = any($1::uuid[])", [[huda, amira, tom]]);

    const { NextRequest } = await import("next/server");
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    forget = (await import("./phoneBuilds"))._forgetPhoneBuildsWritten;
    const refreshRoute = await import("@/app/api/auth/refresh-powersync/route");
    const userRoute = await import("@/app/api/user/[id]/route");
    const buildsRoute = await import("@/app/api/admin/GET/phone-builds/route");

    tokenFor = async (userId) => {
      const [u] = (await pool.query("select email, token_version from users where id = $1", [userId])).rows;
      const sid = await startedSessionId(userId);
      const token = signSessionToken({ id: userId, email: u.email, sessionId: sid } as never, u.token_version);
      return { token, sid };
    };
    const headers = (token: string, app?: string) => ({
      authorization: `Bearer ${token}`,
      ...(app === undefined ? {} : { "x-firstline-app": app }),
    });
    refresh = (token, app) =>
      refreshRoute.POST(
        new NextRequest("http://localhost/api/auth/refresh-powersync", { method: "POST", headers: headers(token, app) }),
      );
    ownAccount = (token, app) =>
      userRoute.GET(new NextRequest(`http://localhost/api/user/${huda}`, { headers: headers(token, app) }), {
        params: Promise.resolve({ id: huda }),
      } as never);
    phoneBuilds = (token) =>
      buildsRoute.GET(new NextRequest("http://localhost/api/admin/GET/phone-builds", { headers: headers(token) }));
  });

  afterEach(() => {
    delete process.env.PHONE_MIN_BUILD_IOS;
    delete process.env.PHONE_MIN_BUILD_ANDROID;
    delete process.env.APP_STORE_URL;
    delete process.env.PLAY_STORE_URL;
    forget();
  });

  afterAll(async () => {
    for (const name of ENV) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    await pool?.query("delete from staff_sessions where user_id = any($1::uuid[])", [[huda, amira, tom]]);
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("no minimum: the refresh answers as before and keeps the stated build on the phone's row", async () => {
    const { token, sid } = await tokenFor(huda);
    const res = await refresh(token, "ios/1.0.142 (143)");
    expect(res.status).toBe(200);
    expect(Object.keys(await res.json())).toEqual(["success", "powerSyncToken"]);
    expect(await row(sid)).toEqual({ app_platform: "ios", app_version: "1.0.142", app_build: 143 });
  });

  test("a phone that states nothing, or something malformed, keeps an empty row and is never refused", async () => {
    process.env.PHONE_MIN_BUILD_IOS = "10000";
    process.env.PHONE_MIN_BUILD_ANDROID = "10000";
    const { token, sid } = await tokenFor(huda);
    expect((await refresh(token)).status).toBe(200);
    expect((await refresh(token, "ios/1.0 (abc)")).status).toBe(200);
    expect((await refresh(token, "web/1.0.142 (143)")).status).toBe(200);
    expect(await row(sid)).toEqual({ app_platform: null, app_version: null, app_build: null });
  });

  test("below its platform's minimum: 426 update required with the store link; the build is still kept", async () => {
    process.env.PHONE_MIN_BUILD_IOS = "150";
    const { token, sid } = await tokenFor(huda);
    const res = await refresh(token, "ios/1.0.142 (143)");
    expect(res.status).toBe(426);
    expect(await res.json()).toEqual({
      success: false,
      error: "Update Firstline to keep syncing.",
      code: "UPDATE_REQUIRED",
      platform: "ios",
      minimumBuild: 150,
      updateUrl: "https://firstline.care/download/",
    });
    expect((await row(sid)).app_build).toBe(143);
    // The server's own store link when it has one (https only).
    process.env.APP_STORE_URL = "https://apps.example.org/firstline";
    expect((await (await refresh(token, "ios/1.0.142 (143)")).json()).updateUrl).toBe("https://apps.example.org/firstline");
    process.env.APP_STORE_URL = "http://apps.example.org/firstline";
    expect((await (await refresh(token, "ios/1.0.142 (143)")).json()).updateUrl).toBe("https://firstline.care/download/");
    // At the minimum, or on the other platform with no minimum of its own: a token.
    expect((await refresh(token, "ios/1.0.149 (150)")).status).toBe(200);
    expect((await row(sid)).app_build).toBe(150);
    expect((await refresh(token, "android/1.0 (3)")).status).toBe(200);
    expect(await row(sid)).toEqual({ app_platform: "android", app_version: "1.0", app_build: 3 });
  });

  test("a refused session is refused as before: nothing is written", async () => {
    const { token, sid } = await tokenFor(huda);
    await pool.query("update staff_sessions set ended_at = now(), end_reason = 'signed_out' where id = $1", [sid]);
    expect((await refresh(token, "ios/1.0.142 (143)")).status).toBe(401);
    expect((await row(sid)).app_build).toBeNull();
  });

  test("API calls through the session check keep the build too, once per change", async () => {
    const { token, sid } = await tokenFor(huda);
    expect((await ownAccount(token, "ios/1.0.143 (144)")).status).toBe(200);
    // Not awaited by the route: give it a moment.
    for (let i = 0; i < 20 && (await row(sid)).app_build === null; i++) await Bun.sleep(25);
    expect(await row(sid)).toEqual({ app_platform: "ios", app_version: "1.0.143", app_build: 144 });
    const { notePhoneApp } = await import("./phoneBuilds");
    expect(await notePhoneApp(sid, "ios/1.0.143 (144)")).toBe(false);
    expect(await notePhoneApp(sid, "ios/1.0.144 (145)")).toBe(true);
    // A web session row is never written.
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const web = await startedSessionId(huda, "web");
    expect(await notePhoneApp(web, "ios/1.0.144 (145)")).toBe(false);
  });

  test("the admin list: open phone sign-ins of approved accounts, builds, statuses and counts", async () => {
    await pool.query("delete from staff_sessions where user_id = any($1::uuid[])", [[huda, amira, tom]]);
    process.env.PHONE_MIN_BUILD_IOS = "150";
    const current = await tokenFor(huda);
    await refresh(current.token, "ios/1.0.149 (150)");
    const old = await tokenFor(huda);
    await refresh(old.token, "ios/1.0.142 (143)");
    const unknown = await tokenFor(huda); // a build from before the header
    await refresh(unknown.token);
    const ended = await tokenFor(huda);
    await refresh(ended.token, "ios/1.0.100 (101)");
    await pool.query("update staff_sessions set ended_at = now(), end_reason = 'signed_out' where id = $1", [ended.sid]);
    const pending = await tokenFor(tom);
    await pool.query("update staff_sessions set app_platform = 'ios', app_version = '1.0.1', app_build = 2 where id = $1", [pending.sid]);

    const admin = await tokenFor(amira);
    const res = await phoneBuilds(admin.token);
    expect(res.status).toBe(200);
    const report = await res.json();
    expect(report.minimums).toEqual({ ios: 150, android: null });
    const hudas = report.rows.filter((r: { userId: string }) => r.userId === huda);
    expect(hudas.map((r: { label: string; status: string }) => [r.label, r.status]).sort()).toEqual(
      [
        ["1.0.142 (143)", "below_minimum"],
        ["1.0.149 (150)", "ok"],
        ["unknown (older than 1.0.142)", "unknown"],
      ].sort(),
    );
    expect(report.rows.some((r: { userId: string }) => r.userId === tom)).toBe(false);
    // The admin's own phone sign-in (no header): unknown too.
    expect(report.counts).toEqual({ phones: 4, belowMinimum: 1, unknown: 2 });
    expect(Object.keys(report.rows[0]).sort()).toEqual(
      ["build", "email", "label", "lastSeenAt", "name", "platform", "status", "userId", "version"].sort(),
    );

    // Not an admin: refused.
    expect((await phoneBuilds(current.token)).status).toBe(403);
    expect((await phoneBuilds("not-a-token")).status).toBe(401);
  });
});

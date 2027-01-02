// The data shape number against a real Postgres and the real routes
// (docs/features/specialties-and-demo-entry, "Old apps: a clean break"): a phone signs in,
// calls the kinds of route a phone calls, refreshes its sync token; with the server's number
// at 1 everything answers as it did, with or without a number in the sign-in body; with a
// stand-in of 2 the same token opens nothing, the sign-in says why, and an app that states 2
// carries on.
//
// Routes: POST /api/auth/mobile-login, GET /api/user/[id], POST /api/auth/refresh-powersync,
// GET /api/user/check-authorization, GET /api/patient, GET /api/auth/webauthn/passkeys,
// POST /api/patient/[id]/upload-photo, GET /api/org/profile, POST /api/demo/session. Real
// session checks (Bearer tokens); no cookie session.
//
// Runs only when DATA_SHAPE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It gives one seeded
// account a made-up password and enters the demo: a throwaway copy only, and one of its own (it
// replaces modules for its whole process and ends the app's connection pool). It sets DEMO_MODE
// and made-up token secrets for this process only.
import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Pool } from "pg";
import { seedId } from "./demo/seed";

const url = process.env.DATA_SHAPE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const TOO_OLD = { error: "This app is too old for this server. Update the app.", code: "APP_TOO_OLD" };

describe.skipIf(!url)("the data shape number, on a scratch database with the real routes", () => {
  let pool: Pool;
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET", "REQUIRE_2FA_LOGIN", "SKIP_2FA_IN_DEV"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const huda = seedId("users", "huda");
  const EMAIL = "huda@demo.firstline.local";
  const PASSWORD = "made-up-password-for-the-data-shape-test";

  let force: (shape: number | null) => void;
  let junk: unknown[];
  let clearDemoCache: () => void;
  let signIn: (extra?: Record<string, unknown>) => Promise<Response>;
  let enterDemo: (body: Record<string, unknown>) => Promise<Response>;
  let profile: () => Promise<Record<string, unknown>>;
  /** Every kind of call a signed-in phone makes, as [what, call]. */
  let calls: Array<[string, (token: string) => Promise<Response>]>;
  let patientId = "";

  const numberIn = (token: string) => (jwt.decode(token) as { ds?: unknown }).ds;
  const stated = (values: unknown[]) => [{}, ...values.map((dataShape) => ({ dataShape }))];
  /** The status of every call with this token, by name. */
  const statuses = async (token: string) => {
    const out: Record<string, number> = {};
    for (const [what, call] of calls) out[what] = (await call(token)).status;
    return out;
  };

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-data-shape-test-0123456789";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-data-shape-test";
    process.env.REQUIRE_2FA_LOGIN = "false";
    process.env.SKIP_2FA_IN_DEV = "false";
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 2 });
    const [account] = (await pool.query("select email from users where id = $1", [huda])).rows;
    expect(account.email).toBe(EMAIL);
    await pool.query("update users set password = $2 where id = $1", [huda, await bcrypt.hash(PASSWORD, 4)]);
    patientId = (await pool.query("select id from patients where demo_space is null order by id limit 1")).rows[0].id;

    force = (await import("./dataShape")).forceServerDataShapeForTests;
    junk = (await import("./testing/dataShapeValues")).NOT_A_DATA_SHAPE;
    clearDemoCache = (await import("./demo/config")).clearDemoCache;

    const { NextRequest } = await import("next/server");
    const json = { "content-type": "application/json" };
    const withToken = (token: string) => ({ authorization: `Bearer ${token}` });
    const loginRoute = await import("@/app/api/auth/mobile-login/route");
    const userRoute = await import("@/app/api/user/[id]/route");
    const refreshRoute = await import("@/app/api/auth/refresh-powersync/route");
    const approvalRoute = await import("@/app/api/user/check-authorization/route");
    const patientsRoute = await import("@/app/api/patient/route");
    const passkeysRoute = await import("@/app/api/auth/webauthn/passkeys/route");
    const photoRoute = await import("@/app/api/patient/[id]/upload-photo/route");
    const profileRoute = await import("@/app/api/org/profile/route");
    const demoRoute = await import("@/app/api/demo/session/route");

    signIn = (extra = {}) =>
      loginRoute.POST(
        new NextRequest("http://localhost/api/auth/mobile-login", {
          method: "POST",
          headers: json,
          body: JSON.stringify({ email: EMAIL, password: PASSWORD, ...extra }),
        }),
      );
    enterDemo = (body) =>
      demoRoute.POST(
        new NextRequest("http://localhost/api/demo/session", {
          method: "POST",
          headers: { ...json, "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250) + 1}` },
          body: JSON.stringify(body),
        }),
      );
    profile = async () => (await profileRoute.GET()).json();
    calls = [
      ["own account", (t) => userRoute.GET(new NextRequest(`http://localhost/api/user/${huda}`, { headers: withToken(t) }))],
      [
        "sync token refresh",
        (t) => refreshRoute.POST(new NextRequest("http://localhost/api/auth/refresh-powersync", { method: "POST", headers: withToken(t) })),
      ],
      [
        "approval check",
        (t) => approvalRoute.GET(new NextRequest("http://localhost/api/user/check-authorization", { headers: withToken(t) })),
      ],
      ["patient list", (t) => patientsRoute.GET(new NextRequest("http://localhost/api/patient", { headers: withToken(t) }))],
      ["own passkeys", (t) => passkeysRoute.GET(new NextRequest("http://localhost/api/auth/webauthn/passkeys", { headers: withToken(t) }))],
      [
        // An upload with no file in it: refused for that (400) once the session is accepted.
        "photo upload",
        (t) =>
          photoRoute.POST(
            new NextRequest(`http://localhost/api/patient/${patientId}/upload-photo`, {
              method: "POST",
              headers: withToken(t),
              body: new FormData(),
            }),
          ),
      ],
    ];
  });

  afterEach(() => {
    force(null);
    delete process.env.DEMO_MODE;
    clearDemoCache();
  });

  afterAll(async () => {
    for (const name of ENV) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  const ACCEPTED = {
    "own account": 200,
    "sync token refresh": 200,
    "approval check": 200,
    "patient list": 200,
    "own passkeys": 200,
    "photo upload": 400,
  };
  const REFUSED = {
    "own account": 401,
    "sync token refresh": 401,
    "approval check": 401,
    "patient list": 401,
    "own passkeys": 401,
    "photo upload": 401,
  };

  test("server at 1: a sign-in with no number, with 1, with 2 or with something that is no number works, and so does its token", async () => {
    for (const extra of stated([1, 2, ...junk])) {
      const res = await signIn(extra);
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(Object.keys(body)).toEqual(["success", "authToken", "powerSyncToken", "token", "user"]);
      expect(numberIn(body.authToken)).toBe(1);
      expect(typeof body.powerSyncToken).toBe("string");
    }
    const { authToken } = await (await signIn()).json();
    expect(await statuses(authToken)).toEqual(ACCEPTED);
  });

  test("server at 1: a token as the release before signed it (no number in it) is accepted everywhere", async () => {
    const [{ token_version }] = (await pool.query("select token_version from users where id = $1", [huda])).rows;
    // Every session token names an open staff session (lib/sessions/): this one names a real row.
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const sid = await startedSessionId(huda);
    const fromBefore = jwt.sign(
      { id: huda, email: EMAIL, accountType: "Triage", isAdmin: false, doctorSpecialty: [], purpose: "api_session", tv: token_version, sid },
      process.env.JWT_SECRET!,
      { algorithm: "HS256", expiresIn: "30d" },
    );
    expect(numberIn(fromBefore)).toBeUndefined();
    expect(await statuses(fromBefore)).toEqual(ACCEPTED);
  });

  test("with a stand-in of 2: the token from before opens nothing, and the account route says why", async () => {
    const { authToken } = await (await signIn()).json();
    expect(await statuses(authToken)).toEqual(ACCEPTED);
    force(2);
    expect(await statuses(authToken)).toEqual(REFUSED);
    const [, ownAccount] = calls[0];
    expect(await (await ownAccount(authToken)).json()).toEqual({ error: "Unauthorized", code: "APP_TOO_OLD" });
    // A token that was never good is still told what it was told.
    expect(await (await ownAccount("not-a-token")).json()).toEqual({ error: "Unauthorized", code: "SESSION_EXPIRED" });
    // Nothing was written for the refusals, and the number goes back: the same token works again.
    force(null);
    expect(await statuses(authToken)).toEqual(ACCEPTED);
  });

  test("with a stand-in of 2: signing in without a number, with 1 or with junk answers 426; with 2 it works and the token is accepted", async () => {
    force(2);
    for (const extra of stated([1, ...junk])) {
      const res = await signIn(extra);
      expect(res.status).toBe(426);
      expect(await res.json()).toEqual(TOO_OLD);
    }
    const res = await signIn({ dataShape: 2 });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(numberIn(body.authToken)).toBe(2);
    expect(await statuses(body.authToken)).toEqual(ACCEPTED);
    // The last sign-in was the only one recorded as one.
    expect(Object.keys(body)).toEqual(["success", "authToken", "powerSyncToken", "token", "user"]);
  });

  test("the public profile gains the server's number and its version as its last fields, and nothing else", async () => {
    const { getOrgProfile, toPublicProfile } = await import("@/lib/org/profile");
    const { getStaffDocumentVersionIds } = await import("@/lib/org/legal");
    const { profileSwitches } = await import("@/lib/modules");
    const { specialtyFieldsProfileField } = await import("@/lib/specialties/offered");
    const { surgeryClearanceProfileField } = await import("@/lib/org/surgeryClearance");
    const { serverVersion } = await import("@/lib/server-config/serverVersion");
    const { patientDraftProfileField } = await import("@/lib/patientDraftLanguages");
    const { uiLanguagesProfileField } = await import("@/lib/i18n/offered");
    const org = await getOrgProfile();
    const switches = await profileSwitches();
    // Organization modules (docs/features/org-modules) add `modules`, `specialtyFields` and
    // `missionWord` after `betaFeatures`; the shape number and version still come last.
    const asBefore = {
      ...toPublicProfile(org, await getStaffDocumentVersionIds()),
      betaFeatures: switches.betaFeatures,
      modules: switches.modules,
      ...(await specialtyFieldsProfileField()),
      missionWord: org.work.missionWord,
      ...(await surgeryClearanceProfileField(switches.modules)),
      // Languages (docs/features/languages): the draft patient languages and the languages
      // offered to staff, when there are any.
      ...patientDraftProfileField(),
      ...uiLanguagesProfileField(),
    };
    const now = await profile();
    // The version number (docs/features/versions-and-whats-new/plan.md, D12) follows the shape.
    expect(Object.keys(now)).toEqual([...Object.keys(asBefore), "dataShape", "version"]);
    expect(now).toEqual({ ...JSON.parse(JSON.stringify(asBefore)), dataShape: 1, version: serverVersion() });
    force(2);
    expect((await profile()).dataShape).toBe(2);
  });

  test("the demo entry: at 1 nobody is refused; with a stand-in of 2 an app without the number gets 426 with the code", async () => {
    process.env.DEMO_MODE = "true";
    clearDemoCache();
    const first = await enterDemo({ role: "admin" });
    const entered = await first.json();
    expect(first.status).toBe(200);
    expect(Object.keys(entered)).toEqual(["success", "authToken", "powerSyncToken", "token", "user", "visitor"]);
    expect(numberIn(entered.authToken)).toBe(1);
    const again = { role: "admin", visitor: entered.visitor };
    for (const extra of stated([1, 2, ...junk])) {
      const res = await enterDemo({ ...again, ...extra });
      expect(res.status).toBe(200);
      expect((await res.json()).user.id).toBe(entered.user.id);
    }
    // On a demo the profile says the number too, after the demo's own field, then the version.
    expect(Object.keys(await profile()).slice(-3)).toEqual(["demo", "dataShape", "version"]);

    force(2);
    for (const extra of stated([1, ...junk])) {
      const res = await enterDemo({ ...again, ...extra });
      expect(res.status).toBe(426);
      expect(await res.json()).toEqual(TOO_OLD);
    }
    const res = await enterDemo({ ...again, dataShape: 2 });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.user.id).toBe(entered.user.id);
    expect(numberIn(body.authToken)).toBe(2);
  });
});

// apps/web/lib/demo/proxyGate.test.ts
//
// The demo policy where every request passes: proxy.ts
// (docs/features/demo-mode-plan.md, D5). Run here with the marker lookup
// passed in, so no database is needed. The same is checked for real, on a
// production build, in docs/features/demo-mode-testing.md.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { join } from "path";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { isDemoBlocked } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { config, proxy } from "../../proxy";
import { CLINICIAN } from "@firstline/shared/user";

const ORIGIN = "http://demo.test";
let saved: Record<string, string | undefined> = {};
let lookups = 0;

function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  lookups = 0;
  setDemoMarkerLookupForTests(
    async () => {
      lookups += 1;
      return marker;
    },
    () => {},
  );
}

const send = (method: string, path: string) =>
  proxy(new NextRequest(`${ORIGIN}${path}`, { method }));

/** NextResponse.next() marks itself with this header; a 403 written here doesn't. */
const passedOn = (response: Response) => response.headers.get("x-middleware-next") === "1";

beforeEach(() => {
  saved = { DEMO_MODE: process.env.DEMO_MODE, NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET };
  process.env.NEXTAUTH_SECRET = "a-made-up-test-secret";
});
afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  setDemoMarkerLookupForTests(null);
});

describe("proxy on a demo", () => {
  beforeEach(() => server("true", true));

  test("a blocked request is answered here with the contract's 403", async () => {
    for (const [method, path] of [
      ["POST", "/api/admin/POST/create-user"],
      ["POST", "/api/admin/POST/admin-mgmt-add"],
      ["POST", "/api/admin/POST/backups/restore"],
      ["GET", "/api/admin/GET/server-setup"],
      ["POST", "/api/patient/abc/upload-photo"],
      ["POST", "/api/auth/signup"],
      ["POST", "/api/auth/forgot-password/reset-password"],
      ["POST", "/api/auth/totp/setup"],
      ["POST", "/api/auth/webauthn/register/options"],
      // Public routes are checked before the proxy waves them through.
      ["POST", "/api/upload-license"],
      ["POST", "/api/video-call/capture"],
      // An admin write nobody has classified.
      ["DELETE", "/api/admin/something-new/abc"],
      // An address that ends like an image still gets checked.
      ["DELETE", "/api/admin/push-devices/abc.png"],
    ] as const) {
      const response = await send(method, path);
      const label = `${method} ${path}`;
      expect(`${label}: ${response.status}`).toBe(`${label}: 403`);
      expect(isDemoBlocked(response.status, await response.json())).toBe(true);
      expect(passedOn(response)).toBe(false);
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  test("registering a push device is answered as done without reaching the route", async () => {
    const response = await send("POST", "/api/user/device-token");
    expect(response.status).toBe(200);
    expect(passedOn(response)).toBe(false);
    expect((await response.json()).success).toBe(true);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  test("everything else goes on to its route, marked noindex", async () => {
    for (const [method, path] of [
      ["POST", "/api/patient"],
      ["GET", "/api/admin/GET/new-users"],
      ["POST", "/api/admin/POST/approve-users"],
      ["POST", "/api/admin/POST/deny-users"],
      ["POST", "/api/feedback"],
      ["POST", "/api/auth/mobile-login"],
      ["POST", "/api/auth/callback/credentials"],
      ["POST", "/api/auth/callback/demo"],
      ["POST", "/api/demo/session"],
      ["POST", "/api/demo/visitor"],
      ["POST", "/api/demo/me"],
      ["POST", "/api/demo/setup"],
      ["POST", "/api/demo/sample-intake"],
      ["GET", "/api/demo/patients/add"],
      ["POST", "/api/demo/patients/add"],
      ["POST", "/api/demo/leave"],
      ["POST", "/api/demo/reset"],
      ["GET", "/api/org/profile"],
      ["GET", "/auth/login"],
    ] as const) {
      const response = await send(method, path);
      const label = `${method} ${path}`;
      expect(`${label}: ${passedOn(response)}`).toBe(`${label}: true`);
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  test("a blocked request stays blocked whatever kind of account the visitor entered as", async () => {
    // A real session cookie, signed as the sign-in signs it, for a Doctor who is not an admin
    // and then for an admin: the policy is asked before anyone's session is read, so the
    // answers are the same as without one.
    const cookieFor = async (rights: { accountType: string; isAdmin: boolean }) =>
      `next-auth.session-token=${await encode({
        secret: process.env.NEXTAUTH_SECRET!,
        token: { sub: "a-made-up-account", id: "a-made-up-account", ...rights },
      })}`;
    const doctor = await cookieFor({ accountType: CLINICIAN, isAdmin: false });
    const admin = await cookieFor({ accountType: "Triage", isAdmin: true });
    // The entry's other kinds: a clinician with admin rights, triage without.
    const doctorAdmin = await cookieFor({ accountType: CLINICIAN, isAdmin: true });
    const triage = await cookieFor({ accountType: "Triage", isAdmin: false });
    const sendAs = (cookie: string, method: string, path: string) =>
      proxy(new NextRequest(`${ORIGIN}${path}`, { method, headers: { cookie } }));

    for (const [method, path] of [
      ["POST", "/api/admin/POST/beta-features"],
      ["POST", "/api/admin/POST/admin-mgmt-add"],
      ["POST", "/api/admin/POST/create-user"],
      ["POST", "/api/admin/POST/org-profile"],
      ["GET", "/api/admin/GET/server-setup"],
      ["GET", "/api/admin/GET/backups"],
      ["POST", "/api/anesthesia/clearance-setting"],
      ["POST", "/api/anesthesia/drug-list"],
      ["POST", "/api/anesthesia/templates"],
      ["POST", "/api/user/change-password"],
      ["POST", "/api/auth/totp/setup"],
      ["POST", "/api/patient/abc/upload-photo"],
      ["POST", "/api/staff-bot/link-token"],
      ["POST", "/api/admin/POST/admin-mgmt-remove"],
      ["POST", "/api/admin/POST/deny-existing-users"],
      ["POST", "/api/admin/POST/sign-out-phones"],
      ["POST", "/api/admin/POST/privacy-settings"],
      ["POST", "/api/admin/POST/backups/restore"],
      ["POST", "/api/auth/signup"],
      ["DELETE", "/api/admin/something-new/abc"],
    ] as const) {
      const label = `${method} ${path}`;
      for (const cookie of [doctor, admin, doctorAdmin, triage]) {
        const response = await sendAs(cookie, method, path);
        expect(`${label}: ${response.status}`).toBe(`${label}: 403`);
        expect(isDemoBlocked(response.status, await response.json())).toBe(true);
        expect(passedOn(response)).toBe(false);
      }
    }

    // The cookie is a session the proxy accepts: a signed-in page opens with it...
    expect(passedOn(await sendAs(doctor, "GET", "/patient-dashboard"))).toBe(true);
    // ...the doctor's part of the anesthesia record goes on to its route...
    expect(passedOn(await sendAs(doctor, "POST", "/api/anesthesia/assessments"))).toBe(true);
    // ...and the admin pages turn a doctor away where they let an admin in.
    const adminPage = await sendAs(doctor, "GET", "/admin");
    expect(adminPage.status).toBe(307);
    expect(adminPage.headers.get("location")).toBe(`${ORIGIN}/`);
    expect(passedOn(await sendAs(admin, "GET", "/admin"))).toBe(true);
  });

  test("a redirect to sign-in is marked noindex too", async () => {
    const response = await send("GET", "/patient-dashboard");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/auth/login`);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

describe("proxy on a server that isn't a demo", () => {
  const cases = [
    ["POST", "/api/admin/POST/create-user"],
    ["POST", "/api/auth/signup"],
    ["POST", "/api/user/device-token"],
    ["POST", "/api/patient/abc/upload-photo"],
    ["GET", "/api/admin/GET/server-setup"],
    ["GET", "/auth/login"],
  ] as const;

  test("without the switch: nothing is blocked, no header, and the marker is never looked up", async () => {
    server(undefined, true);
    for (const [method, path] of cases) {
      const response = await send(method, path);
      const label = `${method} ${path}`;
      expect(`${label}: ${passedOn(response)}`).toBe(`${label}: true`);
      expect(response.headers.get("x-robots-tag")).toBeNull();
    }
    const redirect = await send("GET", "/patient-dashboard");
    expect(redirect.status).toBe(307);
    expect(redirect.headers.get("x-robots-tag")).toBeNull();
    expect(lookups).toBe(0);
  });

  test("any value but the word true is off", async () => {
    for (const mode of ["", "false", "1", "TRUE", "yes"]) {
      server(mode, true);
      const response = await send("POST", "/api/admin/POST/create-user");
      expect(`${mode}: ${passedOn(response)}`).toBe(`${mode}: true`);
      expect(response.headers.get("x-robots-tag")).toBeNull();
      expect(lookups).toBe(0);
    }
  });

  test("the switch without the marker: nothing is blocked and no header", async () => {
    server("true", false);
    for (const [method, path] of cases) {
      const response = await send(method, path);
      const label = `${method} ${path}`;
      expect(`${label}: ${passedOn(response)}`).toBe(`${label}: true`);
      expect(response.headers.get("x-robots-tag")).toBeNull();
    }
    // Asked once, then remembered.
    expect(lookups).toBe(1);
  });
});

/**
 * `config.matcher` compiled by Next's own code, in a child process (loading
 * Next's build code into the test run breaks later proxy tests).
 */
function compiledMatcher(): RegExp[] {
  const code =
    'const { getMiddlewareMatchers } = require("next/dist/build/analysis/get-page-static-info");' +
    "console.log(JSON.stringify(getMiddlewareMatchers(JSON.parse(process.env.MATCHER), {}).map((m) => m.regexp)));";
  const run = spawnSync(process.execPath, ["-e", code], {
    cwd: join(import.meta.dir, "..", ".."),
    env: { ...process.env, MATCHER: JSON.stringify(config.matcher) },
    encoding: "utf8",
  });
  if (run.status !== 0) throw new Error(run.stderr);
  return (JSON.parse(run.stdout) as string[]).map((r) => new RegExp(r));
}

describe("where the proxy runs", () => {
  const matchers = compiledMatcher();
  const runs = (path: string) => matchers.some((m) => m.test(path));

  test("on every API address, whatever it ends in", () => {
    for (const path of [
      "/api",
      "/api/admin/POST/create-user",
      "/api/admin/push-devices/abc.png",
      "/api/admin/something-new/abc.json",
      "/api/user/device-token",
      "/api/feedback/x1",
    ]) {
      expect(`${path}: ${runs(path)}`).toBe(`${path}: true`);
    }
  });

  test("except the upload routes, which ask the policy themselves (uploadGate.test.ts)", () => {
    for (const path of ["/api/feedback", "/api/admin/POST/backups/upload", "/api/patient/abc/upload-photo"]) {
      expect(`${path}: ${runs(path)}`).toBe(`${path}: false`);
    }
  });
});

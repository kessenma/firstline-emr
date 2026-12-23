// apps/web/app/api/portal/portalCallerChecks.test.ts
//
// Who may call the portal's routes (docs/features/patient-portal/contract.md → Patient portal
// API, Bot ↔ web, Session cookie). Source scan, like lib/portal/portalBoundary.test.ts:
//
//   1. Every route under app/api/portal/ calls requirePortalSession, except the sign-in routes
//      listed below with their reasons (there is no session yet when they run).
//   2. No route under app/api/portal/ reads the staff session: no verifySessionFromRequest,
//      getServerSession, next-auth, lib/dal or lib/auth, and no Authorization header.
//   3. Every route under app/api/portal-bot/ calls validateApiKey and reads no session of any
//      kind (portal or staff), and no cookie.
//   4. Only lib/portal/session/cookie.ts names the portal cookies: staff code never reads them.
//   5. The exception list isn't stale.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..", "..", "..");

/** Sign-in routes: they make the session, so they can't require one. */
const SIGN_IN_ROUTES: Record<string, string> = {
  "app/api/portal/sign-in/link/route.ts": "swaps a one-time link from the bot for a session",
  "app/api/portal/sign-in/pairing/route.ts": "starts a pairing on a device that isn't signed in",
  "app/api/portal/sign-in/pairing/[id]/route.ts": "the waiting browser polls with its pairing secret",
};

const STAFF_SESSION =
  /\b(?:verifySessionFromRequest|getServerSession|verifySession|getToken)\b|from\s*["'](?:next-auth[^"']*|@\/lib\/dal|@\/lib\/auth)["']|next-auth\.session-token/i;
/** A Bearer token: portal code never reads one (the bot routes read it through validateApiKey). */
const AUTH_HEADER = /["']authorization["']/i;
const PORTAL_SESSION = /\b(?:requirePortalSession|portalSessionFromCookies|checkPortalSession|readSessionToken\w*|peekPortalSession)\b/;
const ANY_COOKIE = /\bcookies\s*\(|\.cookies\b/;

const read = (file: string) => readFileSync(join(webRoot, file), "utf8");
/** Code without comments, so a sentence about a helper is not a use of it. */
const code = (file: string) =>
  read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const routes = (dir: string) =>
  [...new Glob(`${dir}/**/route.{ts,tsx}`).scanSync({ cwd: webRoot })].sort();

const portalRoutes = routes("app/api/portal");
const botRoutes = routes("app/api/portal-bot");

test("the walk finds the Phase 2 routes", () => {
  for (const file of [
    "app/api/portal/session/route.ts",
    "app/api/portal/sign-out/route.ts",
    ...Object.keys(SIGN_IN_ROUTES),
  ]) {
    expect(portalRoutes).toContain(file);
  }
  for (const file of [
    "app/api/portal-bot/link/route.ts",
    "app/api/portal-bot/pairing/claim/route.ts",
    "app/api/portal-bot/callback/route.ts",
  ]) {
    expect(botRoutes).toContain(file);
  }
});

test("every portal route calls requirePortalSession (sign-in routes excepted)", () => {
  const missing = portalRoutes.filter((f) => !SIGN_IN_ROUTES[f] && !/\brequirePortalSession\s*\(/.test(code(f)));
  expect(missing).toEqual([]);
});

test("no portal route reads the staff session or a Bearer token", () => {
  const offenders = portalRoutes.filter((f) => STAFF_SESSION.test(code(f)) || AUTH_HEADER.test(code(f)));
  expect(offenders).toEqual([]);
});

test("the portal session code never reads the staff session or a Bearer token", () => {
  const files = [...new Glob("lib/portal/session/**/*.ts").scanSync({ cwd: webRoot })].filter(
    (f) => !/\.test\.ts$/.test(f),
  );
  expect(files.length).toBeGreaterThan(5);
  expect(files.filter((f) => STAFF_SESSION.test(code(f)) || AUTH_HEADER.test(code(f)))).toEqual([]);
});

test("every bot route calls validateApiKey and reads no session or cookie", () => {
  expect(botRoutes.filter((f) => !/\bvalidateApiKey\s*\(/.test(code(f)))).toEqual([]);
  expect(botRoutes.filter((f) => STAFF_SESSION.test(code(f)))).toEqual([]);
  expect(botRoutes.filter((f) => PORTAL_SESSION.test(code(f)))).toEqual([]);
  expect(botRoutes.filter((f) => ANY_COOKIE.test(code(f)))).toEqual([]);
});

test("only lib/portal/session/cookie.ts names the portal cookies", () => {
  const patterns = ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "utils/**/*.{ts,tsx}", "*.ts"];
  const files = patterns.flatMap((p) => [...new Glob(p).scanSync({ cwd: webRoot })]);
  const naming = files
    .filter((f) => !f.includes("node_modules/") && !/\.test\.tsx?$/.test(f))
    .filter((f) => /["'`](?:__Host-)?fl_portal(?:_pair)?["'`]/.test(code(f)));
  expect(naming).toEqual(["lib/portal/session/cookie.ts"]);
});

test("the sign-in exceptions are real and still need to be exceptions", () => {
  for (const [file, reason] of Object.entries(SIGN_IN_ROUTES)) {
    expect(reason.length).toBeGreaterThan(0);
    expect(portalRoutes).toContain(file);
    expect(/\brequirePortalSession\s*\(/.test(code(file))).toBe(false);
  }
});

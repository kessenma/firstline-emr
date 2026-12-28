// apps/web/lib/sessions/signers.guard.test.ts
//
// Every place that signs a session token starts a staff session or carries
// one (docs/features/sessions/plan.md, Phase 0), so every token names its row
// in `sid`. The test reads the source: a new caller of signSessionToken, or a
// new call in a listed file that passes no `sessionId`, fails here until it
// starts or carries a session (or is listed below with the reason it signs
// nobody in).
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");

/** Files that sign session tokens for a sign-in, how many calls each, and how each gets its session. */
const SIGNERS: Record<string, { calls: number; how: string }> = {
  "lib/auth.ts": {
    calls: 1,
    how: "starts: createSessionUser, where every web sign-in ends (password, passkey, demo entry)",
  },
  "lib/mobileSession.ts": {
    calls: 1,
    how: "starts: startPhoneSession, for mobile-login, its second step and the phone's demo entry",
  },
  "app/api/user/change-password/route.ts": {
    calls: 2,
    how: "carries the browser's or the phone's own session; starts one for a session from before",
  },
};

/** Files that sign a token without signing anyone in, and why. */
const NO_SIGN_IN: Record<string, string> = {
  "scripts/specialty-answers.ts":
    "a local before/after script: asks a running server as existing accounts, read-only",
  "scripts/specialty-writes.ts":
    "a local before/after script: asks a rehearsal server as existing accounts",
};

/** Callers of the functions that end in signSessionToken, outside their own file. */
const START_PHONE_SESSION_CALLERS = [
  "app/api/auth/mobile-login/route.ts",
  "app/api/auth/mobile-login/verify-2fa/route.ts",
  "app/api/demo/session/route.ts",
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "public" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

const files = sourceFiles(WEB).map((full) => ({ file: relative(WEB, full), text: readFileSync(full, "utf8") }));

/** The argument text of every call of `name(` in `text` (not its definition). */
function callsOf(text: string, name: string): string[] {
  const calls: string[] = [];
  const pattern = new RegExp(`(?<![\\w.])${name}\\(`, "g");
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(Math.max(0, match.index! - 20), match.index!);
    if (/function\s*$/.test(before)) continue;
    let depth = 0;
    let end = match.index! + name.length;
    for (; end < text.length; end++) {
      if (text[end] === "(") depth++;
      else if (text[end] === ")" && --depth === 0) break;
    }
    calls.push(text.slice(match.index! + name.length + 1, end));
  }
  return calls;
}

const callers = (name: string) =>
  files
    .filter((f) => callsOf(f.text, name).length > 0)
    .map((f) => f.file)
    .sort();

describe("every session token names a staff session", () => {
  test("signSessionToken is called only by the files listed here", () => {
    expect(callers("signSessionToken")).toEqual([...Object.keys(SIGNERS), ...Object.keys(NO_SIGN_IN)].sort());
    for (const why of [...Object.values(SIGNERS).map((s) => s.how), ...Object.values(NO_SIGN_IN)]) {
      expect(why.length).toBeGreaterThan(20);
    }
  });

  test.each(Object.entries(SIGNERS))("%s: every call passes a session id, and the file starts sessions", (file, rule) => {
    const text = files.find((f) => f.file === file)!.text;
    const calls = callsOf(text, "signSessionToken");
    expect(calls.length).toBe(rule.calls);
    for (const call of calls) expect(call).toMatch(/\bsessionId:\s*\w/);
    expect(callsOf(text, "startStaffSession").length).toBeGreaterThan(0);
  });

  test("lib/sessionToken.ts signs the id it is given as `sid`, and calls nothing else that signs", () => {
    const text = files.find((f) => f.file === "lib/sessionToken.ts")!.text;
    expect(text).toContain("sid: user.sessionId,");
    expect(callsOf(text, "signSessionToken")).toEqual([]);
  });

  test("the phone's sign-in body is built only through startPhoneSession", () => {
    expect(callers("mobileSessionBody")).toEqual(["lib/mobileSession.ts"]);
    const own = files.find((f) => f.file === "lib/mobileSession.ts")!.text;
    expect(callsOf(own, "mobileSessionBody")).toEqual(["user, sessionId"]);
    expect(callers("startPhoneSession")).toEqual(START_PHONE_SESSION_CALLERS);
  });

  test("the web's sign-in session is started where both providers end, with the request's headers", () => {
    const auth = files.find((f) => f.file === "lib/auth.ts")!.text;
    const start = auth.indexOf("async function createSessionUser(");
    const createSessionUser = auth.slice(start, auth.indexOf("\n}\n", start));
    expect(callsOf(createSessionUser, "startStaffSession")).toHaveLength(1);
    expect(createSessionUser).toContain('kind: "web"');
    expect(callsOf(auth, "startStaffSession")).toHaveLength(1);
    // Both providers hand the sign-in request's headers to it.
    expect(callsOf(auth, "createSessionUser").filter((c) => c.includes("req?.headers"))).toHaveLength(2);
    // The cookie names the session the sign-in started.
    const jwtCallback = auth.slice(auth.indexOf("async jwt("), auth.indexOf("async session("));
    expect(jwtCallback).toContain("sessionId: sessionUser.sessionId,");
  });

  // Plan, Q25: a sign-in whose session row can't be written fails, and signs nothing.
  test("a sign-in without a session row fails: web, every phone route and a password change", () => {
    const text = (file: string) => files.find((f) => f.file === file)!.text;
    const auth = text("lib/auth.ts");
    const start = auth.indexOf("async function createSessionUser(");
    expect(auth.slice(start, auth.indexOf("return {", start))).toContain(
      "if (!sessionId) throw new Error(SESSION_NOT_STARTED);",
    );
    expect(text("lib/mobileSession.ts")).toContain("return sessionId ? mobileSessionBody(user, sessionId) : null;");
    for (const file of START_PHONE_SESSION_CALLERS) {
      const route = text(file);
      expect(callsOf(route, "startPhoneSession")).toHaveLength(1);
      expect(route).toMatch(/const signedIn = await startPhoneSession\(/);
      expect(route).toContain("if (!signedIn) return phoneSessionNotStarted();");
    }
    const change = text("app/api/user/change-password/route.ts");
    const failed = change.indexOf("if (!staffSessionId) return reply(");
    expect(failed).toBeGreaterThan(0);
    // Before the password, the versions or the record are written.
    expect(failed).toBeLessThan(change.indexOf("bcrypt.hash(newPassword"));
  });

  // Phase 1 refuses tokens that name no session: the local scripts start a short row of their
  // own for every account they act as (scripts/scriptSessions.ts) and pass it as `sessionId`.
  test("the local scripts that sign tokens give each one a session of its own", () => {
    for (const file of Object.keys(NO_SIGN_IN)) {
      const text = files.find((f) => f.file === file)!.text;
      expect(callsOf(text, "startScriptSession").length).toBeGreaterThan(0);
      expect(callsOf(text, "endScriptSessions").length).toBeGreaterThan(0);
      for (const call of callsOf(text, "signSessionToken")) expect(call).toMatch(/\bsessionId\b/);
    }
  });
});

// apps/web/lib/demo/seededAccounts.test.ts
//
// Seeded staff stay as seeded on a demo (docs/features/specialties-and-demo-entry, D17): no
// request changes a seeded account's type, specialties or admin rights; a visitor changes only
// their own account. This file keeps every route that writes `users` or `admins` on that rule:
// a route is blocked by the demo policy, or it is named below with what it may write.
//
// The routes' answers against a real database: seededAccounts.db.test.ts.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { setDemoMarkerLookupForTests } from "./config";
import { demoDecision } from "./policy";

const WEB = join(import.meta.dir, "..", "..");

/** The two routes that change an account's type or specialties: each asks before it writes. */
const ON_THE_RULE: Record<string, string> = {
  "app/api/user/[id]/route.ts": "if (gated.length > 0 && (await isSeededAccount(userId))) return demoBlocked();",
  "app/api/admin/profile-update-requests/[requestId]/route.ts":
    'if (action === "approve" && (await isSeededAccount(updateRequest.userId))) return demoBlocked();',
};

/**
 * Routes a demo allows that write `users` and can't touch the type, the specialties or the
 * rights: the columns each sets on `users`, and (where the row is the caller's own) the line
 * that says so.
 */
const WRITES_OTHER_COLUMNS: Record<string, { sets: string[]; own?: string }> = {
  // Missions a person belongs to.
  "app/api/admin/POST/approve-users/route.ts": { sets: ["missions"] },
  "app/api/admin/POST/assign-mission-members/route.ts": { sets: ["missions", "updatedAt"] },
  "app/api/admin/POST/delete-mission/route.ts": { sets: ["missions"] },
  "app/api/admin/POST/review-mission-request/route.ts": { sets: ["missions", "updatedAt"] },
  "app/api/missions/[missionId]/leave/route.ts": {
    sets: ["missions", "updatedAt"],
    own: ".where(eq(users.id, session.userId));",
  },
  // The time of a sign-in, on the account that has just proved its password or passkey.
  "app/api/auth/mobile-login/route.ts": { sets: ["lastLogin", "updatedAt"] },
  "app/api/auth/mobile-login/verify-2fa/route.ts": { sets: ["lastLogin", "updatedAt"] },
  "app/api/auth/webauthn/authenticate/verify/route.ts": { sets: ["lastLogin", "updatedAt"] },
  // Countries and languages of the caller's own account.
  "app/api/user-settings/[id]/route.ts": {
    sets: ["...patch", "updatedAt"],
    own: "if (!session || session.userId !== userId) {",
  },
};

const WRITES_PEOPLE = /\.(update|insert|delete)\(\s*(users|admins)\s*\)/;
const METHOD = /export (?:async function|const) (POST|PUT|PATCH|DELETE)\b/g;

function routesThatWritePeople() {
  const found: Array<{ file: string; path: string; source: string; methods: string[] }> = [];
  for (const file of new Glob("app/api/**/route.ts").scanSync(WEB)) {
    const source = readFileSync(join(WEB, file), "utf8");
    if (!WRITES_PEOPLE.test(source)) continue;
    const methods = [...source.matchAll(METHOD)].map((m) => m[1]);
    found.push({ file, path: `/${file.replace(/^app\//, "").replace(/\/route\.ts$/, "")}`, source, methods });
  }
  return found.sort((a, b) => a.file.localeCompare(b.file));
}

/** The keys of each `.update(users).set({ … })` in a source file. */
function userColumnsSet(source: string): string[] {
  const keys = new Set<string>();
  for (const match of source.matchAll(/\.update\(users\)\s*\.set\(\{([^}]*)\}\)/g)) {
    for (const part of match[1].split(",")) {
      const key = part.trim().split(":")[0].trim();
      if (key) keys.add(key);
    }
  }
  return [...keys].sort();
}

describe("seeded staff stay as seeded on a demo", () => {
  const routes = routesThatWritePeople();

  test("every route that writes users or admins is blocked on a demo, on the rule, or named with what it writes", () => {
    expect(routes.length).toBeGreaterThan(20);
    const undecided: string[] = [];
    for (const route of routes) {
      const open = route.methods.filter((method) => demoDecision(method, route.path) !== "block");
      if (open.length === 0) continue;
      if (route.file in ON_THE_RULE || route.file in WRITES_OTHER_COLUMNS) continue;
      undecided.push(`${open.join(",")} ${route.path}`);
    }
    expect(undecided).toEqual([]);
  });

  test("the routes that change a type or specialties ask the rule first", () => {
    for (const [file, call] of Object.entries(ON_THE_RULE)) {
      const source = readFileSync(join(WEB, file), "utf8");
      expect(`${file}: ${source.split(call).length - 1}`).toBe(`${file}: 1`);
      // The check stands before the first write of the handler it is in.
      expect(`${file}: ${source.indexOf(call) < source.indexOf(".update(users)")}`).toBe(`${file}: true`);
    }
  });

  test("the other allowed routes set only the columns named here", () => {
    for (const [file, allowed] of Object.entries(WRITES_OTHER_COLUMNS)) {
      const route = routes.find((r) => r.file === file);
      expect(`${file}: ${route ? "exists" : "missing"}`).toBe(`${file}: exists`);
      const source = route!.source;
      expect(`${file}: ${userColumnsSet(source).join(",")}`).toBe(`${file}: ${[...allowed.sets].sort().join(",")}`);
      expect(`${file}: admins ${/\.(update|insert|delete)\(\s*admins\s*\)/.test(source)}`).toBe(`${file}: admins false`);
      if (allowed.own) expect(`${file}: ${source.includes(allowed.own)}`).toBe(`${file}: true`);
    }
    // The spread in the settings route carries these two fields and nothing else.
    const settings = readFileSync(join(WEB, "app/api/user-settings/[id]/route.ts"), "utf8");
    expect(settings).toContain('for (const key of ["countries", "languages"] as const) {');
    expect(settings).toContain("const patch: Record<string, string[]> = {};");
  });

  test("admin rights and sign-in details of anyone are behind the demo policy", () => {
    for (const [method, path] of [
      ["POST", "/api/admin/POST/admin-mgmt-add"],
      ["POST", "/api/admin/POST/admin-mgmt-remove"],
      ["POST", "/api/admin/management"],
      ["POST", "/api/admin/POST/create-user"],
      ["POST", "/api/admin/POST/deny-existing-users"],
      ["POST", "/api/admin/POST/sign-out-phones"],
      ["POST", "/api/admin/POST/forgot-password-link"],
      ["POST", "/api/admin/POST/send-password-reset-email"],
      ["POST", "/api/user/change-password"],
      ["POST", "/api/auth/totp/setup"],
      ["DELETE", "/api/auth/totp"],
      ["POST", "/api/auth/webauthn/register/options"],
      ["POST", "/api/auth/webauthn/register/verify"],
      ["POST", "/api/auth/signup"],
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: block`);
    }
  });
});

describe("isSeededAccount", () => {
  let savedMode: string | undefined;
  let lookups = 0;

  beforeEach(() => {
    savedMode = process.env.DEMO_MODE;
    lookups = 0;
    setDemoMarkerLookupForTests(
      async () => {
        lookups += 1;
        return true;
      },
      () => {},
    );
  });
  afterEach(() => {
    if (savedMode === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = savedMode;
    setDemoMarkerLookupForTests(null);
  });

  test("a server that isn't a demo: never, and without a look at the database", async () => {
    const { isSeededAccount } = await import("./visitorTargets");
    delete process.env.DEMO_MODE;
    expect(await isSeededAccount("c0ffee00-0000-4000-8000-000000000001")).toBe(false);
    process.env.DEMO_MODE = "false";
    expect(await isSeededAccount("c0ffee00-0000-4000-8000-000000000001")).toBe(false);
    expect(lookups).toBe(0);
  });

  test("on a demo, something that is not an account id is not an account", async () => {
    const { isSeededAccount } = await import("./visitorTargets");
    process.env.DEMO_MODE = "true";
    for (const id of [undefined, null, "", "sara@demo.firstline.local", 7, "not-an-id"]) {
      expect(await isSeededAccount(id)).toBe(false);
    }
  });
});

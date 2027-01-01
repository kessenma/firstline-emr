// apps/web/app/api/admin/adminChecks.test.ts
// proxy.ts passes every /api/* request on to its handler, so each admin handler checks for an
// admin itself, with ONE rule (plan D6): 401 with no session or an ended one, 403 for someone
// signed in who isn't an admin. The web's "session ended" dialog and the phone's session check
// both wait for that 401.
//
// Every route file under /api/admin, and the sync service's admin routes, must:
// - hand the request to requireAdmin from lib/org/http.ts, once per handler, or to one of the
//   wrappers below, which answer the same 401/403 (each is held to that here too);
// - and never read or judge the session by hand (verifySessionFromRequest, getServerSession,
//   session.isAdmin): hand-written checks drifted (most answered 403 to an ended session).
// Anything else is listed in `others` with the reason. A new admin route that isn't on the
// helper fails here.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const adminDir = import.meta.dir;
const webRoot = join(adminDir, "..", "..", "..");

/** The sync service's admin routes (app/api/powersync), held to the same rule. */
const SYNC_ADMIN_ROUTES = [
  "../powersync/account-switches/route.ts",
  "../powersync/processed-queue/route.ts",
  "../powersync/sync-stats/route.ts",
];

const HANDLER =
  /export\s+(?:async\s+)?function\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|export\s+const\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
const HELPER_IMPORT = /import\s*\{[^}]*\brequireAdmin\b[^}]*\}\s*from\s*["']@\/lib\/org\/http["']/;
const HELPER_CALL = /\brequireAdmin\(\s*(?:request|req)\s*\)/g;
const BY_HAND = [
  /\bverifySessionFromRequest\(/,
  /\bgetServerSession\(/,
  /\bverifySession\(/,
  /\brequireAccountType\(/,
  /\bsession\??\.isAdmin\b/,
  /from\s*["']@\/lib\/dal["']/,
];

/** Wrappers that answer 401/403 themselves; each must hold both answers in its source. */
const WRAPPERS: { call: RegExp; file: string; holds: RegExp[] }[] = [
  // Data exchange, which also takes a command-line key.
  {
    call: /\bwithAdmin\(/g,
    file: "lib/fhir/jobs/http.ts",
    holds: [/errorResponse\(401, "Sign in first"\)/, /errorResponse\(403, "Admins only"\)/],
  },
  {
    call: /\bguard\(\s*(?:request|req)\b/g,
    file: "app/api/admin/data-exchange/connection/_lib/guard.ts",
    holds: [/errorJson\(401, "Sign in first"\)/, /errorJson\(403, "Admins only"\)/],
  },
  {
    call: /\bhandlers\.\w+\(\s*(?:request|req)\b/g,
    file: "app/api/admin/data-exchange/api-clients/_lib/handlers.ts",
    holds: [/\bwithAdmin\(/],
  },
  {
    call: /\bhandlers\.\w+\(\s*(?:request|req)\b/g,
    file: "app/api/admin/data-exchange/auto-send/_lib/handlers.ts",
    holds: [/\bwithAdmin\(/],
  },
  { call: /\bpatientNamesRoute\(/g, file: "lib/fhir/send/names.ts", holds: [/\bwithAdmin\(/] },
  // The Testing section's remove form (a plain form, switched off unless asked for).
  {
    call: /\bdashboard(?:RemoveRoute|OtherMethod)\(/g,
    file: "lib/testAccounts/dashboard.ts",
    holds: [/if \(!session\) return refuse\("[^"]+", 401\)/, /if \(!session\.isAdmin\) return refuse\("[^"]+", 403\)/],
  },
];

// Not on the admin rule, on purpose.
const others: Record<string, string> = {
  // The invitation's verification step, before the new person can sign in (public in
  // proxy.ts). Tries of the code are limited per account.
  "verify-user-code/route.ts": "invitation step",
  "validate-verification-access/route.ts": "invitation step",
  // An admin, or the licence holder about their own record: its own check (401 signed out).
  "get-medical-license/route.ts": "admin or the licence holder",
};

function count(source: string, re: RegExp): number {
  return source.match(re)?.length ?? 0;
}

/** The source without comments: a check that is only described checks nothing. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
}

const WRAPPER_CALLS = [...new Set(WRAPPERS.map((w) => w.call.source))];

/** Why a route file does not follow the admin rule, or null. */
export function adminRuleProblem(source: string): string | null {
  const text = code(source);
  const handlers = count(text, HANDLER);
  if (handlers === 0) return "no handler found";
  const byHand = BY_HAND.find((re) => re.test(text));
  if (byHand) return `checks the session by hand (${byHand.source})`;
  const helper = HELPER_IMPORT.test(text) ? count(text, HELPER_CALL) : 0;
  const wrapped = WRAPPER_CALLS.reduce((n, src) => n + count(text, new RegExp(src, "g")), 0);
  return helper + wrapped >= handlers ? null : `${handlers} handler(s), ${helper + wrapped} admin check(s)`;
}

function adminRouteFiles(): string[] {
  return [...new Glob("**/route.ts").scanSync({ cwd: adminDir }), ...SYNC_ADMIN_ROUTES].sort();
}

test("every admin route answers through the one admin rule", () => {
  const files = adminRouteFiles();
  expect(files.length).toBeGreaterThan(140);
  const problems: string[] = [];
  for (const file of files) {
    if (file in others) continue;
    const problem = adminRuleProblem(readFileSync(join(adminDir, file), "utf8"));
    if (problem) problems.push(`${file}: ${problem}`);
  }
  expect(problems).toEqual([]);
});

test("the wrappers answer 401 signed out and 403 for a non-admin", () => {
  for (const wrapper of WRAPPERS) {
    const source = code(readFileSync(join(webRoot, wrapper.file), "utf8"));
    for (const re of wrapper.holds) expect(`${wrapper.file}: ${re.test(source)}`).toBe(`${wrapper.file}: true`);
  }
});

test("the rule tells the cases apart", () => {
  const handler = "export async function GET(req: NextRequest) {";
  const imp = 'import { requireAdmin } from "@/lib/org/http";\n';
  const read = "const session = await verifySessionFromRequest(req);";
  expect(
    adminRuleProblem(`${imp}${handler} const s = await requireAdmin(req); if (s instanceof NextResponse) return s; }`),
  ).toBeNull();
  // By hand, even when it looks right.
  expect(adminRuleProblem(`${handler} ${read} if (!session || !session.isAdmin) return a; }`)).not.toBeNull();
  expect(adminRuleProblem(`${imp}${handler} const session = await requireAdmin(req); if (!session?.isAdmin) return a; }`)).not.toBeNull();
  // The page helper of lib/dal.ts (it redirects) is not the route helper.
  expect(adminRuleProblem(`import { requireAdmin } from "@/lib/dal";\n${handler} await requireAdmin(req); }`)).not.toBeNull();
  expect(adminRuleProblem(`${handler} const body = await req.json(); return c; }`)).not.toBeNull();
  expect(adminRuleProblem(`${handler} return withAdmin(req, async () => c); }`)).toBeNull();
  // Two handlers need two checks; a check only described in a comment counts for nothing.
  const second = "export async function DELETE(req: NextRequest) {";
  expect(adminRuleProblem(`${imp}${handler} await requireAdmin(req); } ${second} return b; }`)).not.toBeNull();
  expect(adminRuleProblem(`${imp}${handler} // requireAdmin(req)\n return b; }`)).not.toBeNull();
});

test("the listed exceptions still exist and still fail the rule", () => {
  for (const file of Object.keys(others)) {
    const source = readFileSync(join(adminDir, file), "utf8");
    expect(`${file}: ${adminRuleProblem(source) === null}`).toBe(`${file}: false`);
  }
});

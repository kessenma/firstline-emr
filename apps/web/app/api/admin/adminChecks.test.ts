// apps/web/app/api/admin/adminChecks.test.ts
// proxy.ts passes every /api/* request on to its handler, so each handler
// under /api/admin checks for an admin itself. For every route file here:
//
// - one that reads the session itself needs an admin check per handler;
// - one that reads no session must hand the request to a helper that does
//   the check (requireAdmin(request), a guard wrapper);
// - anything else must be listed below with the reason it answers someone
//   other than an admin.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const dir = import.meta.dir;

const HANDLER = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g;
const READS_SESSION = /\b(verifySessionFromRequest|getServerSession)\(/;
// The ways a route that holds a session checks it for an admin.
const ADMIN_CHECKS = [
  /!session\??\.isAdmin\b/g, // verifySessionFromRequest, then isAdmin
  /\.from\(admins\)/g, // a look-up in the admins table
];
// The request handed whole to a helper: requireAdmin(request), guard(request, …).
const HANDS_OVER = /\b(?!verifySessionFromRequest\b)[A-Za-z_][\w.]*\(\s*(request|req)\s*[,)]/g;

// Not admin-only on purpose. (get-medical-license is not listed: it passes
// the rule, and also answers the licence holder about their own record.)
const others: Record<string, string> = {
  // The invitation's verification step, before the new person can sign in
  // (public in proxy.ts). Tries of the code are limited per account.
  "verify-user-code/route.ts": "invitation step",
  "validate-verification-access/route.ts": "invitation step",
};

function count(source: string, re: RegExp): number {
  return source.match(re)?.length ?? 0;
}

/** Why a route file does not pass, or null. */
export function adminCheckProblem(source: string): string | null {
  const handlers = count(source, HANDLER);
  if (handlers === 0) return "no handler found";
  if (READS_SESSION.test(source)) {
    const checks = ADMIN_CHECKS.reduce((n, re) => n + count(source, re), 0);
    return checks >= handlers ? null : `${handlers} handler(s), ${checks} admin check(s)`;
  }
  return count(source, HANDS_OVER) >= handlers ? null : "no session read and no helper given the request";
}

test("every admin route checks for an admin", () => {
  const files = [...new Glob("**/route.ts").scanSync({ cwd: dir })].sort();
  expect(files.length).toBeGreaterThan(50);
  const problems: string[] = [];
  for (const file of files) {
    if (file in others) continue;
    const problem = adminCheckProblem(readFileSync(join(dir, file), "utf8"));
    if (problem) problems.push(`${file}: ${problem}`);
  }
  expect(problems).toEqual([]);
});

test("the rule tells the cases apart", () => {
  const handler = "export async function GET(req: NextRequest) {";
  const read = "const session = await verifySessionFromRequest(req);";
  expect(adminCheckProblem(`${handler} ${read} if (!session) return a; return b; }`)).not.toBeNull();
  expect(adminCheckProblem(`${handler} ${read} if (!session || !session.isAdmin) return a; }`)).toBeNull();
  expect(adminCheckProblem(`${handler} ${read} if (!session?.isAdmin) return a; }`)).toBeNull();
  expect(adminCheckProblem(`${handler} const s = await requireAdmin(req); }`)).toBeNull();
  expect(adminCheckProblem(`${handler} const body = await req.json(); return c; }`)).not.toBeNull();
  expect(adminCheckProblem(`${handler} const url = new URL(req.url); return c; }`)).not.toBeNull();
  // Two handlers need two checks.
  const second = "export async function DELETE(req: NextRequest) {";
  expect(
    adminCheckProblem(`${handler} ${read} if (!session.isAdmin) return a; } ${second} ${read} return b; }`),
  ).not.toBeNull();
});

test("the listed exceptions still exist", () => {
  for (const file of Object.keys(others)) {
    expect(() => readFileSync(join(dir, file), "utf8")).not.toThrow();
  }
});

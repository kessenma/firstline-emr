// apps/web/lib/notifications/redirectTo.guard.test.ts
// Notice links are built in one place: the catalog's builders in
// packages/shared/src/notifications (docs/features/notification-taps/plan.md, D1). This reads
// every source file of the web app, the shared package, the command line and the phone app with
// the TypeScript parser and fails on a string or template written as a `redirectTo` value
// (`redirectTo: "/x"`, `redirectTo = "/x"`, `redirectTo: a ? "/x" : b`) anywhere else. Tests,
// comments and other names (`redirect_to`, a page's `redirectTo` prop read from a variable) don't
// count.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const repoRoot = join(import.meta.dir, "..", "..", "..", "..");
const ROOTS = ["apps/web", "packages/shared/src", "apps/cli/src", "apps/mobile/src"];
const CATALOG_DIR = "packages/shared/src/notifications/";
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "out", "public", "dist", "build", "__tests__", "__mocks__"]);

/** Files that may still write one, with how many and why. */
const ALLOWED: { file: string; count: number; why: string }[] = [
  { file: "apps/web/lib/notification-helpers.ts", count: 1, why: "the sign-up link 404s on the web; fixed in the next commit" },
  { file: "apps/web/app/api/feedback/route.ts", count: 1, why: "the feedback link 404s on the web; fixed in the next commit" },
  { file: "apps/web/app/api/admin/POST/update-mission/route.ts", count: 1, why: "the mission link 404s on the web; fixed in the next commit" },
  {
    file: "apps/web/lib/notifications/profileUpdateNotifications.ts",
    count: 1,
    why: "the profile request link 404s on the web; fixed in the next commit",
  },
  { file: "apps/web/utils/notifications/createNotificationForUsers.ts", count: 2, why: "dead helper, removed in a later commit" },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return SKIP_DIRS.has(e.name) || e.name.startsWith(".") ? [] : sourceFiles(p);
    if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(e.name) || /\.(test|spec)\.[jt]sx?$/.test(e.name)) return [];
    return [p];
  });
}

function nameOf(node: ts.Node | undefined): string | null {
  if (!node) return null;
  if (ts.isIdentifier(node) || ts.isStringLiteral(node)) return node.text;
  return null;
}

/** String and template literals anywhere inside an expression. */
function literalsIn(expr: ts.Node): number {
  let n = 0;
  const visit = (node: ts.Node) => {
    // A function value or a call is not a link written here (a builder call, a callback).
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isCallExpression(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      n++;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(expr);
  return n;
}

/** How many `redirectTo` values in this source are written as strings. */
export function redirectLiterals(fileName: string, source: string): number {
  const kind = /\.(tsx|jsx)$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, kind);
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && nameOf(node.name) === "redirectTo") count += literalsIn(node.initializer);
    else if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) && node.initializer) {
      const name = ts.isBindingElement(node) ? (nameOf(node.propertyName) ?? nameOf(node.name)) : nameOf(node.name);
      if (name === "redirectTo") count += literalsIn(node.initializer);
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      (nameOf(node.left) === "redirectTo" || (ts.isPropertyAccessExpression(node.left) && node.left.name.text === "redirectTo"))
    ) {
      count += literalsIn(node.right);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return count;
}

describe("notice links come from the catalog", () => {
  const found: { file: string; count: number }[] = [];
  let scanned = 0;
  for (const root of ROOTS) {
    for (const path of sourceFiles(join(repoRoot, root))) {
      scanned++;
      const file = relative(repoRoot, path);
      if (file.startsWith(CATALOG_DIR)) continue;
      const count = redirectLiterals(file, readFileSync(path, "utf8"));
      if (count > 0) found.push({ file, count });
    }
  }

  test("the reader finds what it should (sanity check)", () => {
    expect(scanned).toBeGreaterThan(1500);
    const samples = [
      'send({ redirectTo: "/my-profile" })',
      "send({ redirectTo: `/patient/${id}` })",
      'send({ redirectTo: id ? `/patient/${id}` : "/x" })',
      'function f({ redirectTo = "/x" }) {}',
      'function f(redirectTo = "/x") {}',
      'let redirectTo = "/x";',
      'n.redirectTo = "/x";',
      'send({ "redirectTo": "/x" })',
    ];
    expect(samples.map((s) => redirectLiterals("x.ts", s))).toEqual([1, 1, 2, 1, 1, 1, 1, 1]);
    const fine = [
      "send({ redirectTo: noticeLink('admin.new_signup') })",
      "send({ redirectTo })",
      "send({ redirectTo: n.redirectTo ?? undefined })",
      '// redirectTo: "/x"',
      'send({ redirect_to: "redirectTo" })',
      'send({ to: "/x" })',
    ];
    expect(fine.map((s) => redirectLiterals("x.ts", s))).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("no redirectTo is written as a string outside the catalog, except the allow-list", () => {
    const unexpected = found.filter((f) => !ALLOWED.some((a) => a.file === f.file && a.count === f.count));
    expect(unexpected).toEqual([]);
  });

  test("every allow-list entry still matches (remove the ones that do not)", () => {
    const stale = ALLOWED.filter((a) => !found.some((f) => f.file === a.file && f.count === a.count));
    expect(stale).toEqual([]);
  });
});

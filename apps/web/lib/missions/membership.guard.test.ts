// lib/missions/membership.guard.test.ts
// Mission membership has one module (lib/missions/membership.ts; contract: Round 2, Mission
// membership). `users.missions` is only a copy a trigger keeps for older readers, so nothing in
// apps/web may read or write it directly: this test parses every source file with the
// TypeScript compiler and fails on
//   - `users.missions` (also `t.users.missions`, `schema.users.missions`),
//   - `missions` in the object of `.set()` / `.values()` on `update(users)` / `insert(users)`,
//   - `missions: true` (a relational query's column list).
// It cannot see whole-row reads (`select()` with no list, `findFirst` without columns): those
// get the trigger's copy, which equals the membership rows.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const WEB = join(import.meta.dir, "..", "..");
const SKIP_DIRS = new Set(["node_modules", ".next", "public", "coverage"]);
/** Files allowed to touch the array, with why. */
const ALLOW: Record<string, string> = {
  "lib/missions/membership.ts": "the membership module itself",
};

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sourceFiles(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const isUsersRef = (e: ts.Expression): boolean =>
  (ts.isIdentifier(e) && e.text === "users") || (ts.isPropertyAccessExpression(e) && e.name.text === "users");

/** `update(users)` / `insert(users)` somewhere in the call chain left of `.set` / `.values`. */
function chainTargetsUsers(e: ts.Expression): boolean {
  let cur: ts.Expression = e;
  while (true) {
    if (ts.isCallExpression(cur)) {
      const callee = cur.expression;
      if (
        ts.isPropertyAccessExpression(callee) &&
        (callee.name.text === "update" || callee.name.text === "insert") &&
        cur.arguments.length > 0 &&
        isUsersRef(cur.arguments[0])
      ) {
        return true;
      }
      cur = callee;
    } else if (ts.isPropertyAccessExpression(cur)) {
      cur = cur.expression;
    } else if (ts.isAwaitExpression(cur) || ts.isParenthesizedExpression(cur)) {
      cur = cur.expression;
    } else return false;
  }
}

export function findMissionsUses(text: string, fileName = "probe.ts"): string[] {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: string[] = [];
  const line = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n: ts.Node) => {
    if (ts.isPropertyAccessExpression(n) && n.name.text === "missions" && isUsersRef(n.expression)) {
      hits.push(`${line(n)}: read users.missions`);
    }
    if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === "missions" && n.initializer.kind === ts.SyntaxKind.TrueKeyword) {
      hits.push(`${line(n)}: missions: true`);
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const m = n.expression.name.text;
      if ((m === "set" || m === "values") && chainTargetsUsers(n.expression.expression)) {
        for (const a of n.arguments) {
          if (ts.isObjectLiteralExpression(a)) {
            for (const p of a.properties) {
              const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null;
              if (name === "missions") hits.push(`${line(p)}: write users.missions`);
            }
          }
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return hits;
}

describe("users.missions is read and written only through lib/missions/membership.ts", () => {
  test("no other source file touches it", () => {
    const found: string[] = [];
    for (const file of sourceFiles(WEB)) {
      const rel = relative(WEB, file);
      if (rel.startsWith("db/schema/") || ALLOW[rel]) continue;
      for (const hit of findMissionsUses(readFileSync(file, "utf8"), rel)) found.push(`${rel}:${hit}`);
    }
    expect(found).toEqual([]);
  });

  test("every allow-list entry still exists and still needs it", () => {
    for (const rel of Object.keys(ALLOW)) {
      expect(statSync(join(WEB, rel)).isFile()).toBe(true);
    }
  });

  describe("the parser", () => {
    test("finds each kind", () => {
      expect(findMissionsUses("db.select({ m: users.missions }).from(users)")).toEqual(["1: read users.missions"]);
      expect(findMissionsUses("sql`${t.users.missions} @> x`")).toEqual(["1: read users.missions"]);
      expect(findMissionsUses("await db.update(users).set({ missions: [] }).where(x)")).toEqual(["1: write users.missions"]);
      expect(findMissionsUses("await tx.insert(schema.users).values({ id, missions })")).toEqual(["1: write users.missions"]);
      expect(findMissionsUses("db.query.users.findFirst({ columns: { missions: true } })")).toEqual(["1: missions: true"]);
    });
    test("ignores comments, strings and other tables", () => {
      expect(findMissionsUses("// users.missions\nconst s = 'users.missions';")).toEqual([]);
      expect(findMissionsUses("db.update(patients).set({ missions: 1 }); x.missions; missions.id")).toEqual([]);
    });
  });
});

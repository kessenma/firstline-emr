// Security questions are not asked, read or written anywhere, and migration 0097 empties the
// stored ones. The table stays in the schema (db/schema/users.ts) until a later release, so a
// server that goes back one release keeps working; nothing else may name it.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const webRoot = join(import.meta.dir, "..");
const MIGRATION = join(import.meta.dir, "migrations", "0097_empty_security_questions.sql");

/** Where the table may still be named: its definition, the migrations, the demo reset's table
 * lists and the test-account removal plan's table list (every schema table must be in each)
 * and this file. */
const ALLOWED = new Set([
  "db/schema/users.ts",
  "lib/demo/resetPlan.ts",
  "lib/testAccounts/removalPlan.ts",
  "db/securityQuestions.test.ts",
]);
const SKIP_DIRS = new Set(["node_modules", ".next", "migrations", "baseline", "public", "out"]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

describe("security questions", () => {
  test("no code names them outside the table's definition", () => {
    const naming = sourceFiles(webRoot)
      .map((f) => relative(webRoot, f))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) =>
        /securityQuestion|security_question|securityAnswer|security-question|security-answer/i.test(
          readFileSync(join(webRoot, rel), "utf8"),
        ),
      );
    expect(naming).toEqual([]);
  });

  test("migration 0097 only empties security_questions", () => {
    const sql = readFileSync(MIGRATION, "utf8");
    expect(sql).toMatch(/^--\s*gate:\s*allow-auto-apply\b/m);
    const statements = sql
      .replace(/--[^\n]*/g, "")
      .split(/;|--> statement-breakpoint/)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    expect(statements).toEqual(['DELETE FROM "security_questions"']);
  });
});

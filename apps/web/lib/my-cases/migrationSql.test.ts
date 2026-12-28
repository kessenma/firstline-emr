// My cases in the database, read as text (no database): the migration ends with the live SQL
// file word for word, the file's chart rule and surgical_cases trigger are chart_sync_scope.sql's
// with exactly the My cases changes, a fresh install applies the file after the files it builds on, and the migration's own
// statements add and relax and write no row (docs/features/my-cases/contract.md, Tables).
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const read = (name: string) => readFileSync(join(MIGRATIONS, name), "utf8");

const file = read("my_cases.sql");
const live = read("chart_sync_scope.sql");
const migrationName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_my_cases\.sql$/.test(f))!;
const migration = read(migrationName);

const fn = (sqlText: string, head: string) => {
  const start = sqlText.indexOf(head);
  expect(start).toBeGreaterThan(-1);
  return sqlText.slice(start, sqlText.indexOf("$$;\n", start) + 4);
};
const WANTED = "CREATE OR REPLACE FUNCTION chart_access_wanted(p_user uuid, p_patient uuid)";
const withoutComments = (s: string) => s.replace(/--[^\n]*/g, "");
const ownStatements = (s: string) => withoutComments(s.replace(/\$\$[\s\S]*?\$\$/g, "'body'"));

describe("the my_cases migration and db/migrations/my_cases.sql", () => {
  test("the migration ends with the file, word for word", () => {
    expect(migration.endsWith("--> statement-breakpoint\n" + file)).toBe(true);
  });

  test("says why it may be applied on deploy", () => {
    expect(migration).toMatch(/^-- gate: allow-auto-apply — .{40,}/);
  });

  test("the chart rule is chart_sync_scope.sql's with two changes: assignments in, list makers out", () => {
    const mine = fn(file, WANTED);
    const theirs = fn(live, WANTED);
    const branch = mine.slice(mine.indexOf("    UNION\n    -- My cases"), mine.indexOf("  ),\n  -- Demo servers only"));
    expect(branch).toContain("FROM case_assignments a JOIN doctors d ON d.id = a.user_id");
    expect(branch).toContain("WHERE a.state = 'on' AND a.published_at IS NOT NULL AND a.removed_at IS NULL");
    const maker =
      "    -- My cases: a case on the list is its maker's only once it starts (my_cases.sql).\n" +
      "    WHERE c.status::text <> 'planned' OR c.planned_on IS NULL\n";
    expect(mine.split(maker).length).toBe(2);
    expect(mine.indexOf(maker)).toBeGreaterThan(mine.indexOf("FROM surgical_cases c JOIN doctors d ON d.id = c.created_by_id"));
    expect(mine.indexOf(maker)).toBeLessThan(mine.indexOf("FROM surgical_cases c JOIN doctors d ON d.id = c.charting_user_id"));
    expect(mine.replace(branch, "").replace(maker, "")).toBe(theirs);
  });

  test("the trigger on surgical_cases is chart_sync_scope.sql's, also refreshing on a start or a new day", () => {
    const head = "CREATE OR REPLACE FUNCTION chart_access_on_cases() RETURNS trigger";
    const mine = fn(file, head);
    const extra =
      "\n     -- My cases: starting a case on the list makes its maker's chart (my_cases.sql).\n" +
      "     AND OLD.status IS NOT DISTINCT FROM NEW.status\n" +
      "     AND OLD.planned_on IS NOT DISTINCT FROM NEW.planned_on";
    expect(mine).toContain(extra);
    expect(mine.replace(extra, "")).toBe(fn(live, head));
  });

  test("a fresh install applies the file after the files it builds on", () => {
    const script = readFileSync(join(WEB, "scripts", "check-migrations.ts"), "utf8");
    const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
    const files = [...list.slice(0, list.indexOf("];")).matchAll(/"([\w.-]+\.sql)"/g)].map((m) => m[1]);
    for (const before of ["chart_sync_scope.sql", "demo_spaces.sql", "specialties.sql"]) {
      expect(files.indexOf(before)).toBeLessThan(files.indexOf("my_cases.sql"));
    }
  });

  test("its own statements make tables, columns, indexes, keys, functions and triggers; no row is written", () => {
    const own = ownStatements(migration).toLowerCase();
    expect(own).not.toMatch(/\bdelete\s+from\b|\btruncate\b|\bdrop\s+(table|column|type|schema)\b|\brename\b/);
    expect(own).not.toMatch(/\bupdate\s+"?[\w.]+"?\s+set\b/);
    expect(own).not.toMatch(/\binsert\s+into\b/);
    expect(own).not.toMatch(/\balter\s+column\s+"?\w+"?\s+(set\s+data\s+)?type\b/);
    // The only relaxed constraints: the two the planned case leaves empty.
    const relaxed = [...own.matchAll(/alter column "(\w+)" drop not null/g)].map((m) => m[1]).sort();
    expect(relaxed).toEqual(["monitors", "staffing_mode"]);
  });

  test("the trigger on case_assignments refreshes old and new pairs, and holds for a bulk writer", () => {
    const trig = fn(file, "CREATE OR REPLACE FUNCTION chart_access_on_case_assignments()");
    expect(trig).toContain("current_setting('firstline.chart_access_deferred', true) = 'on'");
    expect(trig).toContain("PERFORM chart_access_refresh(OLD.user_id, OLD.patient_id)");
    expect(trig).toContain("PERFORM chart_access_refresh(NEW.user_id, NEW.patient_id)");
    expect(file).toMatch(/CREATE OR REPLACE TRIGGER chart_access_case_assignments\s+AFTER INSERT OR UPDATE OR DELETE ON case_assignments/);
  });

  test("case_assignments and case_calls take their patient's demo space", () => {
    for (const t of ["case_assignments", "case_calls"]) {
      expect(file).toMatch(
        new RegExp(`CREATE OR REPLACE TRIGGER space_from_patient\\s+BEFORE INSERT OR UPDATE OF patient_id, demo_space ON ${t}`),
      );
    }
  });
});

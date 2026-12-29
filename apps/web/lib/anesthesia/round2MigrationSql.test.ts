// Anesthesia round 2 in the database, read as text (no database): the one migration only adds,
// writes no row, says why the deploy check may apply it, and ends with the triggers' file word
// for word; a fresh install applies that file after the files it builds on
// (docs/features/anesthesia/round-2/contract.md, Tables; Functions and triggers).
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const read = (name: string) => readFileSync(join(MIGRATIONS, name), "utf8");

const file = read("anesthesia_round2.sql");
const names = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_anesthesia_round2\.sql$/.test(f));
const migration = read(names[0]);

const withoutComments = (s: string) => s.replace(/--[^\n]*/g, "");
/** The statements outside function bodies. */
const ownStatements = (s: string) => withoutComments(s.replace(/\$\$[\s\S]*?\$\$/g, "'body'"));
const bodies = (s: string) => [...s.matchAll(/\$\$([\s\S]*?)\$\$/g)].map((m) => withoutComments(m[1]));

const NEW_TABLES = [
  "anesthesia_list_changes",
  "anesthesia_request_events",
  "anesthesia_requests",
  "case_handoffs",
  "case_infusion_steps",
  "mission_anesthesia_settings",
  "mission_drug_sheet_changes",
  "mission_drug_sheet_rows",
];

describe("the anesthesia_round2 migration and db/migrations/anesthesia_round2.sql", () => {
  test("round 2 is one migration", () => {
    expect(names).toHaveLength(1);
  });

  test("the migration ends with the file, word for word", () => {
    expect(migration.endsWith("--> statement-breakpoint\n" + file)).toBe(true);
  });

  test("says why it may be applied on deploy", () => {
    expect(migration).toMatch(/^-- gate: allow-auto-apply — .{40,}/);
  });

  test("a fresh install applies the file after the files it builds on", () => {
    const script = readFileSync(join(WEB, "scripts", "check-migrations.ts"), "utf8");
    const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
    const files = [...list.slice(0, list.indexOf("];")).matchAll(/"([\w.-]+\.sql)"/g)].map((m) => m[1]);
    expect(files).toContain("anesthesia_round2.sql");
    for (const before of ["demo_spaces.sql", "my_cases.sql", "my_cases_round2.sql"]) {
      expect(files.indexOf(before)).toBeGreaterThan(-1);
      expect(files.indexOf(before)).toBeLessThan(files.indexOf("anesthesia_round2.sql"));
    }
  });

  test("its own statements make tables, columns, indexes, keys, functions and triggers; no row is written", () => {
    const own = ownStatements(migration).toLowerCase();
    expect(own).not.toMatch(/\bdelete\s+from\b|\btruncate\b|\bdrop\b|\brename\b/);
    expect(own).not.toMatch(/\bupdate\s+"?[\w.]+"?\s+set\b/);
    expect(own).not.toMatch(/\binsert\s+into\b/);
    expect(own).not.toMatch(/\balter\s+column\b/);
    // Every statement is one of these and nothing else.
    const statements = own
      .split(/-->\s*statement-breakpoint|;\s*\n/)
      .map((s) => s.trim().replace(/;$/, ""))
      .filter(Boolean);
    const allowed =
      /^(create table "\w+" \(|alter table "\w+" add column "\w+" |alter table "\w+" add constraint "\w+" foreign key |create (unique )?index "\w+" on "\w+" |create or replace function \w+\(\) returns trigger|create or replace trigger \w+\s)/;
    for (const statement of statements) expect(`${allowed.test(statement)}: ${statement.slice(0, 70)}`).toMatch(/^true: /);
    expect(statements.length).toBeGreaterThan(60);
  });

  test("eight new tables, each with a primary key on id", () => {
    const made = [...migration.matchAll(/CREATE TABLE "(\w+)" \(([\s\S]*?)\n\);/g)];
    expect(made.map((m) => m[1]).sort()).toEqual(NEW_TABLES);
    for (const [, name, body] of made) expect(`${name}: ${/"id" uuid PRIMARY KEY/.test(body)}`).toBe(`${name}: true`);
  });

  test("four new columns on tables that were there: each empty or with a fixed default, so no row is rewritten", () => {
    const added = [...migration.matchAll(/ALTER TABLE "(\w+)" ADD COLUMN ([^;]+);/g)].map((m) => `${m[1]}: ${m[2]}`).sort();
    expect(added).toEqual([
      `organization_profile: "anesthesia_leads_edit_lists" boolean DEFAULT false NOT NULL`,
      `patient_media: "case_id" uuid`,
      `surgical_cases: "kind" varchar(16) DEFAULT 'operation' NOT NULL`,
      `surgical_cases: "short_kind" varchar(32)`,
    ]);
  });

  test("the draft lists are text, not database types: a clinician's change needs no migration", () => {
    expect(migration).not.toMatch(/CREATE TYPE/i);
    expect(withoutComments(migration)).not.toMatch(/\bCHECK\s*\(/i);
  });

  test("the functions: one writes, and only requests; the others set a row's own space", () => {
    const written = bodies(file).flatMap((body) => [...body.matchAll(/\b(UPDATE|INSERT INTO|DELETE FROM)\s+"?(\w+)/gi)].map((m) => `${m[1].toUpperCase()} ${m[2]}`));
    expect(written).toEqual(["UPDATE anesthesia_requests"]);
    // It fires for new cases only, after the row is in.
    expect(file).toMatch(/CREATE OR REPLACE TRIGGER anesthesia_request_closed_by_case\s+AFTER INSERT ON surgical_cases\s+FOR EACH ROW/);
    expect(file).not.toMatch(/(BEFORE|AFTER)[^;]*\bUPDATE\b[^;]*ON surgical_cases/);
    expect(file).not.toMatch(/ON patient_media/);
  });

  test("the file can run again: every statement replaces what it made", () => {
    const statements = file
      .split(/-->\s*statement-breakpoint/)
      .map((s) => ownStatements(s).trim())
      .filter(Boolean);
    expect(statements.length).toBe(9);
    for (const statement of statements) expect(statement.slice(0, 40)).toMatch(/^CREATE OR REPLACE (FUNCTION|TRIGGER) /);
  });

  test("entries and requests take their patient's demo space; a history line its parent's", () => {
    for (const t of ["case_infusion_steps", "case_handoffs", "anesthesia_requests"]) {
      expect(file).toMatch(new RegExp(`CREATE OR REPLACE TRIGGER space_from_patient\\s+BEFORE INSERT OR UPDATE OF patient_id, demo_space ON ${t}\\s+FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient\\(\\)`));
    }
    expect(file).toMatch(/CREATE OR REPLACE TRIGGER space_from_request\s+BEFORE INSERT OR UPDATE OF request_id, demo_space ON anesthesia_request_events/);
    expect(file).toMatch(/CREATE OR REPLACE TRIGGER space_from_sheet_row\s+BEFORE INSERT OR UPDATE OF row_id, demo_space ON mission_drug_sheet_changes/);
  });
});

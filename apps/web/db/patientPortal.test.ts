// apps/web/db/patientPortal.test.ts
//
// The patient portal's one migration (docs/features/patient-portal/phases/1-contract.md), read
// as text: it creates only new tables, the deploy gate has nothing to refuse, its tail is the
// post-baseline file a fresh install applies, and no new table is in the sync rules.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const webRoot = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(webRoot, path), "utf8");

const MIGRATION = "db/migrations/0094_patient_portal.sql";
const TAIL = "db/migrations/patient_portal.sql";
const NEW_TABLES = [
  "portal_settings",
  "portal_mission_settings",
  "portal_notice_texts",
  "portal_patient_state",
  "portal_sessions",
  "portal_signin_links",
  "portal_pairings",
  "portal_code_attempts",
  "portal_notices",
  "portal_message_meta",
  "chart_changes",
];

/** Comments and $$ … $$ bodies removed, as the gate's own scan removes comments. */
function statementsOnly(sql: string): string {
  return sql
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
}

/** The statements drizzle runs one by one, each without comments and $$ bodies. */
function statementsOf(sql: string): string[] {
  return sql
    .split("--> statement-breakpoint")
    .map((s) => statementsOnly(s).trim())
    .filter(Boolean);
}

describe("migration 0094_patient_portal", () => {
  const migration = read(MIGRATION);
  const tail = read(TAIL);

  test("ends with the post-baseline file, after a statement breakpoint", () => {
    expect(migration.endsWith("--> statement-breakpoint\n" + tail)).toBe(true);
  });

  test("a fresh install applies the post-baseline file", () => {
    const script = read("scripts/check-migrations.ts");
    const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
    expect(list.slice(0, list.indexOf("];"))).toContain('"patient_portal.sql"');
  });

  test("the journal lists this migration, right after 0093", () => {
    const journal = JSON.parse(read("db/migrations/meta/_journal.json")) as {
      entries: { tag: string }[];
    };
    // Later migrations (0095 for Phase 14's shared notes, …) follow it; it stays in its place.
    const tags = journal.entries.map((e) => e.tag);
    const at = tags.indexOf("0094_patient_portal");
    expect(at).toBeGreaterThan(0);
    expect(tags[at - 1]).toBe("0093_provider_kinds");
  });

  test("nothing for the deploy gate to refuse, and no allow line", () => {
    const body = statementsOnly(migration);
    for (const pattern of [
      /\bdrop\b/i,
      /\btruncate\b/i,
      /\bdelete\s+from\b/i,
      /\bupdate\s+"?[\w.]+"?\s+set\b/i,
      /\balter\s+column\b/i,
      /\brename\b/i,
    ]) {
      expect(pattern.test(body), String(pattern)).toBe(false);
    }
    expect(/gate:\s*allow-auto-apply/i.test(migration)).toBe(false);
  });

  test("every statement creates or fills one of the new tables, and nothing else", () => {
    const statements = statementsOf(migration);
    expect(statements.length).toBeGreaterThan(NEW_TABLES.length);
    for (const statement of statements) {
      const target =
        /^CREATE TABLE "(\w+)"/.exec(statement)?.[1] ??
        /^ALTER TABLE "(\w+)" ADD CONSTRAINT "\w+" FOREIGN KEY/.exec(statement)?.[1] ??
        /^CREATE (?:UNIQUE )?INDEX "\w+" ON "(\w+)"/.exec(statement)?.[1] ??
        /^CREATE OR REPLACE TRIGGER "\w+"\s+BEFORE UPDATE ON "(\w+)"/.exec(statement)?.[1] ??
        /^INSERT INTO "(\w+)"/.exec(statement)?.[1] ??
        (/^CREATE OR REPLACE FUNCTION "chart_changes_append_only"\(\)/.test(statement)
          ? "chart_changes"
          : null);
      expect(target, statement.slice(0, 80)).not.toBeNull();
      expect(NEW_TABLES, statement.slice(0, 80)).toContain(target!);
    }
    for (const table of NEW_TABLES) expect(migration).toContain(`CREATE TABLE "${table}"`);
  });

  test("every new table has a primary key (the powersync publication is FOR ALL TABLES)", () => {
    for (const table of NEW_TABLES) {
      const create = migration.slice(migration.indexOf(`CREATE TABLE "${table}"`));
      expect(create.slice(0, create.indexOf(");")), table).toContain("PRIMARY KEY");
    }
  });

  test("the baseline carries the tables and no trigger, function or row", () => {
    const baseline = read("db/baseline/schema.sql");
    for (const table of NEW_TABLES) expect(baseline).toContain(`CREATE TABLE "${table}"`);
    expect(baseline).not.toContain("chart_changes_append_only");
    expect(baseline).not.toMatch(/INSERT INTO "portal_settings"/);
  });

  test("no new table is in the sync rules", () => {
    const rules = readFileSync(
      join(webRoot, "..", "powersync-server", "config", "sync-rules.yaml"),
      "utf8",
    );
    for (const table of NEW_TABLES) expect(rules).not.toContain(table);
  });
});

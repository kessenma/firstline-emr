// apps/web/lib/testAccounts/sideLists.test.ts
//
// The lists that name tables one by one, and where `test_accounts` stands in each. It is a
// server-only table: phones never get it and no backup holds it.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLINICAL_BACKUP_TABLES, FULL_MIGRATION_TABLES } from "@firstline/shared/admin";
import { SERVER_ONLY_BACKUP_TABLES, backupTablesFor } from "@/lib/backup/tables";
import { KEEP_TABLES, WIPE_TABLES } from "@/lib/demo/resetPlan";

const REPO = join(import.meta.dir, "..", "..", "..", "..");
const read = (...parts: string[]) => readFileSync(join(REPO, ...parts), "utf8");

describe("test_accounts in the lists of tables", () => {
  test("not in the sync rules: no phone is sent a row", () => {
    expect(read("apps", "powersync-server", "config", "sync-rules.yaml")).not.toContain("test_accounts");
  });

  test("not in the phone's own schema", () => {
    expect(read("apps", "mobile", "src", "db", "powerSyncSchema.ts")).not.toContain("test_accounts");
  });

  test("in no backup, clinical or full, phone-made or server-made", () => {
    expect((CLINICAL_BACKUP_TABLES as readonly string[]).includes("test_accounts")).toBe(false);
    expect((FULL_MIGRATION_TABLES as readonly string[]).includes("test_accounts")).toBe(false);
    expect((SERVER_ONLY_BACKUP_TABLES as readonly string[]).includes("test_accounts")).toBe(false);
    for (const mode of ["clinical", "full_migration"]) expect(backupTablesFor(mode)).not.toContain("test_accounts");
  });

  test("emptied by a demo reset, never kept", () => {
    expect((WIPE_TABLES as readonly string[]).includes("test_accounts")).toBe(true);
    expect((KEEP_TABLES as readonly string[]).includes("test_accounts")).toBe(false);
  });

  test("the table has a primary key (every table is published to the sync service)", () => {
    const migration = read("apps", "web", "db", "baseline", "schema.sql");
    const table = migration.slice(migration.indexOf('CREATE TABLE "test_accounts"'));
    expect(table.slice(0, table.indexOf(");"))).toContain('"user_id" uuid PRIMARY KEY NOT NULL');
  });

  test("its migration only creates the table: nothing the deploy gate refuses, no existing row written", () => {
    const journal = JSON.parse(read("apps", "web", "db", "migrations", "meta", "_journal.json")) as { entries: { tag: string }[] };
    const tag = journal.entries.map((entry) => entry.tag).find((name) => name.endsWith("_test_accounts"));
    expect(typeof tag).toBe("string");
    const sql = read("apps", "web", "db", "migrations", `${tag}.sql`);
    const statements = sql.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean);
    for (const statement of statements) {
      expect(/^(CREATE TABLE "test_accounts"|ALTER TABLE "test_accounts" ADD CONSTRAINT|CREATE INDEX "test_accounts_)/.test(statement)).toBe(true);
    }
    // The words the deploy gate looks for (scripts/check-migrations.ts). "ON DELETE cascade ON
    // UPDATE no action" in a foreign key is neither.
    expect(/\b(DROP|RENAME|TRUNCATE)\b|DELETE\s+FROM|UPDATE\s+"?\w+"?\s+SET|INSERT\s+INTO/i.test(sql)).toBe(false);
    expect(sql).not.toContain("gate: allow-auto-apply");
  });
});

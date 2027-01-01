// Migration 0117 adds users.language_levels (board voice-tinyasr Q12): one nullable jsonb column,
// nothing else. users.languages (text[]) and every stored value stay as they are; the deploy gate
// applies an added nullable column on its own.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATION = join(import.meta.dir, "migrations", "0117_user_language_levels.sql");

describe("migration 0117: users.language_levels", () => {
  test("only adds the nullable jsonb column", () => {
    const statements = readFileSync(MIGRATION, "utf8")
      .replace(/--[^\n]*/g, "")
      .split(/;|--> statement-breakpoint/)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    expect(statements).toEqual(['ALTER TABLE "users" ADD COLUMN "language_levels" jsonb']);
  });

  test("is in the journal and the baseline", () => {
    const journal = JSON.parse(readFileSync(join(import.meta.dir, "migrations", "meta", "_journal.json"), "utf8"));
    expect(journal.entries.some((e: { tag: string }) => e.tag === "0117_user_language_levels")).toBe(true);
    const baseline = readFileSync(join(import.meta.dir, "baseline", "schema.sql"), "utf8");
    expect(baseline).toMatch(/"language_levels" jsonb/);
  });
});

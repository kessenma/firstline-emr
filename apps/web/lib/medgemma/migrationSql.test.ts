// The MedGemma migration and db/migrations/medgemma.sql, read as text (no database): one
// migration that only adds, ends with the trigger file word for word, and a fresh install
// applies that file after demo_spaces.sql (docs/features/medgemma, D8).
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const file = readFileSync(join(MIGRATIONS, "medgemma.sql"), "utf8");
const names = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_medgemma\.sql$/.test(f));
const migration = readFileSync(join(MIGRATIONS, names[0]), "utf8");
const withoutComments = (s: string) => s.replace(/--[^\n]*/g, "");

describe("the medgemma migration", () => {
  test("is one migration, ending with the trigger file word for word", () => {
    expect(names).toHaveLength(1);
    expect(migration.endsWith("--> statement-breakpoint\n" + file)).toBe(true);
  });

  test("only adds: two tables, their keys and indexes, one trigger; no row written", () => {
    const sql = withoutComments(migration);
    expect(sql).toContain('CREATE TABLE "medgemma_settings"');
    expect(sql).toContain('CREATE TABLE "medgemma_suggestions"');
    expect(sql).not.toMatch(/(^|;)\s*(DROP\b|DELETE\s+FROM|TRUNCATE|INSERT\s+INTO|UPDATE\s+"?\w+"?\s+SET)/im);
    expect(sql).not.toMatch(/\bRENAME\b/i);
    expect(sql).toMatch(/medgemma_suggestions_patient_id_patients_id_fk[^;]*ON DELETE cascade/);
  });

  test("a suggestion takes its patient's demo space", () => {
    expect(withoutComments(file)).toMatch(/ON medgemma_suggestions\s+FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient\(\)/);
  });

  test("a fresh install applies the file after demo_spaces.sql", () => {
    const script = readFileSync(join(WEB, "scripts", "check-migrations.ts"), "utf8");
    const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
    expect(list.indexOf('"medgemma.sql"')).toBeGreaterThan(list.indexOf('"demo_spaces.sql"'));
  });
});

describe("the pause migration (Builds and the model)", () => {
  const pause = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_medgemma_pause\.sql$/.test(f));

  test("only adds four nullable columns to medgemma_settings", () => {
    expect(pause).toHaveLength(1);
    const text = readFileSync(join(MIGRATIONS, pause[0]), "utf8");
    const statements = text.split("--> statement-breakpoint").map((s) => withoutComments(s).trim()).filter(Boolean);
    const sql = withoutComments(text);
    expect(statements).toHaveLength(4);
    for (const s of statements) expect(s).toMatch(/^ALTER TABLE "medgemma_settings" ADD COLUMN "(hold_until|hold_reason|hold_commit|paused_reason)" [a-z0-9() ]+;?$/);
    expect(sql).not.toMatch(/NOT NULL|DEFAULT|DROP|UPDATE|DELETE/i);
  });
});

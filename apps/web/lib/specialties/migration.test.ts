// The specialty tables' migration and mirror file, read as text: what the migration itself may
// run, that a fresh install and an upgrade get the same SQL, that the built-in rows are the
// ones code names, and that the tables stay out of everything that reaches a phone.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { BUILTIN_SPECIALTY_FIELDS, builtinFieldId, builtinSpecialtyId } from "./builtin";

const WEB = join(import.meta.dir, "..", "..");
const ROOT = join(WEB, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const TABLES = ["specialty_fields", "specialties", "user_specialties", "patient_specialties"];

const mirror = readFileSync(join(MIGRATIONS, "specialties_mirror.sql"), "utf8");
const migrationName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_specialty_tables\.sql$/.test(f))!;
const migration = readFileSync(join(MIGRATIONS, migrationName), "utf8");

/** The statements a file runs when applied: comments and function bodies taken out. */
function ownStatements(sqlText: string): string {
  return sqlText
    .replace(/\$\$[\s\S]*?\$\$/g, "'body'")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
}

describe("the migration that adds the specialty tables", () => {
  test("ends with the mirror file, word for word", () => {
    expect(migration.endsWith(mirror)).toBe(true);
  });

  test("a fresh install applies the mirror file after the baseline", () => {
    const script = readFileSync(join(WEB, "scripts", "check-migrations.ts"), "utf8");
    const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
    expect(list.slice(0, list.indexOf("];"))).toContain('"specialties_mirror.sql"');
  });

  test("creates the four tables, each with a primary key", () => {
    const own = ownStatements(migration);
    for (const table of TABLES) {
      const start = own.indexOf(`CREATE TABLE "${table}"`);
      expect(start).toBeGreaterThan(-1);
      const body = own.slice(start, own.indexOf(");", start));
      expect(body).toMatch(/PRIMARY KEY/);
    }
  });

  test("its own statements change, remove or re-shape nothing that exists", () => {
    const own = ownStatements(migration);
    // Outside function bodies: no row of an existing table is written, nothing is dropped,
    // and no existing table is altered. (ALTER TABLE appears only to add the new tables'
    // foreign keys.)
    expect(own).not.toMatch(/\bupdate\s+"?[\w.]+"?\s+(\w+\s+)?set\b/i);
    expect(own).not.toMatch(/\bdelete\s+from\b/i);
    expect(own).not.toMatch(/\b(drop|truncate|rename)\b/i);
    const altered = [...own.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]);
    expect(new Set(altered)).toEqual(new Set(["specialties", "user_specialties", "patient_specialties"]));
    const inserted = [...own.matchAll(/INSERT INTO "(\w+)"/g)].map((m) => m[1]);
    expect(inserted).toEqual(["specialty_fields", "specialties"]);
    // The one call it makes is the backfill, which writes only the two holdings tables.
    expect(own.match(/SELECT "specialties_rebuild_holdings"\(\);/g)?.length).toBe(1);
  });

  test("the backfill function never writes users or patients", () => {
    const start = mirror.indexOf('CREATE OR REPLACE FUNCTION "specialties_rebuild_holdings"');
    const body = mirror.slice(start, mirror.indexOf("$$;", start));
    expect(body.length).toBeGreaterThan(500);
    expect(body).not.toMatch(/\bupdate\s+"?(users|patients)\b/i);
    expect(body).not.toMatch(/\b(insert\s+into|delete\s+from)\s+"?(users|patients)\b/i);
  });

  test("says why it may be applied on deploy", () => {
    expect(migration).toMatch(/--\s*gate:\s*allow-auto-apply\b/);
  });

  test("the guard is set for the transaction only", () => {
    const sets = mirror.split("\n").filter((line) => line.includes("set_config('firstline.specialty_mirror'"));
    expect(sets.length).toBeGreaterThan(10);
    for (const line of sets) expect(line.trimEnd().endsWith(", true);")).toBe(true);
    expect(mirror).not.toMatch(/\bSET\s+(SESSION\s+|LOCAL\s+)?firstline\./i);
  });

  test("neither file touches the sync publication", () => {
    for (const text of [migration, mirror]) {
      expect(text).not.toMatch(/publication/i);
      expect(text).not.toMatch(/replica\s+identity/i);
    }
  });
});

describe("the built-in fields and specialties", () => {
  test("the SQL file writes exactly the rows code names", () => {
    for (const field of BUILTIN_SPECIALTY_FIELDS) {
      expect(mirror).toContain(
        `(md5('firstline:specialty_field:${field.key}')::uuid, '${field.key}', '${field.name}', ${field.beta}, ${field.inUse}, ${field.sort})`,
      );
      for (const s of field.specialties) {
        expect(mirror).toContain(`('${field.key}', '${s.key}', '${s.name}', ${s.sort})`);
      }
    }
    const fieldRows = mirror.match(/\(md5\('firstline:specialty_field:/g) ?? [];
    expect(fieldRows.length).toBe(BUILTIN_SPECIALTY_FIELDS.length);
    const valuesBlock = mirror.slice(
      mirror.indexOf("FROM (VALUES"),
      mirror.indexOf(") AS v(field, key, name, sort)"),
    );
    const specialtyRows = valuesBlock.match(/^\s+\('/gm) ?? [];
    expect(specialtyRows.length).toBe(BUILTIN_SPECIALTY_FIELDS.flatMap((f) => f.specialties).length);
  });

  test("orthopedics is the eight names in use today, unchanged and in order", () => {
    const ortho = BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === "orthopedics")!;
    expect(ortho.specialties.map((s) => s.name)).toEqual([...DoctorSpecialties]);
    expect(ortho.inUse).toBe(true);
    expect(ortho.beta).toBe(false);
  });

  test("anesthesia and mental health arrive not in use and Beta", () => {
    for (const key of ["anesthesia", "mental_health"]) {
      const field = BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === key)!;
      expect(field.inUse).toBe(false);
      expect(field.beta).toBe(true);
      expect(field.specialties.length).toBe(1);
    }
  });

  test("keys and names are unique, and ids come from the key", () => {
    const all = BUILTIN_SPECIALTY_FIELDS.flatMap((f) => f.specialties);
    expect(new Set(all.map((s) => s.key)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.name.trim().toLowerCase())).size).toBe(all.length);
    expect(builtinFieldId("orthopedics")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(builtinSpecialtyId("spine")).not.toBe(builtinSpecialtyId("hand"));
    expect(builtinSpecialtyId("anesthesia")).not.toBe(builtinFieldId("anesthesia"));
  });
});

describe("the specialty tables stay on the server", () => {
  test("no sync rule names them", () => {
    const rules = readFileSync(join(ROOT, "apps", "powersync-server", "config", "sync-rules.yaml"), "utf8");
    const statements = rules
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("#"))
      .join("\n");
    for (const table of TABLES) {
      expect(statements).not.toMatch(new RegExp(`\\b(from|join)\\s+"?${table}\\b`, "i"));
    }
  });

  test("the phone's schema does not have them", () => {
    const schema = readFileSync(join(ROOT, "apps", "mobile", "src", "db", "powerSyncSchema.ts"), "utf8");
    for (const table of TABLES) expect(schema).not.toMatch(new RegExp(`const ${table} = new Table`));
    expect(schema).toMatch(/const patients = new Table/);
  });
});

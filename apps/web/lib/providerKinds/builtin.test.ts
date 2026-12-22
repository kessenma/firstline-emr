// The built-in kinds of care provider: the list for code (./builtin.ts) and the rows a database
// gets (db/migrations/provider_kinds.sql) are the same six, and no more.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PROVIDER_KIND_AUDIENCES, PROVIDER_KIND_KEY_MAX, PROVIDER_KIND_OTHER_KEY } from "@firstline/shared/user";
import { BUILTIN_SPECIALTY_FIELDS } from "@/lib/specialties/builtin";
import { BUILTIN_PROVIDER_KINDS, builtinProviderKindId } from "./builtin";

const MIGRATIONS = join(import.meta.dir, "..", "..", "db", "migrations");
const sqlFile = readFileSync(join(MIGRATIONS, "provider_kinds.sql"), "utf8");

/** The rows of the file's one VALUES list: key, name, field, WHO group, sort. */
function rowsOfFile(text: string) {
  const rows = [...text.matchAll(/^\s*\('([a-z_]+)', '([^']+)', (NULL|'[a-z_]+'), (NULL|'[^']+'), (\d+)\)[,]?$/gm)];
  return rows.map((m) => ({
    key: m[1],
    name: m[2],
    field: m[3] === "NULL" ? null : m[3].slice(1, -1),
    whoGroup: m[4] === "NULL" ? null : m[4].slice(1, -1),
    sort: Number(m[5]),
  }));
}

describe("the built-in kinds of care provider", () => {
  test("the first six of the proposal, and no more", () => {
    expect(BUILTIN_PROVIDER_KINDS.map((kind) => kind.key)).toEqual([
      "doctor",
      "clinical_officer",
      "nurse",
      "midwife",
      "pharmacist",
      "nurse_anesthetist",
    ]);
    expect(BUILTIN_PROVIDER_KINDS.map((kind) => kind.name)).toEqual([
      // The first reads as its key with a capital (not spelled here: the word is also the
      // stored account word, which only its own file writes out).
      "doctor".replace(/^d/, "D"),
      "Clinical officer or physician assistant",
      "Nurse",
      "Midwife",
      "Pharmacist",
      "Nurse anesthetist",
    ]);
    // A profession in the person's own words needs the kind "other", which is not a row yet.
    expect(BUILTIN_PROVIDER_KINDS.some((kind) => kind.key === PROVIDER_KIND_OTHER_KEY)).toBe(false);
  });

  test("the SQL file writes the same rows, with ids worked out from the keys", () => {
    expect(rowsOfFile(sqlFile)).toEqual(
      BUILTIN_PROVIDER_KINDS.map(({ key, name, field, whoGroup, sort }) => ({ key, name, field, whoGroup, sort })),
    );
    expect(sqlFile).toContain("md5('firstline:provider_kind:' || v.key)::uuid");
    expect(sqlFile).toContain("md5('firstline:specialty_field:' || v.field)::uuid");
    // Everyone is offered every built-in kind: one audience for all six, as the file writes it.
    expect(sqlFile).toContain("'both', v.who_group, v.sort");
    expect(BUILTIN_PROVIDER_KINDS.every((kind) => kind.audience === "both")).toBe(true);
    // A row that is there already is left alone.
    expect(sqlFile).toContain("ON CONFLICT DO NOTHING;");
  });

  test("keys are short, lower case and one of a kind; a field named is a built-in field", () => {
    const keys = BUILTIN_PROVIDER_KINDS.map((kind) => kind.key);
    expect(new Set(keys).size).toBe(keys.length);
    const fields = BUILTIN_SPECIALTY_FIELDS.map((field) => field.key);
    for (const kind of BUILTIN_PROVIDER_KINDS) {
      expect(kind.key).toMatch(/^[a-z][a-z_]*$/);
      expect(kind.key.length).toBeLessThanOrEqual(PROVIDER_KIND_KEY_MAX);
      expect(PROVIDER_KIND_AUDIENCES).toContain(kind.audience);
      if (kind.field !== null) expect(fields).toContain(kind.field);
    }
    expect(BUILTIN_PROVIDER_KINDS.filter((kind) => kind.field !== null).map((kind) => `${kind.key}: ${kind.field}`)).toEqual([
      "nurse_anesthetist: anesthesia",
    ]);
    expect(builtinProviderKindId("doctor")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(builtinProviderKindId("doctor")).not.toBe(builtinProviderKindId("nurse"));
  });

  test("the migration that made the table ends with the file, word for word", () => {
    const made = readdirSync(MIGRATIONS).filter((name) => /^\d{4}_provider_kinds\.sql$/.test(name));
    expect(made.length).toBe(1);
    const migration = readFileSync(join(MIGRATIONS, made[0]), "utf8");
    expect(migration.endsWith(sqlFile)).toBe(true);
    // And it is the only place a migration writes rows of the table.
    expect(migration.split('INSERT INTO "provider_kinds"').length - 1).toBe(1);
  });
});

// The way back (apps/web/scripts/cutover-down.sql), read as text beside the cutover's
// migration: every name the migration changed is changed back, the copy and the two list
// columns return, the ledger forgets the right entry, and nothing in it writes who holds
// which chart. It is run against a real Postgres in the rehearsal (plan
// docs/features/specialties-and-demo-entry, "Rehearsal", Going back).
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CLINICIAN, CLINICIAN_WORDS } from "@firstline/shared/user";

const WEB = join(import.meta.dir, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const name = readdirSync(MIGRATIONS).find((f) => /^\d{4}_the_cutover\.sql$/.test(f))!;
const up = readFileSync(join(MIGRATIONS, name), "utf8");
const down = readFileSync(join(WEB, "scripts", "cutover-down.sql"), "utf8");
const journal = JSON.parse(readFileSync(join(MIGRATIONS, "meta", "_journal.json"), "utf8")) as {
  entries: Array<{ tag: string; when: number }>;
};

// The word from before the rename, taken from the helper so this file does not spell it.
const OLD_WORD = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;

const code = (sqlText: string) =>
  sqlText
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");

describe("the way back from the cutover", () => {
  test("is one transaction that stops on the first error, and stops at once where the cutover is not applied", () => {
    const lines = code(down).split("\n").map((l) => l.trim()).filter((l) => l !== "");
    expect(lines.slice(0, 2)).toEqual(["\\set ON_ERROR_STOP on", "BEGIN;"]);
    expect(lines[lines.length - 1]).toBe("COMMIT;");
    expect(code(down).match(/^(BEGIN|COMMIT|ROLLBACK);$/gm)).toEqual(["BEGIN;", "COMMIT;"]);
    const first = code(down).indexOf("RAISE EXCEPTION 'cutover-down: the cutover is not applied");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(code(down).indexOf("ALTER TABLE"));
  });

  test("every name the migration gave is given back", () => {
    const renames = [...code(up).matchAll(/^ALTER (TABLE "\w+" RENAME COLUMN|TYPE "public"\."\w+" RENAME VALUE) ("?'?[\w]+'?"?) TO ("?'?[\w]+'?"?);$/gm)];
    expect(renames.length).toBe(7);
    for (const [, what, from, to] of renames) {
      expect(code(down)).toContain(`ALTER ${what} ${to} TO ${from};`);
    }
    const titles = [...code(up).matchAll(/^UPDATE "internal_message_threads" SET "title" = '([^']+)' WHERE "title" = '([^']+)';$/gm)];
    expect(titles.length).toBe(2);
    for (const [, to, from] of titles) {
      expect(code(down)).toContain(`UPDATE "internal_message_threads" SET "title" = '${from}' WHERE "title" = '${to}';`);
    }
    // Open profile requests, the other way round.
    expect(code(down)).toContain(`CASE WHEN "requested_value"::text = '"${CLINICIAN}"' THEN to_json('${OLD_WORD}'::text)`);
    expect(code(down)).toContain(`ALTER TYPE "public"."account_type" RENAME VALUE '${CLINICIAN}' TO '${OLD_WORD}';`);
    expect(code(down)).toContain(`WHERE "field_name" = 'accountType' AND "status" = 'pending'`);
  });

  test("the two list columns come back, filled from the rows in their order, before the copy is put back", () => {
    for (const column of ['ALTER TABLE "users" ADD COLUMN "doctor_specialty" text[];', 'ALTER TABLE "patients" ADD COLUMN "specialties" text[];']) {
      expect(code(down)).toContain(column);
    }
    expect(code(down)).toContain("WHERE h.user_id = u.id ORDER BY h.position, s.name)");
    expect(code(down)).toContain("WHERE h.patient_id = p.id ORDER BY h.position, s.name)");
    const filled = code(down).indexOf('UPDATE "patients" p');
    const copy = code(down).indexOf('CREATE OR REPLACE TRIGGER "a_specialties_copy_user_insert"');
    expect(filled).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(filled);
    // Everything the migration dropped is made again.
    const dropped = [...code(up).matchAll(/^DROP (TRIGGER|FUNCTION) IF EXISTS "(\w+)"/gm)].map((m) => `${m[1]} "${m[2]}"`);
    expect(dropped.length).toBe(8);
    for (const what of dropped) expect(code(down)).toContain(`CREATE OR REPLACE ${what}`);
    // And the rows are checked against the lists before the transaction ends.
    expect(code(down).indexOf("SELECT count(*) INTO off FROM specialties_in_step();")).toBeGreaterThan(copy);
  });

  test("the ledger forgets the cutover's entry and no other", () => {
    const entry = journal.entries.filter((e) => e.tag.endsWith("_the_cutover"));
    expect(entry.length).toBe(1);
    expect(journal.entries[journal.entries.length - 1]).toBe(entry[0]);
    expect(code(down).match(/DELETE FROM drizzle\.__drizzle_migrations[^;]*;/g)).toEqual([
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry[0].when};`,
    ]);
  });

  test("it writes no scope and no chart access row, and the only rows of users it writes are the lists and the session counters", () => {
    expect(code(down)).not.toMatch(/sync_scope|patient_access|chart_access|publication|replica\s+identity/i);
    const onUsers = [...code(down).matchAll(/^UPDATE "users"[^;]*;/gm)].map((m) => m[0].replace(/\s+/g, " "));
    expect(onUsers.length).toBe(2);
    expect(onUsers[0]).toMatch(/^UPDATE "users" u SET "doctor_specialty" = ARRAY\(/);
    expect(onUsers[1]).toBe('UPDATE "users" SET "token_version" = "token_version" + 1, "web_session_version" = "web_session_version" + 1;');
    expect(code(down)).not.toMatch(/ADD\s+VALUE|DROP\s+(TABLE|COLUMN|TYPE)|TRUNCATE/i);
  });
});

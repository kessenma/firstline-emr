// The cutover's migration, read as text (no database): its order, what it may write, that
// the stored word is renamed and never added, and that it carries the live SQL word for word.
// It is applied to a real Postgres in the rehearsal (docs/features/specialties-and-demo-entry,
// "Rehearsal"), with the access snapshot taken before and after.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CLINICIAN, CLINICIAN_WORDS, STORED_ACCOUNT_TYPES } from "@firstline/shared/user";
import {
  ALL_CLINICIANS_CHAT_TITLE,
  ALL_STAFF_CHAT_TITLE,
  GROUP_CHAT_TITLE_WORDS,
} from "@firstline/shared/messaging";

const WEB = join(import.meta.dir, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const name = readdirSync(MIGRATIONS).find((f) => /^\d{4}_the_cutover\.sql$/.test(f))!;
const migration = readFileSync(join(MIGRATIONS, name), "utf8");
const live = readFileSync(join(MIGRATIONS, "specialties.sql"), "utf8");
const realtime = readFileSync(join(MIGRATIONS, "add_patient_realtime_trigger.sql"), "utf8");

const withoutComments = (sqlText: string) =>
  sqlText
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--") || line.startsWith("--> statement-breakpoint"))
    .join("\n");
/** What the file runs itself: comments and function bodies taken out, one line per statement. */
const own = withoutComments(migration.replace(/\$\$[\s\S]*?\$\$/g, "'body'"))
  .split("--> statement-breakpoint")
  .flatMap((chunk) => chunk.split(";"))
  .map((s) => s.trim().replace(/\s+/g, " "))
  .filter((s) => s !== "");
const at = (text: string) => {
  const i = migration.indexOf(text);
  expect(`${text.slice(0, 50)}: ${i > -1}`).toBe(`${text.slice(0, 50)}: true`);
  return i;
};
const OLD_WORD = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;

describe("the cutover's migration", () => {
  test("says on its first line why it may be applied on deploy", () => {
    expect(migration).toMatch(/^-- gate: allow-auto-apply — .{40,}\n/);
  });

  test("goes in this order: check the rows, drop the copy, the live SQL, check the functions, then the columns and names", () => {
    const order = [
      "SELECT count(*) INTO off FROM specialties_in_step();",
      'DROP TRIGGER IF EXISTS "a_specialties_copy_user_insert" ON "users";',
      'DROP FUNCTION IF EXISTS "specialties_in_step"();',
      'CREATE OR REPLACE FUNCTION "specialty_names"(names text[])',
      "CREATE OR REPLACE FUNCTION notify_patient_change()",
      "AND p.prosrc ~ ",
      'ALTER TABLE "users" DROP COLUMN "doctor_specialty";',
      'ALTER TABLE "patients" DROP COLUMN "specialties";',
      'ALTER TYPE "public"."account_type" RENAME VALUE',
      'UPDATE "users" SET "token_version"',
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // The check of the rows stops the whole file: it raises, inside the one transaction.
    expect(migration.slice(0, order[1])).toMatch(/IF off > 0 THEN\s+RAISE EXCEPTION 'cutover: /);
    expect(migration.slice(order[5], order[6])).toMatch(/IF named IS NOT NULL THEN\s+RAISE EXCEPTION 'cutover: /);
  });

  test("carries the specialty SQL file and the patients' live-update function word for word", () => {
    expect(migration.includes(live.trimEnd())).toBe(true);
    const from = realtime.indexOf("CREATE OR REPLACE FUNCTION notify_patient_change()");
    const fn = realtime.slice(from, realtime.indexOf("$$ LANGUAGE plpgsql;", from) + "$$ LANGUAGE plpgsql;".length);
    expect(from).toBeGreaterThan(-1);
    expect(migration.includes(fn)).toBe(true);
    // That function reads the rows; neither file names a list column any more.
    expect(fn).toContain("FROM patient_specialties ps JOIN specialties s ON s.id = ps.specialty_id");
    expect(fn).not.toMatch(/(NEW|OLD)\.specialties/);
  });

  test("outside function bodies it runs these statements and no other", () => {
    const kinds = own.map((s) =>
      s.startsWith("CREATE OR REPLACE FUNCTION")
        ? "function"
        : s.startsWith("CREATE OR REPLACE TRIGGER")
          ? "trigger"
          : /^INSERT INTO "(specialty_fields|specialties)" /.test(s)
            ? "built-in rows"
            : s.startsWith("DO 'body'")
              ? "check"
              : s.startsWith('UPDATE "user_profile_update_requests" SET')
                ? "open profile requests"
                : s,
    );
    const count = (kind: string) => kinds.filter((k) => k === kind).length;
    expect([count("check"), count("function"), count("trigger"), count("built-in rows"), count("open profile requests")]).toEqual([2, 12, 6, 2, 1]);
    expect(kinds.filter((k) => !["check", "function", "trigger", "built-in rows", "open profile requests"].includes(k))).toEqual([
      'DROP TRIGGER IF EXISTS "a_specialties_copy_user_insert" ON "users"',
      'DROP TRIGGER IF EXISTS "a_specialties_copy_user_update" ON "users"',
      'DROP TRIGGER IF EXISTS "a_specialties_copy_patient_insert" ON "patients"',
      'DROP TRIGGER IF EXISTS "a_specialties_copy_patient_update" ON "patients"',
      'DROP FUNCTION IF EXISTS "specialties_copy_user"()',
      'DROP FUNCTION IF EXISTS "specialties_copy_patient"()',
      'DROP FUNCTION IF EXISTS "specialties_rebuild_holdings"()',
      'DROP FUNCTION IF EXISTS "specialties_in_step"()',
      'ALTER TABLE "users" DROP COLUMN "doctor_specialty"',
      'ALTER TABLE "patients" DROP COLUMN "specialties"',
      `ALTER TYPE "public"."account_type" RENAME VALUE '${OLD_WORD}' TO '${CLINICIAN}'`,
      'ALTER TABLE "rx_orders" RENAME COLUMN "prescribing_dr" TO "prescriber_name"',
      'ALTER TABLE "rx_orders" RENAME COLUMN "doctor_specialty" TO "prescriber_specialty"',
      'ALTER TABLE "med_orders" RENAME COLUMN "prescribing_dr" TO "prescriber_name"',
      'ALTER TABLE "med_orders" RENAME COLUMN "doctor_specialty" TO "prescriber_specialty"',
      'ALTER TABLE "patients" RENAME COLUMN "has_specialty_without_doctors" TO "has_specialty_without_clinicians"',
      "ALTER TYPE \"public\".\"notification_type\" RENAME VALUE 'specialty_no_doctors' TO 'specialty_no_clinicians'",
      `UPDATE "internal_message_threads" SET "title" = '${ALL_CLINICIANS_CHAT_TITLE}' WHERE "title" = 'All Doctors'`,
      `UPDATE "internal_message_threads" SET "title" = '${ALL_STAFF_CHAT_TITLE}' WHERE "title" = 'All Triage and Doctors'`,
      'UPDATE "users" SET "token_version" = "token_version" + 1, "web_session_version" = "web_session_version" + 1',
    ]);
  });

  test("the stored word gets its new label; no second value is added and no account's row is rewritten for it", () => {
    expect(STORED_ACCOUNT_TYPES).toContain(CLINICIAN);
    expect(STORED_ACCOUNT_TYPES).not.toContain(OLD_WORD);
    expect(migration).not.toMatch(/ADD\s+VALUE/i);
    expect(migration).not.toMatch(/CREATE\s+TYPE|DROP\s+TYPE/i);
    expect(withoutComments(migration)).not.toMatch(/\baccount_type\b(?!" RENAME VALUE)/);
    // The one statement that writes users touches the two session counters and nothing else.
    const onUsers = own.filter((s) => /^(UPDATE|INSERT INTO|DELETE FROM) "?users\b/i.test(s));
    expect(onUsers.length).toBe(1);
    expect(onUsers[0]).not.toMatch(/WHERE|sync_scope|authorized|is_admin|demo_space/i);
  });

  test("the two chat titles it rewrites are the ones the apps read as today's", () => {
    expect(GROUP_CHAT_TITLE_WORDS).toEqual({
      "All Doctors": ALL_CLINICIANS_CHAT_TITLE,
      "All Triage and Doctors": ALL_STAFF_CHAT_TITLE,
    });
  });

  test("nothing in it writes who holds which chart, the sync publication, or a person's or patient's specialty rows by itself", () => {
    const code = withoutComments(migration);
    expect(code).not.toMatch(/sync_scope|patient_access|chart_access|care_team|publication|replica\s+identity/i);
    // Specialty rows are written only inside the functions of the live file (which this file
    // defines and does not call) and by the two statements of built-in rows.
    expect(own.filter((s) => /^(SELECT|PERFORM|CALL)\b/i.test(s))).toEqual([]);
    expect(own.filter((s) => /user_specialties|patient_specialties/.test(s) && !s.startsWith("CREATE OR REPLACE"))).toEqual([]);
  });

  test("open profile requests for the old word ask for today's; decided ones are history", () => {
    const from = at('UPDATE "user_profile_update_requests"');
    const statement = migration.slice(from, migration.indexOf(";", from));
    expect(statement).toContain(`WHERE "field_name" = 'accountType' AND "status" = 'pending'`);
    expect(statement).toContain(`to_json('${CLINICIAN}'::text)`);
    expect(statement.match(new RegExp(`'"${OLD_WORD}"'`, "g"))?.length).toBe(4);
  });
});

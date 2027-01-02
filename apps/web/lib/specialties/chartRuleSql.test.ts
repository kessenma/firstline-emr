// The chart rule on the specialty tables, read as text (no database): what the migration is made
// of, where a fresh install gets the same SQL, and the guard on the stored account words in the
// live SQL files. The rule itself is tried against a real Postgres in chartRule.db.test.ts.
import { describe, expect, test } from "bun:test";
import { BUILTIN_PROVIDER_KINDS } from "@/lib/providerKinds/builtin";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";

const WEB = join(import.meta.dir, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const read = (name: string) => readFileSync(join(MIGRATIONS, name), "utf8");

const words = read("account_words.sql");
const chartRule = read("chart_sync_scope.sql");
const copy = read("specialties.sql");
const migrationName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_chart_rule_on_tables\.sql$/.test(f))!;
const migration = read(migrationName);

/** A fresh install applies these after the baseline, in this order (scripts/check-migrations.ts). */
const script = readFileSync(join(WEB, "scripts", "check-migrations.ts"), "utf8");
const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
const LIVE_FILES = [...list.slice(0, list.indexOf("];")).matchAll(/"([\w.-]+\.sql)"/g)].map((m) => m[1]);

const withoutComments = (sqlText: string) => sqlText.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, "");
/** The statements a file runs when applied: comments and function bodies taken out. */
const ownStatements = (sqlText: string) => withoutComments(sqlText.replace(/\$\$[\s\S]*?\$\$/g, "'body'"));
/** Every quoted piece of text in a file's code. */
const literals = (sqlText: string) => [...withoutComments(sqlText).matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]);

describe("the migration that puts the chart rule on the specialty tables", () => {
  const B = "--> statement-breakpoint\n";

  test("is the live SQL, word for word: the word helpers, the copy's two functions, the rebuild, the chart rule", () => {
    const from = copy.indexOf("-- Rule 1 for one person.");
    const to = copy.indexOf("-- Trigger on users: the person's demo space was set");
    expect(to).toBeGreaterThan(from);
    const twoFunctions = copy.slice(from, to).trimEnd();
    expect(twoFunctions.match(/CREATE OR REPLACE FUNCTION "(\w+)"/g)).toEqual([
      'CREATE OR REPLACE FUNCTION "specialties_set_user_rows"',
      'CREATE OR REPLACE FUNCTION "specialties_set_patient_rows"',
    ]);
    const body = migration.slice(migration.indexOf(words.slice(0, 60)));
    const rebuild =
      "-- The rows as the names say, before the rule reads them. Writes only rows that differ.\n" +
      'SELECT "specialties_rebuild_holdings"();\n';
    expect(body).toBe(words + B + twoFunctions + "\n" + rebuild + B + chartRule);
    // Before it: comment lines only.
    const header = migration.slice(0, migration.length - body.length);
    expect(header.split("\n").every((line) => line === "" || line.startsWith("--"))).toBe(true);
  });

  test("says why it may be applied on deploy", () => {
    expect(migration).toMatch(/^-- gate: allow-auto-apply — .{40,}/);
  });

  test("its own statements replace functions and triggers and make two calls; nothing else", () => {
    const own = ownStatements(migration);
    const kinds = own
      .split(";")
      .map((s) => s.trim().replace(/\s+/g, " "))
      .filter((s) => s !== "" && s !== "--> statement-breakpoint")
      .map((s) => s.replace(/^--> statement-breakpoint /, ""))
      .map((s) =>
        s.startsWith("CREATE OR REPLACE FUNCTION")
          ? "function"
          : s.startsWith("CREATE OR REPLACE TRIGGER")
            ? "trigger"
            : s,
      );
    const count = (kind: string) => kinds.filter((k) => k === kind).length;
    expect(count("function")).toBe(20);
    expect(count("trigger")).toBe(15);
    expect(kinds.filter((k) => k !== "function" && k !== "trigger")).toEqual([
      'SELECT "specialties_rebuild_holdings"()',
      "SELECT chart_access_refresh(NULL, NULL)",
    ]);
    // No table, column, index, type or row is named outside a function.
    expect(own).not.toMatch(
      /\b(alter|drop|truncate|rename|create\s+(table|index|type|unique)|insert\s+into|update\s+"?\w+"?\s+set|delete\s+from)\b/i,
    );
  });

  test("touches neither the sync publication nor a sync rule", () => {
    expect(migration).not.toMatch(/publication|replica\s+identity/i);
    const rules = readFileSync(join(WEB, "..", "powersync-server", "config", "sync-rules.yaml"), "utf8");
    const statements = rules.split("\n").filter((line) => !line.trimStart().startsWith("#")).join("\n");
    // (The cutover put the two tables of rows in the rules, as data: migration.test.ts.)
    for (const name of ["account_is_clinician", "account_gets_every_chart"]) {
      expect(`${name}: ${statements.includes(name)}`).toBe(`${name}: false`);
    }
  });

  test("a fresh install applies the same files: the words before the chart rule, the copy after it", () => {
    expect(LIVE_FILES).toContain("account_words.sql");
    expect(LIVE_FILES.indexOf("account_words.sql")).toBeLessThan(LIVE_FILES.indexOf("chart_sync_scope.sql"));
    expect(LIVE_FILES.indexOf("chart_sync_scope.sql")).toBeLessThan(LIVE_FILES.indexOf("specialties.sql"));
    // The chart rule's file needs nothing of the copy's file to be applied: the two tables of
    // rows are in the baseline, and it calls no function of the copy.
    expect(withoutComments(chartRule)).not.toMatch(/\bspecialt(y|ies)_\w+\s*\(/);
    const baseline = readFileSync(join(WEB, "db", "baseline", "schema.sql"), "utf8");
    for (const table of ["user_specialties", "patient_specialties"]) expect(baseline).toContain(`CREATE TABLE "${table}"`);
  });
});

describe("the chart rule asks the two helpers, in three places", () => {
  const code = withoutComments(chartRule);
  const flat = code.replace(/\s+/g, " ");

  test("the scope, a clinician's charts, and a demo visitor's own account", () => {
    const body = (name: string) => {
      const from = code.indexOf(`CREATE OR REPLACE FUNCTION ${name}(`);
      return code.slice(from, code.indexOf("$$;", from)).replace(/\s+/g, " ");
    };
    const EVERY = "account_gets_every_chart( u.account_type::text, EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) )";
    expect(body("chart_sync_scope_for")).toContain(`WHEN ${EVERY} THEN 'all' ELSE 'chart' END`);
    const wanted = body("chart_access_wanted");
    expect(wanted).toContain("WHERE u.authorized IS TRUE AND account_is_clinician(u.account_type::text) AND NOT EXISTS");
    expect(wanted).toContain(`AND u.authorized IS TRUE AND ${EVERY} AND (p_user IS NULL OR u.id = p_user)`);
    expect(flat.match(/account_is_clinician\(/g)?.length).toBe(1);
    expect(flat.match(/account_gets_every_chart\(/g)?.length).toBe(2);
  });

  test("the stored word is read nowhere else in the file, but to see that it changed", () => {
    const mentions = flat.match(/[^ ]*\baccount_type\b[^ ]*/g) ?? [];
    expect(mentions.sort()).toEqual(
      [
        "u.account_type::text,",
        "account_is_clinician(u.account_type::text)",
        "u.account_type::text,",
        "OLD.account_type",
        "NEW.account_type",
        // The trigger on users: UPDATE OF authorized, account_type, email, demo_space.
        "account_type,",
      ].sort(),
    );
  });
});

describe("the stored account words in the live SQL files", () => {
  const WORD = /doctor|clinician|triage/i;

  test("account_words.sql spells them, each once, and compares nothing but the word it is handed", () => {
    // Both words a clinician can be stored under: the one from before the rename first.
    const before = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;
    expect(literals(words).sort()).toEqual([before, CLINICIAN, TRIAGE].sort());
    const code = withoutComments(words).replace(/\s+/g, " ");
    expect(code).toContain(`SELECT coalesce(p_account_type IN ('${before}', '${CLINICIAN}'), false)`);
    expect(code).toContain(`SELECT coalesce(p_is_admin, false) OR coalesce(p_account_type = '${TRIAGE}', false)`);
    // No table is read: the answer depends on the two arguments alone.
    expect(code).not.toMatch(/\b(from|join)\b/i);
    expect(code.match(/LANGUAGE sql STABLE/g)?.length).toBe(2);
  });

  test("no other live SQL file holds a piece of text with one of the words in it", () => {
    expect(LIVE_FILES.length).toBeGreaterThan(6);
    // One kind of care provider is called "Doctor" as well: its key and its name, in the file
    // that writes the built-in kinds. That file holds rows only (no function, no trigger, no
    // comparison: lib/providerKinds/label.guard.test.ts), and a kind is not an account type.
    const physician = BUILTIN_PROVIDER_KINDS[0];
    const KIND_ROWS: Record<string, string[]> = { "provider_kinds.sql": [physician.key, physician.name] };
    for (const name of LIVE_FILES.filter((f) => f !== "account_words.sql")) {
      const found = literals(read(name)).filter((text) => WORD.test(text));
      expect(`${name}: ${JSON.stringify(found)}`).toBe(`${name}: ${JSON.stringify(KIND_ROWS[name] ?? [])}`);
    }
  });

  test("and none builds one: the stored word meets no text operator or pattern outside the helpers", () => {
    // A word put together from pieces, or matched by a pattern, would not be a literal. So:
    // wherever a live file names the column, it hands it to a helper or compares old with new.
    for (const name of LIVE_FILES.filter((f) => f !== "account_words.sql")) {
      const flat = withoutComments(read(name)).replace(/\s+/g, " ");
      const mentions = [...flat.matchAll(/\baccount_type\b(.{0,40})/g)].map((m) => m[1]);
      for (const after of mentions) {
        expect(`${name}: ${after}`).toMatch(/: (::text[,)]| IS NOT DISTINCT FROM NEW\.account_type|, email, demo_space| AND OLD\.email)/);
      }
      expect(`${name}: ${/\b(chr|ascii|convert_from|decode)\s*\(/i.test(flat)}`).toBe(`${name}: false`);
    }
  });

  test("the baseline names the two words once, where the enum is made (the rename changed that line)", () => {
    const baseline = readFileSync(join(WEB, "db", "baseline", "schema.sql"), "utf8");
    const spelled = new RegExp(`'(${CLINICIAN_WORDS.join("|")}|${TRIAGE})'`);
    const lines = baseline.split("\n").filter((line) => spelled.test(line));
    expect(lines).toEqual([`CREATE TYPE "public"."account_type" AS ENUM('${CLINICIAN}', '${TRIAGE}');`]);
  });

  test("the guard reads what it should: a comparison put back into the chart rule is found", () => {
    const put = chartRule.replace("account_is_clinician(u.account_type::text)", `u.account_type::text = '${CLINICIAN}'`);
    expect(put).not.toBe(chartRule);
    expect(literals(put).filter((text) => WORD.test(text))).toEqual([CLINICIAN]);
    const built = chartRule.replace("account_is_clinician(u.account_type::text)", "u.account_type::text LIKE 'Doc' || '%'");
    const flat = withoutComments(built).replace(/\s+/g, " ");
    const odd = [...flat.matchAll(/\baccount_type\b(.{0,40})/g)]
      .map((m) => m[1])
      .filter((after) => !/^(::text[,)]| IS NOT DISTINCT FROM NEW\.account_type|, email, demo_space| AND OLD\.email)/.test(after));
    expect(odd.length).toBe(1);
  });
});

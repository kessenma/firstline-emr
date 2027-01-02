// The specialty tables' migration and SQL file, read as text (the cutover's own migration is
// read in cutoverMigration.test.ts): what the migration itself may
// run, that a fresh install and an upgrade get the same SQL, that nothing in it can write a
// person or a patient, that the built-in rows are the ones code names, and that the tables stay
// out of everything that reaches a phone.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DoctorSpecialties } from "@firstline/shared/constants";
import {
  BUILTIN_SPECIALTY_FIELDS,
  UNSORTED_FIELD_KEY,
  builtinFieldId,
  builtinSpecialtyId,
  specialtyNameKey,
  unsortedSpecialtyId,
  unsortedSpecialtyKey,
} from "./builtin";

const WEB = join(import.meta.dir, "..", "..");
const ROOT = join(WEB, "..", "..");
const MIGRATIONS = join(WEB, "db", "migrations");
const TABLES = ["specialty_fields", "specialties", "user_specialties", "patient_specialties"];

const file = readFileSync(join(MIGRATIONS, "specialties.sql"), "utf8");
const migrationName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_specialty_tables\.sql$/.test(f))!;
const migration = readFileSync(join(MIGRATIONS, migrationName), "utf8");
// The later migration that changed two of the file's functions (the chart rule on the tables).
const laterName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_chart_rule_on_tables\.sql$/.test(f))!;
const later = readFileSync(join(MIGRATIONS, laterName), "utf8");
// The later migration that added built-in rows (the Medicine field, org-modules D7): the two
// INSERT statements of the file, word for word.
const builtinsName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_builtin_medicine_specialties\.sql$/.test(f))!;
const builtins = readFileSync(join(MIGRATIONS, builtinsName), "utf8");

// The cutover's migration: the whole file as it is since, word for word.
const cutoverName = readdirSync(MIGRATIONS).find((f) => /^\d{4}_the_cutover\.sql$/.test(f))!;
const cutover = readFileSync(join(MIGRATIONS, cutoverName), "utf8");

const withoutComments = (sqlText: string) =>
  sqlText
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");

/** The statements a file runs when applied: comments and function bodies taken out. */
const ownStatements = (sqlText: string) => withoutComments(sqlText.replace(/\$\$[\s\S]*?\$\$/g, "'body'"));

describe("the migration that adds the specialty tables", () => {
  test("every statement of the SQL file is word for word in this migration, or in a later one that changed it", () => {
    const statements = (text: string) =>
      text
        .split("--> statement-breakpoint")
        .map((s) => withoutComments(s).trim())
        .filter((s) => s !== "");
    const created = withoutComments(migration);
    const changed = statements(file).filter((s) => !created.includes(s));
    // What the later migrations changed: the two functions that write a person's and a
    // patient's rows (new rows first, then the ones no longer named), the two of rule 3 (they
    // read the two list columns until the cutover dropped them), then the built-in rows.
    expect(changed.map((s) => s.slice(0, s.indexOf("(")))).toEqual([
      'CREATE OR REPLACE FUNCTION "specialties_set_user_rows"',
      'CREATE OR REPLACE FUNCTION "specialties_set_patient_rows"',
      'CREATE OR REPLACE FUNCTION "specialties_name_arrives"',
      'CREATE OR REPLACE FUNCTION "specialties_name_arrived"',
      'INSERT INTO "specialty_fields" ',
      'INSERT INTO "specialties" ',
    ]);
    for (const s of changed.slice(0, 2)) expect(withoutComments(later).includes(s)).toBe(true);
    // The built-in rows' migration holds the two statements and nothing else.
    for (const s of changed.slice(2, 4)) expect(withoutComments(cutover).includes(s)).toBe(true);
    expect(statements(builtins)).toEqual(changed.slice(4));
    expect(builtinsName > laterName).toBe(true);
    // Since the cutover the file is in one migration whole, comments and all: the cutover's.
    expect(cutover.includes(file.trimEnd())).toBe(true);
    expect(cutoverName > builtinsName).toBe(true);
    // What the cutover took out of the file: the copy from the two list columns.
    for (const gone of ["specialties_copy_user", "specialties_copy_patient", "specialties_in_step", "specialties_rebuild_holdings"]) {
      expect(migration).toContain(`"${gone}"`);
      expect(withoutComments(file)).not.toContain(gone);
    }
    // The later migration comes after this one.
    expect(laterName > migrationName).toBe(true);
  });

  test("a fresh install applies the SQL file after the baseline, after the chart rule's and the spaces' files", () => {
    const script = readFileSync(join(WEB, "scripts", "check-migrations.ts"), "utf8");
    const list = script.slice(script.indexOf("const POST_BASELINE_FILES"));
    const files = [...list.slice(0, list.indexOf("];")).matchAll(/"([\w.-]+\.sql)"/g)].map((m) => m[1]);
    expect(files).toContain("specialties.sql");
    expect(files.indexOf("specialties.sql")).toBeGreaterThan(files.indexOf("chart_sync_scope.sql"));
    expect(files.indexOf("specialties.sql")).toBeGreaterThan(files.indexOf("demo_spaces.sql"));
  });

  test("creates the four tables, each with a primary key", () => {
    const own = ownStatements(migration);
    for (const table of TABLES) {
      const start = own.indexOf(`CREATE TABLE "${table}"`);
      expect(start).toBeGreaterThan(-1);
      const body = own.slice(start, own.indexOf(");", start));
      expect(body).toMatch(/"id" uuid PRIMARY KEY/);
    }
    expect((own.match(/CREATE TABLE/g) ?? []).length).toBe(4);
  });

  test("its own statements change, remove or re-shape nothing that exists", () => {
    const own = ownStatements(migration);
    // Outside function bodies: no row of an existing table is written, nothing is removed,
    // and no existing table is altered. (ALTER TABLE appears only to add the new tables'
    // foreign keys.)
    expect(own).not.toMatch(/\bupdate\s+"?[\w.]+"?\s+(\w+\s+)?set\b/i);
    expect(own).not.toMatch(/\bdelete\s+from\b/i);
    expect(own).not.toMatch(/\b(drop|truncate|rename)\b/i);
    const altered = [...own.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]);
    expect(new Set(altered)).toEqual(new Set(["specialties", "user_specialties", "patient_specialties"]));
    const inserted = [...own.matchAll(/INSERT INTO "(\w+)"/g)].map((m) => m[1]);
    expect(inserted).toEqual(["specialty_fields", "specialties"]);
    // The one call it makes is the backfill, which writes only the new tables.
    expect(own.match(/SELECT "specialties_rebuild_holdings"\(\);/g)?.length).toBe(1);
    expect(own.match(/\bSELECT\b/g)?.length).toBe(2); // the built-in specialties' INSERT … SELECT, and the backfill
  });

  test("says why it may be applied on deploy, and what that lets through", () => {
    expect(migration).toMatch(/^-- gate: allow-auto-apply — .{40,}/m);
    // What the deploy gate would stop on without that line: statements inside the functions.
    // Every one of them names one of the four new tables.
    const bodies = [...withoutComments(file).matchAll(/\$\$([\s\S]*?)\$\$/g)].map((m) => m[1]).join("\n");
    const deletes = [...bodies.matchAll(/\bDELETE\s+FROM\s+(\w+)/gi)].map((m) => m[1]);
    const updates = [...bodies.matchAll(/\bUPDATE\s+(\w+)\s+(?:\w+\s+)?SET\b/gi)].map((m) => m[1]);
    expect(deletes.sort()).toEqual(
      ["patient_specialties", "patient_specialties", "specialties", "user_specialties", "user_specialties"].sort(),
    );
    // A person's rows follow their demo space; an `unsorted` specialty steps aside (rule 3).
    expect(updates.sort()).toEqual(["specialties", "user_specialties"]);
  });
});

describe("the file writes the four tables and nothing else (there is no copy since the cutover)", () => {
  const code = withoutComments(file);

  test("no statement in the file, inside a function or outside, writes users or patients", () => {
    expect(code).not.toMatch(/\bupdate\s+(only\s+)?"?(users|patients)\b/i);
    expect(code).not.toMatch(/\b(insert\s+into|delete\s+from|merge\s+into|truncate(\s+table)?)\s+"?(users|patients)\b/i);
    // Every write names one of the four tables.
    const written = [
      ...code.matchAll(/\b(?:INSERT\s+INTO|DELETE\s+FROM)\s+"?(\w+)/gi),
      ...code.matchAll(/\bUPDATE\s+"?(\w+)"?\s+(?:\w+\s+)?SET\b/gi),
    ].map((m) => m[1]);
    expect(new Set(written)).toEqual(new Set(TABLES));
    // No dynamic SQL, and no call into another file's functions.
    expect(code).not.toMatch(/\bEXECUTE\s+(format|'|\$)/i);
    expect(code).not.toMatch(/\b(chart_access|chart_sync|demo_space_|demo_copy)\w*\s*\(/i);
  });

  test("one trigger is left on users, none on patients: a person's rows follow their demo space", () => {
    const triggers = [...code.matchAll(/CREATE OR REPLACE TRIGGER "(\w+)"\s+(BEFORE|AFTER) ([A-Z ]+?)(?: OF "\w+")? ON "(\w+)"[\s\S]*?EXECUTE FUNCTION "(\w+)"\(\);/g)].map(
      (m) => ({ name: m[1], when: m[2], events: m[3], table: m[4], fn: m[5] }),
    );
    expect(triggers.filter((t) => t.table === "users" || t.table === "patients")).toEqual([
      { name: "a_specialties_space_of_user", when: "AFTER", events: "UPDATE", table: "users", fn: "specialties_space_of_user" },
    ]);
    // No function in the file reads a column of users or patients but the id and the space.
    expect(code).not.toMatch(/\b(NEW|OLD|u|p)\."?(doctor_specialty|specialties)\b/);
    // On the four tables: a row is filled in before it lands, and the catalogue's two.
    expect(triggers.filter((t) => TABLES.includes(t.table)).map((t) => `${t.table} ${t.when} ${t.fn}`)).toEqual([
      "user_specialties BEFORE specialties_fill_user_row",
      "patient_specialties BEFORE specialties_fill_patient_row",
      "specialties BEFORE specialties_name_arrives",
      "specialties AFTER specialties_name_arrived",
      "specialties AFTER specialties_name_arrived",
    ]);
    expect(triggers.length).toBe(6);
  });

  test("its trigger sorts before the chart rule's on the same table", () => {
    const chart = readFileSync(join(MIGRATIONS, "chart_sync_scope.sql"), "utf8");
    const theirs = [...chart.matchAll(/CREATE OR REPLACE TRIGGER (\w+)\s+AFTER [^\n]* ON (users|patients)\b/g)].map((m) => m[1]);
    expect(theirs.sort()).toEqual(["chart_access_patients", "chart_access_users"]);
    const ours = [...code.matchAll(/CREATE OR REPLACE TRIGGER "(\w+)"\s+AFTER [A-Z ]+ ON "(?:users|patients)"/g)].map((m) => m[1]);
    expect(ours.length).toBe(1);
    for (const name of ours) for (const other of theirs) expect(name < other).toBe(true);
  });

  test("there is no switch to turn it off and nothing kept between transactions", () => {
    expect(code).not.toMatch(/set_config|current_setting/i);
    expect(code).not.toMatch(/\bSET\s+(SESSION\s+|LOCAL\s+)?\w+\s*(=|TO)\b/i);
  });

  test("neither file touches the sync publication", () => {
    for (const text of [migration, file]) {
      expect(text).not.toMatch(/publication/i);
      expect(text).not.toMatch(/replica\s+identity/i);
    }
  });
});

describe("the built-in fields and specialties", () => {
  test("the SQL file writes exactly the rows code names", () => {
    for (const field of BUILTIN_SPECIALTY_FIELDS) {
      expect(file).toContain(
        `(md5('firstline:specialty_field:${field.key}')::uuid, '${field.key}', '${field.name}', ${field.beta}, ${field.inUse}, ${field.sort})`,
      );
      for (const s of field.specialties) {
        expect(file).toContain(`('${field.key}', '${s.key}', '${s.name}', ${s.sort})`);
      }
    }
    const valuesBlock = file.slice(file.indexOf("FROM (VALUES"), file.indexOf(") AS v(field, key, name, sort)"));
    const specialtyRows = valuesBlock.match(/^\s+\('/gm) ?? [];
    expect(specialtyRows.length).toBe(BUILTIN_SPECIALTY_FIELDS.flatMap((f) => f.specialties).length);
    expect(BUILTIN_SPECIALTY_FIELDS.map((f) => f.key)).toEqual(["orthopedics", "anesthesia", "mental_health", "medicine", "unsorted"]);
  });

  test("the built-in rows' migration only adds rows, and leaves rows that exist alone", () => {
    const own = ownStatements(builtins);
    expect([...own.matchAll(/INSERT INTO "(\w+)"/g)].map((m) => m[1])).toEqual(["specialty_fields", "specialties"]);
    expect(own.match(/ON CONFLICT DO NOTHING;/g)?.length).toBe(2);
    expect(own).not.toMatch(/\b(update|delete|drop|truncate|rename|alter|create)\b/i);
    // Its header cites the source of the names.
    expect(builtins).toContain("SI 2010/473");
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
    }
    const names = (key: string) => BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === key)!.specialties.map((s) => s.name);
    expect(names("anesthesia")).toEqual(["Anesthesia"]);
    expect(names("mental_health")).toEqual(["Mental health", "Psychiatry", "Psychotherapy"]);
  });

  test("medicine arrives not in use and without the Beta mark, with the eight names Kyle approved (ORG12, ORG21)", () => {
    const medicine = BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === "medicine")!;
    expect(medicine).toMatchObject({ name: "Medicine", inUse: false, beta: false });
    expect(medicine.specialties.map((s) => s.name)).toEqual([
      "Family medicine",
      "Internal medicine",
      "Pediatrics",
      "Obstetrics and gynecology",
      "Dermatology",
      "Rheumatology",
      "Endocrinology and diabetes",
      "Cardiology",
    ]);
  });

  test("keys added after the first built-ins carry their field (pediatrics is Pediatric Orthopedics)", () => {
    for (const field of BUILTIN_SPECIALTY_FIELDS.filter((f) => f.key === "medicine" || f.key === "mental_health")) {
      for (const s of field.specialties.filter((x) => x.key !== field.key)) expect(s.key.startsWith(`${field.key}_`)).toBe(true);
    }
    expect(BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === "orthopedics")!.specialties.find((s) => s.key === "pediatrics")!.name).toBe(
      "Pediatric Orthopedics",
    );
  });

  test("`unsorted` is empty, not in use, and the file gives a name its specialty the way code works it out", () => {
    const unsorted = BUILTIN_SPECIALTY_FIELDS.find((f) => f.key === UNSORTED_FIELD_KEY)!;
    expect(unsorted).toMatchObject({ inUse: false, beta: false, specialties: [] });
    // `norm` is the md5 of the name as names are compared (specialty_names in the file).
    expect(file).toContain("SELECT md5(lower(btrim(n.name, E' \\t\\r\\n'))) AS norm,");
    expect(file).toContain("SELECT md5('firstline:specialty:unsorted:' || norm)::uuid");
    expect(file).toContain("'unsorted:' || n.norm, n.name, true, 0, now()");
    expect(specialtyNameKey("  Cardiology \t\r\n")).toBe("cardiology");
    expect(unsortedSpecialtyKey(" CARDIOLOGY")).toBe(unsortedSpecialtyKey("cardiology"));
    expect(unsortedSpecialtyId("Cardiology")).toBe(builtinSpecialtyId(unsortedSpecialtyKey("cardiology")));
    expect(unsortedSpecialtyId("Cardiology")).not.toBe(unsortedSpecialtyId("Cardiology 2"));
  });

  test("keys and names are unique, and ids come from the key", () => {
    const all = BUILTIN_SPECIALTY_FIELDS.flatMap((f) => f.specialties);
    expect(new Set(all.map((s) => s.key)).size).toBe(all.length);
    expect(new Set(all.map((s) => specialtyNameKey(s.name))).size).toBe(all.length);
    expect(builtinFieldId("orthopedics")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(builtinSpecialtyId("spine")).not.toBe(builtinSpecialtyId("hand"));
    expect(builtinSpecialtyId("anesthesia")).not.toBe(builtinFieldId("anesthesia"));
  });
});

describe("the specialty tables reach phones since the cutover, and decide nothing there", () => {
  const rules = readFileSync(join(ROOT, "apps", "powersync-server", "config", "sync-rules.yaml"), "utf8");
  const statements = rules
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
  /** Each bucket's text, split into its parameter queries and its data queries. */
  const buckets = statements
    .split(/^  (?=[a-z_0-9]+:\s*$)/m)
    .slice(1)
    .map((text) => {
      const name = text.slice(0, text.indexOf(":"));
      const data = text.indexOf("\n    data:");
      return { name, parameters: text.slice(0, data), data: text.slice(data) };
    });

  test("the sync rules send them in these buckets, as data; no parameter query names one", () => {
    expect(buckets.length).toBe(25);
    const sent: string[] = [];
    for (const bucket of buckets) {
      for (const table of TABLES) {
        // A parameter query decides which buckets an account gets: none reads these tables.
        expect(`${bucket.name} parameters name ${table}: ${new RegExp(`\\b${table}\\b`).test(bucket.parameters)}`).toBe(
          `${bucket.name} parameters name ${table}: false`,
        );
        if (new RegExp(`\\bFROM ${table}\\b`).test(bucket.data)) sent.push(`${bucket.name}/${table}`);
      }
    }
    expect(sent.sort()).toEqual(
      [
        "user_data/user_specialties",
        "global/user_specialties",
        "staff_directory/user_specialties",
        "org_reference/patient_specialties",
        "org_reference/specialty_fields",
        "org_reference/specialties",
        "demo_space/patient_specialties",
        "demo_space/user_specialties",
        "demo_admin/user_specialties",
        "demo_org/specialty_fields",
        "demo_org/specialties",
      ].sort(),
    );
    // No condition of any query names one either: they are sent, never asked.
    expect(statements).not.toMatch(/\bWHERE\b[^\n]*\b(specialty_fields|specialties|user_specialties|patient_specialties)\b/);
    expect(statements).not.toMatch(/\bJOIN\b/i);
  });

  test("rows of people and patients are sent with their space's rule, like the rows they belong to", () => {
    const where = (bucket: string, table: string) => {
      const text = buckets.find((b) => b.name === bucket)!.data;
      const from = text.indexOf(`FROM ${table}\n`);
      return text.slice(from, text.indexOf("\n\n", from) === -1 ? undefined : text.indexOf("\n\n", from)).split("WHERE ")[1].trim();
    };
    expect(where("user_data", "user_specialties")).toBe("user_id = bucket.user_id");
    expect(where("global", "user_specialties")).toBe("bucket.global_id = 'global' AND demo_space IS NULL");
    expect(where("staff_directory", "user_specialties")).toBe("bucket.dir_id = 'staff' AND demo_space IS NULL");
    expect(where("demo_admin", "user_specialties")).toBe("bucket.admin_id = 'admin' AND demo_space IS NULL");
    expect(where("demo_space", "user_specialties")).toBe("demo_space = bucket.space");
    expect(where("org_reference", "patient_specialties")).toBe("bucket.org_id = 'org' AND demo_space IS NULL");
    expect(where("demo_space", "patient_specialties")).toBe("demo_space = bucket.space");
  });

  test("the phone's schema has the four, and no list column on a person or a patient", () => {
    const schema = readFileSync(join(ROOT, "apps", "mobile", "src", "db", "powerSyncSchema.ts"), "utf8");
    for (const table of TABLES) expect(schema).toMatch(new RegExp(`const ${table} = new Table`));
    expect(schema).toMatch(/const patients = new Table/);
    expect(schema).not.toMatch(/^\s+doctor_specialty: column/m);
    // `specialties` is a column of the local drafts table only.
    expect(schema.match(/^\s+specialties: column\.text/gm)?.length).toBe(1);
  });

  test("on the server the chart rule alone reads them: the two tables of rows, never the catalogue; the demo's spaces name none", () => {
    const chartRule = withoutComments(readFileSync(join(MIGRATIONS, "chart_sync_scope.sql"), "utf8"));
    // Read: one join each, inside chart_access_wanted. Never written by the chart rule.
    expect(chartRule.match(/\bJOIN user_specialties\b/g)?.length).toBe(1);
    expect(chartRule.match(/\bJOIN patient_specialties\b/g)?.length).toBe(1);
    expect(chartRule).not.toMatch(/\b(insert\s+into|update|delete\s+from)\s+"?(user|patient)_specialties\b/i);
    // Its triggers on them: rows added, removed, moved.
    for (const table of ["user_specialties", "patient_specialties"]) {
      expect(chartRule.match(new RegExp(`\\bON ${table}\\b`, "g"))?.length).toBe(3);
    }
    for (const catalogue of ["specialty_fields", "specialties s", "FROM specialties", "JOIN specialties", "retired_at"]) {
      expect(`${catalogue}: ${chartRule.includes(catalogue)}`).toBe(`${catalogue}: false`);
    }
    // And it no longer reads the two columns of names.
    expect(chartRule).not.toMatch(/doctor_specialty|\.specialties\b|unnest\(/);
    const spaces = readFileSync(join(MIGRATIONS, "demo_spaces.sql"), "utf8");
    for (const table of TABLES) expect(`demo_spaces.sql: ${spaces.includes(table)}`).toBe("demo_spaces.sql: false");
  });
});

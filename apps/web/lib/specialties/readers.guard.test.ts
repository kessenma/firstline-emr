// Server code asks one module which specialties a person or a patient holds
// (lib/specialties/read.ts) and writes them through one module (lib/specialties/assign.ts;
// plan docs/features/specialties-and-demo-entry, phase G5). This test reads every TypeScript
// source file of apps/web outside lib/specialties/ and fails when one of them reads or writes
// `users.doctor_specialty` or `patients.specialties` itself and is not on the list in
// readers.allow.ts, which gives each exception a reason and an exact count.
//
// Why: a row of user_specialties or patient_specialties is chart access, so a list is
// written in one place, where names are checked; and the cutover drops the two columns, so
// whatever goes through the two modules needs no change that day.
//
// How it reads the code: with the TypeScript parser, so comments never count. It looks for
//
//   column    the Drizzle field: `users.doctorSpecialty`, `patients.specialties`, also on a
//             name the file gave the table with `alias(users, ...)` or under a namespace
//             (`schema.users`, `t.users`)
//   columns   a relational query asking for it: `columns: { doctorSpecialty: true }`
//   text      SQL written out: any text that names `doctor_specialty`, or names `specialties`
//             as a column beside `patients` (`FROM specialties` and `JOIN specialties` are the
//             catalogue table and do not count). A raw UPDATE or INSERT of a list is such text.
//   name      `doctor_specialty` as a property name (a column map)
//   write     the field in what a statement writes: a key of the object handed to `.set(...)`
//             or `.values(...)` of the two tables
//   assigned  `something.doctorSpecialty = ...` or `something.specialties = ...`: an object
//             built up for a statement, as most writers did before they moved
//
// What it cannot see, said plainly: a query that returns whole rows (`select()` without a
// list, `findFirst` without `columns`, `returning()`) reads the column without naming it, and
// a statement that copies whole rows (`{ ...row }`, `insert ... select`) writes it without
// naming it. The reads that handed the list on were moved by hand; the writes of that kind
// are named in WRITES_NOT_THROUGH_ASSIGN with a reason, and a test holds that list. The day
// the columns go, the compiler finds any use of the field that is left.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum";
import { BUILTIN_SPECIALTY_FIELDS } from "./builtin";
import { ANESTHESIA_SPECIALTY_NAME } from "@firstline/shared/anesthesia";
import { ALLOWED_LIST_USES, ROUTES_THROUGH_ASSIGN, WRITES_NOT_THROUGH_ASSIGN, type ListUseKind } from "./readers.allow";

const WEB = join(import.meta.dir, "..", "..");
const SKIP_DIRS = new Set(["node_modules", ".next", "public", "coverage", "dist", "migrations", "baseline", "docs"]);
const MODULE_DIR = "lib/specialties/";

export interface Finding {
  file: string;
  line: number;
  kind: ListUseKind;
  text: string;
}

const isTestFile = (rel: string) =>
  /\.(test|spec)\.tsx?$/.test(rel) || rel.includes("/__tests__/") || rel.includes("/__fixtures__/");

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

/** `schema.users`, `t.users`: the table under a namespace import. */
const QUALIFIER = /^[A-Za-z_$][\w$]*\./;

const FIELD_OF = { users: "doctorSpecialty", patients: "specialties" } as const;
type TableName = keyof typeof FIELD_OF;

/** `specialties` named as a column: not right after FROM, JOIN, INTO, UPDATE or TABLE. */
function namesTheColumn(text: string): boolean {
  if (/\bdoctor_specialty\b/.test(text)) return true;
  if (!/\bpatients\b/.test(text)) return false;
  for (const match of text.matchAll(/\bspecialties\b/g)) {
    const before = text.slice(0, match.index).trimEnd();
    if (!/\b(from|join|into|update|table|only)$/i.test(before)) return true;
  }
  return false;
}

export function findListUses(file: string, source: string): Finding[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Finding[] = [];
  const add = (node: ts.Node, kind: ListUseKind) =>
    out.push({
      file,
      line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
      kind,
      text: node.getText(sf).replace(/\s+/g, " ").slice(0, 80),
    });

  // The names this file gives the two tables: themselves, and aliases made with alias(...).
  const names: Record<string, TableName> = { users: "users", patients: "patients" };
  const collect = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      /^(alias|aliasedTable)$/.test(node.initializer.expression.getText(sf))
    ) {
      const of = node.initializer.arguments[0]?.getText(sf).replace(QUALIFIER, "");
      if (of === "users" || of === "patients") names[node.name.text] = of;
    }
    ts.forEachChild(node, collect);
  };
  collect(sf);

  const keyName = (property: ts.ObjectLiteralElementLike) =>
    property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : undefined;
  /** The table a `.set(...)` or `.values(...)` writes: the nearest insert(...) or update(...) before it. */
  const writtenTable = (call: ts.CallExpression): TableName | undefined => {
    let at: ts.Expression = call.expression;
    while (ts.isPropertyAccessExpression(at) || ts.isCallExpression(at)) {
      if (ts.isCallExpression(at) && ts.isPropertyAccessExpression(at.expression) && /^(insert|update)$/.test(at.expression.name.text)) {
        const table = at.arguments[0]?.getText(sf).replace(QUALIFIER, "");
        return table ? names[table] : undefined;
      }
      at = at.expression;
    }
    return undefined;
  };
  const written = new Set<ts.Node>();

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(set|values)$/.test(node.expression.name.text)) {
      const table = writtenTable(node);
      const walk = (value: ts.Node) => {
        if (ts.isObjectLiteralExpression(value)) {
          for (const property of value.properties) {
            if (table && keyName(property) === FIELD_OF[table]) {
              written.add(property);
              add(property, "write");
            }
          }
        } else if (ts.isConditionalExpression(value)) {
          walk(value.whenTrue);
          walk(value.whenFalse);
        } else if (ts.isParenthesizedExpression(value) || ts.isAsExpression(value)) {
          walk(value.expression);
        }
      };
      if (node.arguments[0]) walk(node.arguments[0]);
    }
    if (ts.isPropertyAccessExpression(node)) {
      const table = names[node.expression.getText(sf).replace(QUALIFIER, "")];
      if (table && node.name.text === FIELD_OF[table]) add(node, "column");
    }
    if (ts.isPropertyAssignment(node) && keyName(node) === "columns" && ts.isObjectLiteralExpression(node.initializer)) {
      for (const property of node.initializer.properties) {
        const key = keyName(property);
        if (key === "doctorSpecialty") add(property, "columns");
        if (key === "specialties") {
          // Only for `patients`: a draft has a list of its own.
          let up: ts.Node | undefined = node;
          while (up && !(ts.isCallExpression(up) && /\.query\./.test(up.expression.getText(sf)))) up = up.parent;
          if (!up || !/\.query\.patientDrafts\./.test((up as ts.CallExpression).expression.getText(sf))) add(property, "columns");
        }
      }
    }
    // `something.doctorSpecialty = ...` or `something.specialties = ...`: an object being
    // built for a statement, as the writers did before they moved behind assign.ts.
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      (node.left.name.text === "doctorSpecialty" || node.left.name.text === "specialties")
    ) {
      add(node, "assigned");
    }
    if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) && keyName(node) === "doctor_specialty") {
      add(node, "name");
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!ts.isImportDeclaration(node.parent) && namesTheColumn(node.text)) add(node, "text");
    }
    if (ts.isTemplateExpression(node)) {
      const text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ? ");
      if (namesTheColumn(text)) add(node, "text");
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

const all: Finding[] = [];
const scanned: string[] = [];
for (const full of sourceFiles(WEB)) {
  const rel = relative(WEB, full);
  if (isTestFile(rel) || rel.startsWith(MODULE_DIR)) continue;
  scanned.push(rel);
  all.push(...findListUses(rel, readFileSync(full, "utf8")));
}

describe("nothing outside lib/specialties/ reads the two lists itself", () => {
  test("the scan reads the app: routes, libraries, scripts, screens, the schema", () => {
    expect(scanned.length).toBeGreaterThan(1500);
    for (const part of ["app/api/", "lib/", "scripts/", "components/", "db/schema/", "utils/"]) {
      expect(`${part}: ${scanned.some((file) => file.startsWith(part))}`).toBe(`${part}: true`);
    }
    expect(scanned.some((file) => file.startsWith(MODULE_DIR))).toBe(false);
  });

  test("every use is on the list, with the count the list gives", () => {
    const found = new Map<string, Finding[]>();
    for (const finding of all) {
      const key = `${finding.file} | ${finding.kind}`;
      found.set(key, [...(found.get(key) ?? []), finding]);
    }
    const allowed = new Map(ALLOWED_LIST_USES.map((entry) => [`${entry.file} | ${entry.kind}`, entry]));
    const problems: string[] = [];
    for (const [key, findings] of found) {
      const entry = allowed.get(key);
      if (!entry) {
        problems.push(...findings.map((f) => `${f.file}:${f.line} (${f.kind}) ${f.text}: ask lib/specialties/read.ts`));
      } else if (entry.count !== findings.length) {
        problems.push(`${key}: the list says ${entry.count}, the file has ${findings.length} (lines ${findings.map((f) => f.line).join(", ")})`);
      }
    }
    for (const key of allowed.keys()) {
      if (!found.has(key)) problems.push(`${key}: on the list, but the file has none any more: take the entry out`);
    }
    expect(problems).toEqual([]);
  });

  test("every entry says why, once", () => {
    for (const entry of ALLOWED_LIST_USES) {
      expect(`${entry.file}: ${entry.why.length > 20}`).toBe(`${entry.file}: true`);
    }
    const keys = ALLOWED_LIST_USES.map((entry) => `${entry.file} | ${entry.kind}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("a list is written through lib/specialties/assign.ts", () => {
  test("every route that takes a list checks it and writes it there", () => {
    expect(ROUTES_THROUGH_ASSIGN.length).toBeGreaterThanOrEqual(11);
    for (const route of ROUTES_THROUGH_ASSIGN) {
      const source = readFileSync(join(WEB, route.file), "utf8");
      expect(`${route.file} imports it: ${source.includes('from "@/lib/specialties/assign"') || source.includes("lib/specialties/assign'")}`).toBe(
        `${route.file} imports it: true`,
      );
      for (const call of route.calls) {
        expect(`${route.file} calls ${call}: ${source.includes(`${call}(`)}`).toBe(`${route.file} calls ${call}: true`);
      }
    }
  });

  test("the writes that do not go through it: each is named, with its reason, and still there", () => {
    for (const writer of WRITES_NOT_THROUGH_ASSIGN) {
      const source = readFileSync(join(WEB, writer.file), "utf8");
      expect(`${writer.file}: ${writer.why.length > 40}`).toBe(`${writer.file}: true`);
      for (const needs of writer.holds) {
        expect(`${writer.file} holds ${needs}: ${source.includes(needs)}`).toBe(`${writer.file} holds ${needs}: true`);
      }
    }
    // A statement that names the field, or an object built with it, is one of them.
    const named = new Set(WRITES_NOT_THROUGH_ASSIGN.map((writer) => writer.file));
    for (const finding of all.filter((f) => f.kind === "write")) {
      expect(`${finding.file}: ${named.has(finding.file)}`).toBe(`${finding.file}: true`);
    }
  });

  test("the demo seed, which writes its lists itself, gives only specialties of a field in use", () => {
    // lib/demo/seed.ts names specialties as `S.<NAME>` of the compiled list; every name of
    // that list is a built-in specialty of a field in use on a new server.
    const seed = readFileSync(join(WEB, "lib", "demo", "seed.ts"), "utf8");
    expect(seed).toContain('import { DoctorSpecialtyList as S } from "@/data/doctorSpecialty.enum";');
    const inUse = new Set(
      BUILTIN_SPECIALTY_FIELDS.filter((field) => field.inUse).flatMap((field) => field.specialties.map((s) => s.name)),
    );
    const compiled = DoctorSpecialtyList as Record<string, string>;
    for (const name of Object.values(compiled)) expect(`${name}: ${inUse.has(name)}`).toBe(`${name}: true`);
    const lists = [...seed.matchAll(/\bspecialties: \[([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean);
    expect(lists.length).toBeGreaterThan(15);
    // One named exception: the demo's anesthesia clinician (the account the entry's Anesthesia
    // field copies) holds the Anesthesia field's one specialty, a field that is Beta and not in
    // use on a new server. Holding it needs no field in use (the chart rule and the anesthesia
    // record read the held rows); a visitor's copy keeps it from the seed, never through a write.
    const anesthesia = BUILTIN_SPECIALTY_FIELDS.find((field) => field.key === "anesthesia")!;
    expect(anesthesia.specialties.map((s) => s.name)).toEqual([ANESTHESIA_SPECIALTY_NAME]);
    expect(lists.filter((list) => list === "ANESTHESIA_SPECIALTY_NAME")).toHaveLength(1);
    for (const list of lists) {
      if (list === "ANESTHESIA_SPECIALTY_NAME") continue;
      for (const item of list.split(",").map((part) => part.trim()).filter(Boolean)) {
        expect(`${item}: ${/^S\.[A-Z_]+$/.test(item) && item.slice(2) in compiled}`).toBe(`${item}: true`);
      }
    }
    // And nowhere else in the seed is a list given: the staff's and the patients' lists are
    // each written once, as rows, through the one function that takes built-in names only.
    expect(seed.match(/heldRows\("user_specialties", s\.key, s\.specialties \?\? \[\]\)/g)?.length).toBe(1);
    expect(seed.match(/heldRows\("patient_specialties", patientId, p\.specialties\)/g)?.length).toBe(1);
    expect(seed.match(/\bheldRows\(/g)?.length).toBe(2);
    expect(seed.match(/\.insert\(t\.(userSpecialties|patientSpecialties)\)/g)?.length).toBe(2);
    // Besides those: the names kept beside each seeded account, and the specialty text of two orders.
    expect(seed.match(/\bdoctorSpecialty: /g)?.length).toBe(4);
  });
});

describe("the guard finds what it should", () => {
  const kinds = (source: string) => findListUses("probe.ts", source).map((f) => f.kind);

  test("the Drizzle fields, also under an alias and through `schema.`", () => {
    expect(kinds("db.select({ a: users.doctorSpecialty }).from(users)")).toEqual(["column"]);
    expect(kinds("db.select({ a: patients.specialties }).from(patients)")).toEqual(["column"]);
    expect(kinds("const holder = alias(users, 'holder'); eq(holder.doctorSpecialty, x)")).toEqual(["column"]);
    expect(kinds("isNotNull(schema.patients.specialties)")).toEqual(["column"]);
    expect(kinds("sql`${specialty} = ANY(${users.doctorSpecialty})`")).toEqual(["column"]);
    // Not the tables' fields: a draft's list, a session, a row someone else read.
    expect(kinds("patientDrafts.specialties; session.doctorSpecialty; row.specialties; user.doctorSpecialty")).toEqual([]);
  });

  test("a relational query's column list", () => {
    expect(kinds("db.query.users.findFirst({ columns: { id: true, doctorSpecialty: true } })")).toEqual(["columns"]);
    expect(kinds("db.query.notes.findMany({ with: { patient: { columns: { specialties: true } } } })")).toEqual(["columns"]);
    expect(kinds("db.query.patientDrafts.findFirst({ columns: { specialties: true } })")).toEqual([]);
  });

  test("SQL written out, and the column's name as a key", () => {
    expect(kinds('client.query("select doctor_specialty from users")')).toEqual(["text"]);
    expect(kinds("sql`select p.specialties from patients p where ${id} = p.id`")).toEqual(["text"]);
    expect(kinds('client.query("select id from patients where $1 = any(specialties)")')).toEqual(["text"]);
    expect(kinds('const map = { doctor_specialty: "doctorSpecialty" }')).toEqual(["name"]);
    // The catalogue table, and the two tables of rows, are not the column.
    expect(kinds('client.query("select name from specialties s join patient_specialties ps on ps.specialty_id = s.id join patients p on p.id = ps.patient_id")')).toEqual([]);
  });

  test("an object built up for a statement, and a table under a namespace", () => {
    expect(kinds("updateData.specialties = [specialty]; userData.doctorSpecialty = list;")).toEqual(["assigned", "assigned"]);
    expect(kinds("db.insert(t.users).values({ email, doctorSpecialty: [] })")).toEqual(["write"]);
    expect(kinds("db.select({ a: t.patients.specialties }).from(t.patients)")).toEqual(["column"]);
    expect(kinds("const held = row.specialties; if (a.doctorSpecialty === b) {}")).toEqual([]);
  });

  test("a statement that writes the field", () => {
    expect(kinds("db.update(users).set({ doctorSpecialty: [], updatedAt: now })")).toEqual(["write"]);
    expect(kinds("tx.insert(patients).values({ firstName, specialties })")).toEqual(["write"]);
    expect(kinds("tx.update(users).set(a ? { accountType } : { doctorSpecialty: list })")).toEqual(["write"]);
    expect(kinds("db.insert(patientDrafts).values({ specialties })")).toEqual([]);
  });
});

// Staff read "Clinician" where they used to read "Doctor" (plan
// docs/features/specialties-and-demo-entry, D9 and phase W1). This test reads every source file
// of packages/shared/src and apps/web and fails when a text people read says "doctor" and is
// not on the list in clinicianWord.allow.ts, which names each exception with its reason.
//
// What it looks at: string literals, template strings and JSX text, found with the TypeScript
// parser (so comments, names of variables and types are never looked at).
//
// What it leaves alone, because nobody reads it as a word:
//   - module paths (imports), type positions, and what is passed to console.*;
//   - tokens joined to other characters with - _ / or @: routes ("/api/doctors/…",
//     "doctor-notes"), CSS ("--color-doctor-primary", "role-doctor"), ids ("all-doctors",
//     "allowed-non-doctor"), e-mail addresses;
//   - a literal that is the one word `doctor` or `doctors` in lower case, and that word in
//     quotes inside a longer string (SQL): role words, speakers and keys the code compares
//     or sends;
//   - the stored account type `Doctor` where the code compares, lists, sends or stores it.
//     Anywhere else the capitalised word counts as text and must be on the list.
//
// Not scanned: apps/web/db (the schema), apps/web/scripts (run by whoever operates the server),
// tests and fixtures. The phone and the docs have their own phases.
//
// A new string that says "doctor": use "clinician" if staff read it and it names the kind of
// account. If it means a physician, is read by a patient, or is a stored or exported value,
// add it to the list with the reason.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { ALLOWED_DOCTOR_TEXTS } from "./clinicianWord.allow";

const ROOT = join(import.meta.dir, "..", "..", "..");
const SCAN = ["packages/shared/src", "apps/web"];
const SKIP_DIRS = new Set(["node_modules", ".next", "public", "__fixtures__", "coverage", "dist"]);
const SKIP_PATHS = ["apps/web/db/", "apps/web/scripts/", "apps/web/lib/clinicianWord.allow.ts"];

const WORD = /\bdoctors?\b/i;
// A token where the word is joined to something: a path, a CSS name, an id, an address.
const JOINED = /[\w\-/.@:[\]()$%{}*]*(?:[-_/]doctors?|doctors?[-_/@])[\w\-/.@:[\]()$%{}*]*/gi;
// The lower-case word in quotes inside a string: a value in SQL or in a message about values.
const QUOTED_VALUE = /'doctors?'/g;
const STORED_NAMES = /^(accountType|account_type|accountTypes|authAccountType|userType|newType|oldType)$/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const rel = relative(ROOT, full);
    if (statSync(full).isDirectory()) {
      if (!SKIP_PATHS.some((p) => `${rel}/`.startsWith(p))) sourceFiles(full, out);
    } else if (
      /\.tsx?$/.test(name) &&
      !/\.(test|spec)\.tsx?$/.test(name) &&
      !name.endsWith(".d.ts") &&
      !SKIP_PATHS.includes(rel)
    ) {
      out.push(full);
    }
  }
  return out;
}

export interface Finding {
  file: string;
  line: number;
  text: string;
}

/** Is this exact `Doctor` literal the stored value, used as a value? */
function isStoredValueUse(node: ts.Node): boolean {
  let child: ts.Node = node;
  let parent = node.parent;
  // Through `a ? "Doctor" : b`, `("Doctor")`, `"Doctor" as const`.
  while (
    parent &&
    (ts.isConditionalExpression(parent) ||
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isSatisfiesExpression(parent))
  ) {
    child = parent;
    parent = parent.parent;
  }
  if (!parent) return false;
  if (ts.isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    if (
      op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      op === ts.SyntaxKind.EqualsEqualsToken ||
      op === ts.SyntaxKind.ExclamationEqualsToken
    ) {
      return true;
    }
    return op === ts.SyntaxKind.EqualsToken && STORED_NAMES.test(parent.left.getText());
  }
  if (ts.isCaseClause(parent) || ts.isArrayLiteralExpression(parent)) return true;
  if (ts.isCallExpression(parent)) return parent.arguments.includes(child as ts.Expression);
  if (ts.isPropertyAssignment(parent)) {
    // `'Doctor': …` (the value is the key) or `accountType: 'Doctor'`.
    return parent.name === child || STORED_NAMES.test(parent.name.getText().replace(/['"]/g, ""));
  }
  if (ts.isVariableDeclaration(parent)) return STORED_NAMES.test(parent.name.getText());
  if (ts.isJsxAttribute(parent)) return STORED_NAMES.test(parent.name.getText());
  if (ts.isJsxExpression(parent) && parent.parent && ts.isJsxAttribute(parent.parent)) {
    return STORED_NAMES.test(parent.parent.name.getText());
  }
  return false;
}

function isConsoleArgument(node: ts.Node): boolean {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isCallExpression(n) && /^console\.\w+$/.test(n.expression.getText())) return true;
    if (ts.isFunctionLike(n)) return false;
  }
  return false;
}

function isModulePathOrType(node: ts.Node): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true;
  if (ts.isExternalModuleReference(parent)) return true;
  if (ts.isCallExpression(parent) && /^(require|import)$/.test(parent.expression.getText())) return true;
  for (let n: ts.Node | undefined = parent; n; n = n.parent) {
    if (ts.isTypeNode(n)) return true;
    if (ts.isStatement(n)) return false;
  }
  return false;
}

export function findingsIn(file: string, source: string): Finding[] {
  const out: Finding[] = [];
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const report = (node: ts.Node, raw: string) => {
    const text = raw.replace(/\s+/g, " ").trim();
    if (!WORD.test(text.replace(JOINED, " ").replace(QUOTED_VALUE, " "))) return;
    if (/^doctors?$/.test(text)) return;
    if (text === "Doctor" && isStoredValueUse(node)) return;
    if (isModulePathOrType(node) || isConsoleArgument(node)) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    out.push({ file, line, text });
  };
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) {
      report(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      report(node, node.head.text + node.templateSpans.map((s) => "${}" + s.literal.text).join(""));
      for (const span of node.templateSpans) visit(span.expression);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function allFindings(): Finding[] {
  const out: Finding[] = [];
  for (const dir of SCAN) {
    for (const full of sourceFiles(join(ROOT, dir))) {
      const source = readFileSync(full, "utf8");
      if (!/doctor/i.test(source)) continue;
      out.push(...findingsIn(relative(ROOT, full), source));
    }
  }
  return out;
}

/** One word on the list must be the whole text; a longer entry may be a part of it. */
const matches = (a: { file: string; text: string }, f: Finding) =>
  a.file === f.file && (/\s/.test(a.text) ? f.text.includes(a.text) : f.text === a.text);
const allowedFor = (f: Finding) => ALLOWED_DOCTOR_TEXTS.find((a) => matches(a, f));

describe("staff read Clinician, not Doctor", () => {
  const findings = allFindings();

  test("no text people read says doctor, outside the list of exceptions", () => {
    const unexpected = findings.filter((f) => !allowedFor(f)).map((f) => `${f.file}:${f.line}  ${f.text.slice(0, 120)}`);
    expect(unexpected).toEqual([]);
  });

  test("every exception on the list still exists (remove the ones that are gone)", () => {
    const stale = ALLOWED_DOCTOR_TEXTS.filter(
      (a) => !findings.some((f) => matches(a, f)),
    ).map((a) => `${a.file}  ${a.text}`);
    expect(stale).toEqual([]);
  });

  test("every exception says why, and is listed once", () => {
    const seen = new Set<string>();
    for (const a of ALLOWED_DOCTOR_TEXTS) {
      expect(a.why.length).toBeGreaterThan(10);
      expect(WORD.test(a.text)).toBe(true);
      const key = `${a.file}|${a.text}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  test("the scanner sees what it should and leaves code values alone", () => {
    const of = (code: string) => findingsIn("x.tsx", code).map((f) => f.text);
    // Texts people read.
    expect(of(`const m = "Only doctors can do this.";`)).toEqual(["Only doctors can do this."]);
    expect(of("const m = `Sent to ${n} doctors for ${s}`;")).toEqual(["Sent to ${} doctors for ${}"]);
    expect(of(`const x = <p>Ask a doctor</p>;`)).toEqual(["Ask a doctor"]);
    expect(of(`const col = { header: "Doctor" };`)).toEqual(["Doctor"]);
    expect(of(`const x = <Row label="Doctor" />;`)).toEqual(["Doctor"]);
    expect(of(`const t = { label: 'Doctors' };`)).toEqual(["Doctors"]);
    expect(of(`const n = one ? "Doctor" : "Doctors";`)).toEqual(["Doctor", "Doctors"]);
    // Stored values, role words, routes, CSS, addresses, logs, types, comments.
    expect(of(`if (u.accountType === "Doctor") {}`)).toEqual([]);
    expect(of(`const accountType = isTriage ? "Triage" : isDoctor ? "Doctor" : "";`)).toEqual([]);
    expect(of(`const types = ["Doctor", "Triage"] as const;`)).toEqual([]);
    expect(of(`const x = <RoleIcon accountType="Doctor" />;`)).toEqual([]);
    expect(of(`const m = { 'Doctor': 'Clinician' };`)).toEqual([]);
    expect(of(`enter("doctor"); const s: 'doctor' | 'patient' = 'doctor';`)).toEqual([]);
    expect(of("fetch(`/api/patient/${id}/notes/doctor-notes`);")).toEqual([]);
    expect(of(`const c = "role-doctor text-[color:var(--color-doctor-primary)]";`)).toEqual([]);
    expect(of(`const p = "doctor@example.com";`)).toEqual([]);
    expect(of(`console.error("Failed to add doctor note:", e);`)).toEqual([]);
    expect(of(`type T = "Doctor" | "Triage"; // a doctor\\nimport x from "./doctor-specialties";`)).toEqual([]);
    expect(of("const q = sql`case role when 'doctor' then ${a} else '' end`;")).toEqual([]);
  });
});

// apps/web/lib/i18n/clinicalValues.test.ts
//
// Holds the value rule (docs/features/languages, contract.md → Values that never change with
// the language): a clinical value drawn on a screen sits inside `<Clinical>`, so the number
// and its unit stay together and read left to right in every language. In Arabic a bare
// "40 mg" shows as "mg 40".
//
// The test reads every component and page as source and fails on:
//
//   1. a value followed by a unit written in the JSX:            {dose} mg
//   2. a template with a unit after a value, drawn as a child:    {`${weight} kg`}
//   3. a stored clinical field drawn as it is:                    {rx.dosage}
//   4. a value formatter called in the JSX:                       {formatObservationValue(obs)}
//
// unless it stands inside one of HELD below.
//
// What it cannot see:
//   - a string built in a helper and drawn through a plain name ({line}, {summary.text}):
//     the helper's caller must wrap it;
//   - a value passed to another component as a prop (value={...}): that component must wrap it;
//   - a unit it does not know, or a field under a name not on the list;
//   - "%" (progress bars use it everywhere), times and durations.
// So it catches the usual slip in a new screen, not every possible one. The pictures in
// docs/features/languages/testing.md cover what was looked at by eye.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";
import ts from "typescript";

const WEB = join(import.meta.dir, "..", "..");
const ROOTS = ["components", "app"];
const SKIP_DIRS = new Set(["node_modules", "api", "__tests__", "debug"]);

/** Elements that hold their content left to right. */
const HELD = new Set(["Clinical", "ClinicalRow", "MeasureValue"]);

const UNITS = [
  "mg/dL", "mmol/L", "mg/kg", "mcg/kg", "mL/kg", "mL/h", "ml/h", "kg/m²", "kg/m2", "g/dL", "mEq/L", "IU/L",
  "U/L", "ng/mL", "L/min", "mmHg", "cmH2O", "bpm", "/min", "°C", "°F", "mcg", "µg", "μg", "mg", "kg", "lbs", "lb",
  "mL", "ml", "cm", "IU", "g", "L",
];
const escaped = UNITS.map((u) => u.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|");
const UNIT_AFTER = new RegExp(`^\\s?(?:${escaped})(?![A-Za-z0-9])`);

/** Stored fields that are a clinical value as typed. */
const FIELDS = new Set(["dosage", "dose", "doseText", "strength", "quantity", "medication", "mrn", "recordNumber"]);
/** Functions that return a value with its unit, or a record number. */
const FORMATTERS = new Set(["formatObservationValue", "formatMrn"]);

/**
 * Places that still break the rule, with how many. A new one fails the test; so does fixing
 * one without lowering its number here. Each is listed in testing.md with its reason.
 */
const KNOWN: Record<string, number> = {};

function sourceFiles(dir: string, out: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith(".")) sourceFiles(join(dir, entry.name), out);
    } else if (/\.tsx$/.test(entry.name) && !/\.(test|spec)\.tsx$/.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

function tagOf(node: ts.Node): string | null {
  if (ts.isJsxElement(node)) return node.openingElement.tagName.getText();
  if (ts.isJsxSelfClosingElement(node)) return node.tagName.getText();
  return null;
}

/** Held left to right, or not drawn as text at all (an attribute: aria-label, title, value). */
function excused(node: ts.Node): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) return true;
    const tag = tagOf(p);
    if (tag !== null && HELD.has(tag)) return true;
  }
  return false;
}

function lastName(expr: ts.Expression): string | null {
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  if (ts.isNonNullExpression(expr) || ts.isParenthesizedExpression(expr)) return lastName(expr.expression);
  if (ts.isBinaryExpression(expr)) return lastName(expr.left);
  return null;
}

/** A template that puts a unit after a value: `${x} mg`. */
function unitTemplate(node: ts.Node): boolean {
  return ts.isTemplateExpression(node) && node.templateSpans.some((span) => UNIT_AFTER.test(span.literal.text));
}

export function findBareValues(fileName: string, text: string): Array<{ line: number; what: string }> {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: Array<{ line: number; what: string }> = [];
  const add = (node: ts.Node, what: string) => {
    if (excused(node)) return;
    found.push({ line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, what });
  };
  const inChild = (node: ts.Node): boolean => {
    // drawn as a child of an element, through any ?: && || in between
    for (let p = node.parent; p; p = p.parent) {
      if (ts.isJsxExpression(p)) return ts.isJsxElement(p.parent) || ts.isJsxFragment(p.parent);
      if (!ts.isConditionalExpression(p) && !ts.isBinaryExpression(p) && !ts.isParenthesizedExpression(p)) return false;
    }
    return false;
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const kids = node.children;
      kids.forEach((kid, i) => {
        if (!ts.isJsxExpression(kid) || !kid.expression) return;
        const next = kids[i + 1];
        if (next && ts.isJsxText(next) && UNIT_AFTER.test(next.text.replace(/^\n\s*/, ""))) add(kid, "unit after a value");
      });
    }
    if (unitTemplate(node) && inChild(node)) add(node, "unit after a value in a template");
    if (ts.isPropertyAccessExpression(node) && FIELDS.has(node.name.text) && inChild(node) && lastName(node) !== null) {
      // only the value itself, not a test on it: `x.dosage ? … : …`, `x.dosage && …`,
      // `x.dosage != null ? …`, `a && x.dosage && <b/>`
      let top: ts.Node = node;
      const and = (n: ts.Node): n is ts.BinaryExpression =>
        ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
      const compares = (n: ts.Node) =>
        ts.isBinaryExpression(n) &&
        [
          ts.SyntaxKind.EqualsEqualsToken,
          ts.SyntaxKind.EqualsEqualsEqualsToken,
          ts.SyntaxKind.ExclamationEqualsToken,
          ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ].includes(n.operatorToken.kind);
      if (compares(top.parent)) top = top.parent;
      while (and(top.parent) && top.parent.right === top && and(top.parent.parent) && top.parent.parent.left === top.parent) {
        top = top.parent;
      }
      const p = top.parent;
      const isCondition = (ts.isConditionalExpression(p) && p.condition === top) || (and(p) && p.left === top) || compares(top);
      if (!isCondition) add(node, `stored field ${node.name.text}`);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && FORMATTERS.has(node.expression.text) && inChild(node)) {
      add(node, `${node.expression.text}()`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("the value rule", () => {
  const sample = (jsx: string) => findBareValues("sample.tsx", `const a = <p>${jsx}</p>;`).map((f) => f.what);

  test("the reader sees the four slips", () => {
    expect(sample("{dose} mg")).toEqual(["unit after a value"]);
    expect(sample("{`${weight} kg`}")).toEqual(["unit after a value in a template"]);
    expect(sample("{rx.dosage}")).toEqual(["stored field dosage"]);
    expect(sample('{rx.dosage || "N/A"}')).toEqual(["stored field dosage"]);
    expect(sample("{formatObservationValue(obs)}")).toEqual(["formatObservationValue()"]);
    expect(sample("{temp}°C")).toEqual(["unit after a value"]);
  });

  test("and leaves alone what is held, what is not drawn, and plain words", () => {
    expect(sample("<Clinical>{dose} mg</Clinical>")).toEqual([]);
    expect(sample("<Clinical>{`${weight} kg`}</Clinical>")).toEqual([]);
    expect(sample("{rx.dosage ? <Clinical>{rx.dosage}</Clinical> : null}")).toEqual([]);
    expect(sample("{ready && rx.mrn && <Clinical>{rx.mrn}</Clinical>}")).toEqual([]);
    expect(sample("{rx.mrn != null ? <Clinical>{rx.mrn}</Clinical> : null}")).toEqual([]);
    expect(sample("{ready && rx.mrn}")).toEqual(["stored field mrn"]);
    expect(sample("<ClinicalRow><span>{x} mmHg</span></ClinicalRow>")).toEqual([]);
    expect(sample("<input aria-label={`${label} mg`} />")).toEqual([]);
    expect(sample("{count} messages")).toEqual([]);
    expect(sample("{name} left the call")).toEqual([]);
    expect(sample("{size} MB")).toEqual([]);
  });

  test("no component draws a clinical value outside the helper", () => {
    const perFile: Record<string, string[]> = {};
    for (const root of ROOTS) {
      for (const file of sourceFiles(join(WEB, root), [])) {
        const found = findBareValues(file, readFileSync(file, "utf8"));
        if (found.length > 0) perFile[relative(WEB, file)] = found.map((f) => `${f.line}: ${f.what}`);
      }
    }
    const counts = Object.fromEntries(Object.entries(perFile).map(([file, list]) => [file, list.length]));
    const news = Object.fromEntries(Object.entries(perFile).filter(([file, list]) => list.length > (KNOWN[file] ?? 0)));
    // new places: wrap the value in <Clinical> (text) or <ClinicalRow> (a row of fields)
    expect(news).toEqual({});
    // fixed places: lower the number in KNOWN
    expect(counts).toEqual(KNOWN);
  });
});

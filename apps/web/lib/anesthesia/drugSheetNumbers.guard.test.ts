// lib/anesthesia/drugSheetNumbers.guard.test.ts
// The drugs sheet works nothing out of a number (docs/features/anesthesia/drugs-on-a-mission,
// "What the app does with a number"; phase DR2A). A number on the sheet is what a person typed:
// it is stored, sent and drawn. This file reads the code of the feature and fails when a file
// adds, subtracts, multiplies, divides or compares a sheet number, sorts or orders by one,
// rounds one, or asks the database to do any of that.
//
// The plan of 28 Dec 2026 allowed one subtraction ("short by", on one row). It is not built:
// the list of functions that may do arithmetic on the sheet's numbers is empty, and this
// guard holds it empty. A phase that wants one says so to the lead first, then names the one
// function here.
//
// What it reads: the shared file, the server's files, the route, the page's files and the demo's
// sample rows. What it cannot see: arithmetic on a number after it was copied into a variable
// whose name says nothing about it, and code outside the files listed below (the phone's
// screens, when they come, get a guard of their own).
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const REPO = join(import.meta.dir, "../../../..");

/** Every file of the sheet: code that is not a test. */
const FILES = [
  "packages/shared/src/anesthesia/drugSheet.ts",
  "apps/web/lib/anesthesia/drugSheet.ts",
  "apps/web/lib/anesthesia/drugSheetOpen.ts",
  "apps/web/app/api/anesthesia/drug-sheet/route.ts",
  "apps/web/app/anesthesia-drugs/[missionId]/page.tsx",
  "apps/web/components/anesthesia-drugs/MissionDrugSheetView.tsx",
  "apps/web/components/anesthesia-drugs/MissionDrugSheetPage.tsx",
  "apps/web/components/anesthesia-drugs/drugSheetApi.ts",
  "apps/web/components/anesthesia-drugs/DrugSheetLink.tsx",
  "apps/web/lib/demo/drugSheetSample.ts",
];

/** The functions that may do arithmetic on the sheet's numbers. None. */
const MAY_DO_ARITHMETIC: string[] = [];

/** A sheet number by any of its names: the stored columns, the row's fields, the form's fields. */
const NUMBER = /\b(amount|neededAmount|needed_amount|onSiteAmount|on_site_amount)\b/;

const ARITHMETIC = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

/** Calls that put things in an order, fold them into one, or change a number. */
const WORKS_OUT = /^(sort|toSorted|sortBy|orderBy|asc|desc|reduce|reduceRight|max|min|round|floor|ceil|trunc|abs|toFixed|toPrecision|parseFloat|parseInt|sum|avg|total)$/;

/** SQL that adds up, averages, compares or orders by a sheet number. */
const SQL_WORKS_OUT = /\b(sum|avg|min|max|round|trunc|floor|ceil)\s*\([^)]*\b(amount|needed_amount)\b|order\s+by[^;`]*\b(amount|needed_amount)\b|\b(amount|needed_amount)\b\s*(<=|>=|<|>|\+|-|\*|\/)|(<=|>=|<|>|\+|-|\*|\/)\s*\b(amount|needed_amount)\b/i;

export interface Finding {
  file: string;
  line: number;
  what: string;
}

/** Every place in this code that works something out of a sheet number. Comments never count. */
export function findArithmetic(file: string, code: string): Finding[] {
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Finding[] = [];
  const at = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const inside = (node: ts.Node): string | null => {
    for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
      if ((ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) && p.name) return p.name.getText(sf);
      if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && p.initializer && (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer))) return p.name.text;
    }
    return null;
  };
  const found = (node: ts.Node, what: string) => {
    const fn = inside(node);
    if (fn && MAY_DO_ARITHMETIC.includes(`${file}#${fn}`)) return;
    out.push({ file, line: at(node), what });
  };
  const visit = (node: ts.Node) => {
    if (ts.isBinaryExpression(node) && ARITHMETIC.has(node.operatorToken.kind)) {
      // A `+` that joins text is still read: a number must not be glued into arithmetic by mistake.
      if (NUMBER.test(node.left.getText(sf)) || NUMBER.test(node.right.getText(sf))) found(node, `${node.operatorToken.getText(sf)} on a sheet number`);
    }
    if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
      const op = node.operator;
      if ((op === ts.SyntaxKind.PlusPlusToken || op === ts.SyntaxKind.MinusMinusToken || op === ts.SyntaxKind.MinusToken) && NUMBER.test(node.operand.getText(sf))) found(node, "a sheet number counted up, down or negated");
    }
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : "";
      if (WORKS_OUT.test(callee) && NUMBER.test(node.getText(sf))) found(node, `${callee}() over a sheet number`);
    }
    if ((ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || ts.isStringLiteral(node)) && SQL_WORKS_OUT.test(node.getText(sf))) {
      found(node, "SQL that works something out of a sheet number");
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** Every name the code gives to something: identifiers only, so a comment or a sentence never counts. */
export function namesIn(file: string, code: string): string[] {
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) names.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return [...names];
}

/** A name that says something was worked out of the sheet's numbers. */
const WORKED_OUT_NAME = /^(shortBy|shortfall|isShort|short|enough|isEnough|remaining|leftOver|surplus|totalAmount|sumAmount|amountTotal|amountSum|difference|diff)$/i;

describe("the reader, on probe strings", () => {
  const probe = (code: string) => findArithmetic("probe.ts", code).map((f) => f.what);

  test("it sees a difference, a sum, a comparison, an order, a rounding and SQL that does the same", () => {
    expect(probe("const short = row.neededAmount - row.amount;")).toEqual(["- on a sheet number"]);
    expect(probe("const all = a.amount + b.amount;")).toEqual(["+ on a sheet number"]);
    expect(probe("if (row.neededAmount > row.amount) warn();")).toEqual(["> on a sheet number"]);
    expect(probe("if (row.amount <= 5) low();")).toEqual(["<= on a sheet number"]);
    expect(probe("rows.sort((a, b) => a.amount - b.amount);")).toEqual(["sort() over a sheet number", "- on a sheet number"]);
    expect(probe("const total = rows.reduce((n, r) => n + r.amount, 0);")).toEqual(["reduce() over a sheet number", "+ on a sheet number"]);
    expect(probe("query.orderBy(desc(table.neededAmount));")).toEqual(["orderBy() over a sheet number", "desc() over a sheet number"]);
    expect(probe("const n = Math.round(row.amount);")).toEqual(["round() over a sheet number"]);
    expect(probe("const n = Number(text).toFixed(0); const amount = parseFloat(typed);")).toEqual([]);
    expect(probe("const n = parseFloat(draft.amount);")).toEqual(["parseFloat() over a sheet number"]);
    expect(probe("total += row.amount;")).toEqual(["+= on a sheet number"]);
    expect(probe("row.amount--;")).toEqual(["a sheet number counted up, down or negated"]);
    expect(probe("const q = sql`select sum(amount) from mission_drug_sheet_rows`;")).toEqual(["SQL that works something out of a sheet number"]);
    expect(probe("const q = 'select * from mission_drug_sheet_rows order by needed_amount desc';")).toEqual(["SQL that works something out of a sheet number"]);
    expect(probe("const q = sql`needed_amount > amount`;")).toEqual(["SQL that works something out of a sheet number"]);
  });

  test("it leaves alone a number that is stored, sent, drawn, or asked whether it is there", () => {
    expect(probe("const values = { amount: row.amount ?? null, neededAmount: input.neededAmount };")).toEqual([]);
    expect(probe("if (row.amount !== null && row.amountUnit === null) refuse();")).toEqual([]);
    expect(probe("const words = `${row.amount} ${row.amountUnit}`;")).toEqual([]);
    expect(probe("const shown = row.amount === null ? '' : String(row.amount);")).toEqual([]);
    expect(probe("// row.neededAmount - row.amount\nconst a = 1; /* sum(amount) */")).toEqual([]);
    expect(probe("const note = row.amountNote; const unit = row.amountUnit; const longer = row.amountNote.length > 40;")).toEqual([]);
    expect(probe("rows.sort((a, b) => a.name.localeCompare(b.name));")).toEqual([]);
  });
});

describe("the drugs sheet works nothing out of a number", () => {
  test("every file of the sheet is read", () => {
    for (const file of FILES) expect({ file, exists: existsSync(join(REPO, file)) }).toEqual({ file, exists: true });
    // The numbers are really in these files: a list of files that never name one would prove nothing.
    const naming = FILES.filter((file) => NUMBER.test(readFileSync(join(REPO, file), "utf8")));
    expect(naming.length).toBeGreaterThanOrEqual(4);
  });

  test("no file adds, subtracts, compares, sorts by or rounds a sheet number, in code or in SQL", () => {
    const found = FILES.flatMap((file) => findArithmetic(file, readFileSync(join(REPO, file), "utf8")));
    expect(found).toEqual([]);
  });

  test("no function is allowed to: the list is empty, and no name in the feature says otherwise", () => {
    expect(MAY_DO_ARITHMETIC).toEqual([]);
    for (const file of FILES) {
      const named = namesIn(file, readFileSync(join(REPO, file), "utf8")).filter((name) => WORKED_OUT_NAME.test(name));
      expect({ file, named }).toEqual({ file, named: [] });
    }
    // The name reader on probes: it sees a name, and not a comment or a sentence.
    expect(namesIn("probe.ts", "const shortBy = 1; // enough\nconst words = 'no surplus';").filter((name) => WORKED_OUT_NAME.test(name))).toEqual(["shortBy"]);
  });
});

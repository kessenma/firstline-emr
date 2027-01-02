// lib/anesthesia/drugSheetNumbers.guard.test.ts
// The only arithmetic on the drugs sheet is the one subtraction of D13
// (docs/features/anesthesia/drugs-on-a-mission, "What the app does with a number"; phase DR2A):
// `shortBy(row)` in packages/shared/src/anesthesia/drugSheet.ts compares the two numbers of ONE
// row and takes one from the other. Everything else about a number is storing, sending and
// drawing what a person typed.
//
// This file reads the code of the feature and fails when
//   - any function but that one adds, subtracts, multiplies, divides or compares a sheet
//     number, sorts or orders by one, rounds one, or asks the database to do any of that;
//   - that one function does more than its one comparison and its one subtraction;
//   - anything, that function included, adds sheet numbers up (no sum exists, anywhere);
//   - a second function of that name appears, or a name says something else was worked out.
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

const SHARED = "packages/shared/src/anesthesia/drugSheet.ts";
const VIEW = "apps/web/components/anesthesia-drugs/MissionDrugSheetView.tsx";

/** Every file of the sheet: code that is not a test. */
const FILES = [
  SHARED,
  "apps/web/lib/anesthesia/drugSheet.ts",
  "apps/web/lib/anesthesia/drugSheetOpen.ts",
  "apps/web/app/api/anesthesia/drug-sheet/route.ts",
  "apps/web/app/anesthesia-drugs/[missionId]/page.tsx",
  VIEW,
  "apps/web/components/anesthesia-drugs/MissionDrugSheetPage.tsx",
  "apps/web/components/anesthesia-drugs/drugSheetApi.ts",
  "apps/web/components/anesthesia-drugs/DrugSheetLink.tsx",
  "apps/web/lib/demo/drugSheetSample.ts",
];

/** The functions that may do arithmetic on the sheet's numbers: exactly this one (D13). */
const MAY_DO_ARITHMETIC = [`${SHARED}#shortBy`];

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

/** What adds numbers up, in code or in SQL. No such thing exists on the sheet, in any function. */
const ADDS_UP = /^(\+|\+=) on a sheet number$|^(reduce|reduceRight|sum|avg|total)\(\) over a sheet number$|^SQL /;

export interface Finding {
  file: string;
  line: number;
  /** The function the place is in, when it has a name. */
  fn: string | null;
  what: string;
}

/**
 * Every place in this code that works something out of a sheet number, outside the functions
 * in `allowed` ("file#function"). Comments never count.
 */
export function findArithmetic(file: string, code: string, allowed: readonly string[] = MAY_DO_ARITHMETIC): Finding[] {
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
    if (fn && allowed.includes(`${file}#${fn}`)) return;
    out.push({ file, line: at(node), fn, what });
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

/** How many functions of this name the code declares (a declaration, or a variable of that name). */
export function declarationsOf(name: string, file: string, code: string): number {
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let n = 0;
  const visit = (node: ts.Node) => {
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name?.getText(sf) === name) n += 1;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) n += 1;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return n;
}

/** A name that says something was worked out of the sheet's numbers. `shortBy` is the one that may exist. */
const WORKED_OUT_NAME = /^(shortBy|shortfall|isShort|short|enough|isEnough|remaining|leftOver|surplus|totalAmount|sumAmount|amountTotal|amountSum|difference|diff)$/i;

const read = (file: string) => readFileSync(join(REPO, file), "utf8");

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

  test("a function is let through by its file and its name together, and only for what it does itself", () => {
    const code = "export function shortBy(row) { return row.neededAmount > row.amount ? row.neededAmount - row.amount : null; }\nexport function other(row) { return row.neededAmount - row.amount; }";
    // Named with its file: only the other function is found.
    expect(findArithmetic("probe.ts", code, ["probe.ts#shortBy"]).map((f) => `${f.fn}: ${f.what}`)).toEqual(["other: - on a sheet number"]);
    // The same name in another file is not let through.
    expect(findArithmetic("elsewhere.ts", code, ["probe.ts#shortBy"]).map((f) => f.fn)).toEqual(["shortBy", "shortBy", "other"]);
    expect(declarationsOf("shortBy", "probe.ts", code)).toBe(1);
    expect(declarationsOf("shortBy", "probe.ts", `${code}\nconst shortBy = (row) => 1;`)).toBe(2);
  });
});

describe("the only arithmetic on the sheet is the one subtraction of D13", () => {
  test("every file of the sheet is read", () => {
    for (const file of FILES) expect({ file, exists: existsSync(join(REPO, file)) }).toEqual({ file, exists: true });
    // The numbers are really in these files: a list of files that never name one would prove nothing.
    const naming = FILES.filter((file) => NUMBER.test(read(file)));
    expect(naming.length).toBeGreaterThanOrEqual(4);
  });

  test("outside shortBy, no file adds, subtracts, compares, sorts by or rounds a sheet number, in code or in SQL", () => {
    const found = FILES.flatMap((file) => findArithmetic(file, read(file)));
    expect(found).toEqual([]);
  });

  test("exactly one function may, and it does exactly one comparison and one subtraction", () => {
    expect(MAY_DO_ARITHMETIC).toEqual(["packages/shared/src/anesthesia/drugSheet.ts#shortBy"]);
    // With nobody let through, everything found is in that one function of that one file.
    const all = FILES.flatMap((file) => findArithmetic(file, read(file), []));
    expect(all.map((f) => `${f.file}#${f.fn}: ${f.what}`)).toEqual([`${SHARED}#shortBy: > on a sheet number`, `${SHARED}#shortBy: - on a sheet number`]);
  });

  test("no sum anywhere: nothing adds sheet numbers up, in that function or in any other", () => {
    const all = FILES.flatMap((file) => findArithmetic(file, read(file), []));
    expect(all.filter((f) => ADDS_UP.test(f.what))).toEqual([]);
    // The test of "adds up" on probes.
    const adds = (code: string) => findArithmetic("probe.ts", code, []).filter((f) => ADDS_UP.test(f.what)).length > 0;
    expect(adds("const all = a.amount + b.neededAmount;")).toBe(true);
    expect(adds("let t = 0; t += row.amount;")).toBe(true);
    expect(adds("const t = rows.reduce((n, r) => n + r.amount, 0);")).toBe(true);
    expect(adds("const q = sql`select sum(needed_amount) from mission_drug_sheet_rows`;")).toBe(true);
    expect(adds("const n = row.neededAmount > row.amount ? row.neededAmount - row.amount : null;")).toBe(false);
  });

  test("shortBy is one function, declared once, in the shared file; the page asks it and copies nothing", () => {
    const declared = FILES.map((file) => [file, declarationsOf("shortBy", file, read(file))] as const).filter(([, n]) => n > 0);
    expect(declared).toEqual([[SHARED, 1]]);
    // The name is used only where it is declared and where the row is drawn.
    const using = FILES.filter((file) => namesIn(file, read(file)).includes("shortBy"));
    expect(using).toEqual([SHARED, VIEW]);
  });

  test("no other name in the feature says something was worked out of the numbers", () => {
    for (const file of FILES) {
      const named = namesIn(file, read(file)).filter((name) => WORKED_OUT_NAME.test(name) && name !== "shortBy");
      expect({ file, named }).toEqual({ file, named: [] });
    }
    // The name reader on probes: it sees a name, and not a comment or a sentence.
    expect(namesIn("probe.ts", "const shortfall = 1; // enough\nconst words = 'no surplus';").filter((name) => WORKED_OUT_NAME.test(name))).toEqual(["shortfall"]);
  });
});

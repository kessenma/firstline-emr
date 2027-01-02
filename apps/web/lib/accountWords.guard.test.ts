// The stored account words are written in one file (plan docs/features/specialties-and-demo-entry,
// "The one risk" and phase G1): packages/shared/src/user/accountTypes.ts. Everything else asks
// isClinician() or isTriage(), writes CLINICIAN or TRIAGE, and types with StoredAccountType.
// This test reads every TypeScript file of packages/shared/src and apps/web and fails when one
// of them spells a stored word itself and is not on the list in accountWords.allow.ts, which
// gives each exception a reason and an exact count.
//
// Why: the cutover renamed the stored word for a clinician. A comparison left on the old word
// would hand every clinician every chart or lock them out. With one file to change, none was
// left, and none may come back: the old word is still looked for everywhere.
//
// How it reads the code: with the TypeScript parser, so comments never count and a word inside
// a longer name (isDoctor, DoctorSpecialtyList, "Doctor Information") never counts. It looks for
//
//   literal   a string whose whole text is the word, in a value or a type:
//             "Doctor", 'Doctor', `Doctor`, attr="Doctor", type T = "Doctor"
//   built     an expression that works out to the word from written parts:
//             "Doc" + "tor", `Doc${"tor"}`, ["Doc", "tor"].join(""), "DOCTOR"[0] is not tried,
//             but "doctor".toUpperCase() style calls on written text, String.fromCharCode(...)
//             and atob("...") are
//   name      the word as a property or member name: { Doctor: 1 }, x.Doctor, enum E { Doctor }
//   quoted    the word in quotes inside a longer text: raw SQL, "account_type = 'Doctor'"
//   pattern   a regular expression that holds the word as a whole word
//   lowered   another capitalisation compared with something named like an account type:
//             user.accountType === "doctor"
//
// What it cannot see, said plainly: a word put together at run time from variables or data, or
// read from a file. The rules tests (packages/shared/src/user/accountTypeRules.test.ts) and the
// writers test (accountWords.writers.test.ts) hold the behaviour itself.
//
// `Doctor` is looked for everywhere, tests included. `Triage` is looked for in source files
// only (it is not renamed; tests may write it as data), as a literal, a built text or a name.
//
// Not scanned: generated folders, and SQL files (apps/web/db/migrations): their turn is the
// phase that moves the chart rule in the database onto one SQL function.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";
import { ALLOWED_ACCOUNT_WORDS, type AccountWordKind } from "./accountWords.allow";

const ROOT = join(import.meta.dir, "..", "..", "..");
const SCAN = ["packages/shared/src", "apps/web"];
const SKIP_DIRS = new Set(["node_modules", ".next", "public", "coverage", "dist", "migrations", "baseline"]);

// The two words, taken apart so this file does not hold them as literals of its own.
const DOCTOR = CLINICIAN_WORDS[0];
const WORDS: readonly string[] = [DOCTOR, TRIAGE];
const LOWERED = /^(doctor|clinician)$/i;
const NAMED_LIKE_AN_ACCOUNT_TYPE = /account_?type|user_?type/i;

export interface Finding {
  file: string;
  line: number;
  word: string;
  kind: AccountWordKind;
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

/** The text an expression works out to when it is written out in full, else undefined. */
function fold(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return node.text;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    return fold(node.expression);
  }
  if (ts.isTemplateExpression(node)) {
    let text = node.head.text;
    for (const span of node.templateSpans) {
      const part = fold(span.expression);
      if (part === undefined) return undefined;
      text += part + span.literal.text;
    }
    return text;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = fold(node.left);
    const right = fold(node.right);
    return left === undefined || right === undefined ? undefined : left + right;
  }
  if (ts.isCallExpression(node)) {
    const args = node.arguments.map(fold);
    const callee = node.expression;
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      if (ts.isArrayLiteralExpression(callee.expression) && method === "join") {
        const parts = callee.expression.elements.map(fold);
        const sep = node.arguments.length === 0 ? "," : args[0];
        if (parts.some((p) => p === undefined) || sep === undefined) return undefined;
        return parts.join(sep);
      }
      const on = fold(callee.expression);
      if (on !== undefined) {
        if (method === "toUpperCase" && args.length === 0) return on.toUpperCase();
        if (method === "toLowerCase" && args.length === 0) return on.toLowerCase();
        if (method === "trim" && args.length === 0) return on.trim();
        if (method === "concat" && args.every((a) => a !== undefined)) return on + args.join("");
        if (method === "repeat" && args.length === 1 && args[0] !== undefined) return on.repeat(Number(args[0]) || 0);
        if (method === "slice" && args.every((a) => a !== undefined)) return on.slice(...args.map(Number));
        if (method === "substring" && args.every((a) => a !== undefined)) return on.substring(...(args.map(Number) as [number]));
        if (method === "replace" && args.length === 2 && args.every((a) => a !== undefined)) return on.replace(args[0]!, args[1]!);
      }
      if (callee.expression.getText() === "String" && method === "fromCharCode" && args.every((a) => a !== undefined)) {
        return String.fromCharCode(...args.map(Number));
      }
    }
    if (ts.isIdentifier(callee) && callee.text === "atob" && args.length === 1 && args[0] !== undefined) {
      try {
        return atob(args[0]);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** A written text with nothing done to it: "x", `x`, ("x"), "x" as const, a literal type. */
function isPlainLiteral(node: ts.Node): boolean {
  let n = node;
  while (
    ts.isParenthesizedExpression(n) ||
    ts.isAsExpression(n) ||
    ts.isSatisfiesExpression(n) ||
    ts.isNonNullExpression(n) ||
    ts.isTypeAssertionExpression(n)
  ) {
    n = n.expression;
  }
  if (ts.isLiteralTypeNode(n)) n = n.literal;
  return ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);
}

function nameOf(node: ts.Node): ts.Node | undefined {
  if (
    ts.isPropertyAssignment(node) ||
    ts.isShorthandPropertyAssignment(node) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isEnumMember(node) ||
    ts.isPropertySignature(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isMethodSignature(node)
  ) {
    return node.name;
  }
  if (ts.isBindingElement(node)) return node.propertyName;
  if (ts.isQualifiedName(node)) return node.right;
  return undefined;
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
  const lines = source.split("\n");
  const inTest = isTestFile(file);
  const add = (node: ts.Node, word: string, kind: AccountWordKind) => {
    // `Triage` is only held to the helper in source files, and only where it is the whole value.
    if (word === TRIAGE && (inTest || kind === "quoted" || kind === "pattern" || kind === "lowered")) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    out.push({ file, line: line + 1, word, kind, text: lines[line].trim().slice(0, 140) });
  };
  const quotedIn = (node: ts.Node, text: string) => {
    for (const word of WORDS) {
      if (new RegExp(`(['"\`])${word}\\1`).test(text)) add(node, word, "quoted");
    }
  };

  const visit = (node: ts.Node): void => {
    // Module paths are not values.
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      ts.forEachChild(node, (child) => {
        if (child !== node.moduleSpecifier) visit(child);
      });
      return;
    }

    const named = nameOf(node);
    if (named && (ts.isIdentifier(named) || ts.isPrivateIdentifier(named)) && WORDS.includes(named.text)) {
      add(named, named.text, "name");
    }

    if (ts.isRegularExpressionLiteral(node)) {
      for (const word of WORDS) if (new RegExp(`\\b${word}\\b`).test(node.text)) add(node, word, "pattern");
      return;
    }

    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      if (WORDS.includes(node.initializer.text)) add(node.initializer, node.initializer.text, "literal");
      else quotedIn(node.initializer, node.initializer.text);
      return;
    }

    // Another capitalisation compared with an account type.
    if (
      ts.isBinaryExpression(node) &&
      ["===", "!==", "==", "!="].includes(node.operatorToken.getText(sf))
    ) {
      for (const [side, other] of [
        [node.left, node.right],
        [node.right, node.left],
      ] as const) {
        const text = fold(side);
        if (
          text !== undefined &&
          LOWERED.test(text) &&
          !CLINICIAN_WORDS.includes(text) &&
          NAMED_LIKE_AN_ACCOUNT_TYPE.test(other.getText(sf))
        ) {
          add(side, DOCTOR, "lowered");
        }
      }
    }

    const folded = ts.isExpression(node) || ts.isLiteralTypeNode(node) ? fold(ts.isLiteralTypeNode(node) ? node.literal : node) : undefined;
    if (folded !== undefined) {
      if (WORDS.includes(folded)) {
        add(node, folded, isPlainLiteral(node) ? "literal" : "built");
      } else {
        quotedIn(node, folded);
      }
      // A whole written text was looked at; its parts are not looked at again.
      return;
    }
    if (ts.isTemplateExpression(node)) {
      quotedIn(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join("${}"));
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
      if (!/doctor|clinician|triage|fromCharCode|atob/i.test(source)) continue;
      out.push(...findingsIn(relative(ROOT, full), source));
    }
  }
  return out;
}

const keyOf = (f: { file: string; word: string; kind: string }) => `${f.file} | ${f.word} | ${f.kind}`;

describe("how the scan reads code", () => {
  const of = (code: string, file = "x.tsx") => findingsIn(file, code).map((f) => `${f.word} ${f.kind}`);
  const D = DOCTOR;
  const T = TRIAGE;

  test("the word as a whole value or type, in any quotes", () => {
    expect(of(`if (u.accountType === "${D}") {}`)).toEqual([`${D} literal`]);
    expect(of(`const a = ['${D}', '${T}'] as const;`)).toEqual([`${D} literal`, `${T} literal`]);
    expect(of(`export const W = '${D}' as const; const v = ("${D}");`)).toEqual([`${D} literal`, `${D} literal`]);
    expect(of("const a = `" + D + "`;")).toEqual([`${D} literal`]);
    expect(of(`type A = "${D}" | "${T}";`)).toEqual([`${D} literal`, `${T} literal`]);
    expect(of(`const x = <RoleIcon accountType="${D}" />;`)).toEqual([`${D} literal`]);
    expect(of(`switch (t) { case "${D}": break; }`)).toEqual([`${D} literal`]);
    expect(of(`eq(users.accountType, "${D}")`)).toEqual([`${D} literal`]);
  });

  test("the word put together from written parts", () => {
    const [a, b] = [D.slice(0, 3), D.slice(3)];
    expect(of(`const w = "${a}" + "${b}";`)).toEqual([`${D} built`]);
    expect(of("const w = `" + a + '${"' + b + '"}`;')).toEqual([`${D} built`]);
    expect(of(`const w = ["${a}", "${b}"].join("");`)).toEqual([`${D} built`]);
    expect(of(`const w = ("${a}" as string) + \`${b}\`;`)).toEqual([`${D} built`]);
    expect(of(`const w = "${a}".concat("${b}");`)).toEqual([`${D} built`]);
    expect(of(`const w = "${D[0]}" + "${D.slice(1).toUpperCase()}".toLowerCase();`)).toEqual([`${D} built`]);
    expect(of(`const w = " ${D} ".trim();`)).toEqual([`${D} built`]);
    expect(of(`const w = String.fromCharCode(${[...D].map((c) => c.charCodeAt(0)).join(", ")});`)).toEqual([`${D} built`]);
    expect(of(`const w = atob("${btoa(D)}");`)).toEqual([`${D} built`]);
    expect(of(`const w = "x${D}".slice(1);`)).toEqual([`${D} built`]);
    expect(of(`if (t === "${a}" + "${b}") {}`)).toEqual([`${D} built`]);
  });

  test("the word as a name", () => {
    expect(of(`const m = { ${D}: 1, ${T}: 2 };`)).toEqual([`${D} name`, `${T} name`]);
    expect(of(`const m = { "${D}": 1 };`)).toEqual([`${D} literal`]);
    expect(of(`const n = words.${D};`)).toEqual([`${D} name`]);
    expect(of(`const n = words["${D}"];`)).toEqual([`${D} literal`]);
    expect(of(`enum E { ${D}, Other }`)).toEqual([`${D} name`]);
    expect(of(`interface I { ${D}: string }`)).toEqual([`${D} name`]);
    expect(of(`const { ${D}: d } = words;`)).toEqual([`${D} name`]);
    expect(of(`const ${D} = 1; const o = { ${D} };`)).toEqual([`${D} name`]);
  });

  test("the word in quotes inside a longer text, and in a pattern", () => {
    expect(of("await sql`update users set account_type = '" + D + "' where id = ${id}`;")).toEqual([`${D} quoted`]);
    expect(of(`const q = "select 1 from users where account_type = '${D}'";`)).toEqual([`${D} quoted`]);
    expect(of(`const j = '{"accountType":"${D}"}';`)).toEqual([`${D} quoted`]);
    expect(of(`const r = /^(${D}|Other)$/;`)).toEqual([`${D} pattern`]);
  });

  test("another capitalisation compared with an account type", () => {
    expect(of(`if (data.user.accountType === "doctor") {}`)).toEqual([`${D} lowered`]);
    expect(of(`if ("CLINICIAN" !== row.account_type) {}`)).toEqual([`${D} lowered`]);
    expect(of(`if (userType == "${D}".toLowerCase()) {}`)).toEqual([`${D} lowered`]);
    // The same word compared with something else is another matter (a speaker, a demo role).
    expect(of(`if (segment.speaker === "doctor") {}`)).toEqual([]);
    expect(of(`if (role === "doctor") {}`)).toEqual([]);
  });

  test("what is not the stored word", () => {
    expect(of(`// "${D}" in a comment\nconst isDoctor = true; type X = DoctorSpecialtyList;`)).toEqual([]);
    expect(of(`const t = "${D} Information"; const u = "${D}s"; const v = "All ${D}s";`)).toEqual([]);
    expect(of(`const t = <p>${D}</p>;`)).toEqual([]);
    expect(of(`import x from "./${D}"; export * from "${D}";`)).toEqual([]);
    expect(of(`const role = "doctor"; const key = "triage"; const c = "Clinician";`)).toEqual([]);
    expect(of(`const a = isClinician(x) ? CLINICIAN : TRIAGE;`)).toEqual([]);
    expect(of(`const w = "${D.slice(0, 3)}" + suffix;`)).toEqual([]);
  });

  test("in a test file the other word may be written as data; this one may not", () => {
    expect(of(`const u = { accountType: "${T}" };`, "x.test.ts")).toEqual([]);
    expect(of(`const u = { accountType: "${D}" };`, "x.test.ts")).toEqual([`${D} literal`]);
    expect(of(`const u = { accountType: "${T}" };`, "x.ts")).toEqual([`${T} literal`]);
  });
});

describe("the stored account words are written in one file", () => {
  const findings = allFindings();
  const found = new Map<string, Finding[]>();
  for (const f of findings) found.set(keyOf(f), [...(found.get(keyOf(f)) ?? []), f]);

  test("the helper holds the words, so the scan has something to find", () => {
    expect(CLINICIAN_WORDS).toContain(CLINICIAN);
    const helper = findings.filter((f) => f.file === "packages/shared/src/user/accountTypes.ts");
    expect(helper.map((f) => `${f.word} ${f.kind}`).sort()).toEqual(
      [`${DOCTOR} literal`, `${TRIAGE} literal`].sort(),
    );
  });

  test("no other file spells a stored word, outside the list of exceptions", () => {
    const listed = new Set(ALLOWED_ACCOUNT_WORDS.map(keyOf));
    const unexpected = findings
      .filter((f) => !listed.has(keyOf(f)))
      .map((f) => `${f.file}:${f.line}  [${f.word} ${f.kind}]  ${f.text}`);
    expect(unexpected).toEqual([]);
  });

  test("every exception is there exactly as often as the list says (remove what is gone)", () => {
    const wrong = ALLOWED_ACCOUNT_WORDS.filter((a) => (found.get(keyOf(a))?.length ?? 0) !== a.count).map(
      (a) => `${keyOf(a)}: the list says ${a.count}, found ${found.get(keyOf(a))?.length ?? 0}`,
    );
    expect(wrong).toEqual([]);
  });

  test("every exception says why, and is listed once", () => {
    const seen = new Set<string>();
    for (const a of ALLOWED_ACCOUNT_WORDS) {
      expect(a.why.length).toBeGreaterThan(20);
      expect(a.count).toBeGreaterThan(0);
      expect(WORDS).toContain(a.word);
      expect(seen.has(keyOf(a))).toBe(false);
      seen.add(keyOf(a));
    }
  });

  test("it bites: one comparison added to a real file is found", () => {
    const file = "packages/shared/src/care-team/chart-access.ts";
    const real = readFileSync(join(ROOT, file), "utf8");
    expect(findingsIn(file, real)).toEqual([]);
    const literal = `${real}\nexport const leftBehind = (t: string) => t !== '${DOCTOR}';\n`;
    expect(findingsIn(file, literal).map((f) => `${f.word} ${f.kind}`)).toEqual([`${DOCTOR} literal`]);
    const hidden = `${real}\nexport const leftBehind = (t: string) => t !== '${DOCTOR.slice(0, 2)}' + '${DOCTOR.slice(2)}';\n`;
    expect(findingsIn(file, hidden).map((f) => `${f.word} ${f.kind}`)).toEqual([`${DOCTOR} built`]);
  });
});

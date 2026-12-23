// apps/mobile/src/testing/accountWordScan.ts
//
// Finds the places in a source file that spell a stored account word themselves (plan
// docs/features/specialties-and-demo-entry, "The one risk" and phase G7). The words are
// written in one file, packages/shared/src/user/accountTypes.ts; phone code asks
// isClinician() or isTriage(), writes CLINICIAN or TRIAGE, types with StoredAccountType, and
// takes SQL conditions from src/db/accountTypeSql.ts. The guard
// (src/config/__tests__/accountWords.guard.test.ts) fails for anything this finds that is not
// on its list.
//
// The phone's half of apps/web/lib/accountWords.guard.test.ts, and it reads code the same way:
// with the TypeScript parser, so comments never count and a word inside a longer name
// (isDoctor, DoctorSpecialtyList, "Doctor Information") never counts. It looks for
//
//   literal   a string whose whole text is the word, in a value or a type:
//             "Doctor", 'Doctor', `Doctor`, attr="Doctor", type T = "Doctor"
//   built     an expression that works out to the word from written parts:
//             "Doc" + "tor", `Doc${"tor"}`, ["Doc", "tor"].join(""), calls such as
//             toUpperCase() on written text, String.fromCharCode(...) and atob("...")
//   name      the word as a property or member name: { Doctor: 1 }, x.Doctor, enum E { Doctor }
//   quoted    the word in quotes inside a longer text: local SQL, "account_type = 'Doctor'"
//   pattern   a regular expression that holds the word as a whole word
//   lowered   another capitalisation compared with something named like an account type:
//             user.accountType === "doctor", row.account_type.toLowerCase() === "clinician"
//
// What it cannot see, said plainly: a word put together at run time from variables or data.
// The rules tests in packages/shared and the phone's own tests of each query and screen hold
// the behaviour itself.
//
// `Doctor` is looked for everywhere, tests included. `Triage` is looked for in source files
// only (it is not renamed; tests may write it as data), as a literal, a built text or a name.
import ts from 'typescript';
import { CLINICIAN_WORDS, TRIAGE } from '@firstline/shared/user';

export type AccountWordKind = 'literal' | 'built' | 'name' | 'quoted' | 'pattern' | 'lowered';

export interface AccountWordFinding {
  file: string;
  line: number;
  word: string;
  kind: AccountWordKind;
  text: string;
}

/** The word stored for a clinician until the cutover, taken from the helper. */
export const DOCTOR_WORD = CLINICIAN_WORDS[0];
export const SCANNED_WORDS: readonly string[] = [DOCTOR_WORD, TRIAGE];

const LOWERED = /^(doctor|clinician)$/i;
const NAMED_LIKE_AN_ACCOUNT_TYPE = /account_?type|user_?type/i;

export const isTestFile = (rel: string) =>
  /\.(test|spec)\.tsx?$/.test(rel) || rel.includes('/__tests__/') || rel.includes('/__fixtures__/');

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
      if (ts.isArrayLiteralExpression(callee.expression) && method === 'join') {
        const parts = callee.expression.elements.map(fold);
        const sep = node.arguments.length === 0 ? ',' : args[0];
        if (parts.some((p) => p === undefined) || sep === undefined) return undefined;
        return parts.join(sep);
      }
      const on = fold(callee.expression);
      if (on !== undefined) {
        const given = args.every((a) => a !== undefined);
        if (method === 'toUpperCase' && args.length === 0) return on.toUpperCase();
        if (method === 'toLowerCase' && args.length === 0) return on.toLowerCase();
        if (method === 'trim' && args.length === 0) return on.trim();
        if (method === 'concat' && given) return on + args.join('');
        if (method === 'repeat' && args.length === 1 && given) return on.repeat(Number(args[0]) || 0);
        if (method === 'slice' && given) return on.slice(...args.map(Number));
        if (method === 'substring' && given) return on.substring(...(args.map(Number) as [number]));
        if (method === 'replace' && args.length === 2 && given) return on.replace(args[0]!, args[1]!);
      }
      if (
        callee.expression.getText() === 'String' &&
        method === 'fromCharCode' &&
        args.every((a) => a !== undefined)
      ) {
        return String.fromCharCode(...args.map(Number));
      }
    }
    if (ts.isIdentifier(callee) && callee.text === 'atob' && args.length === 1 && args[0] !== undefined) {
      try {
        return Buffer.from(args[0], 'base64').toString('latin1');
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

/** Every place in `source` that spells a stored account word. `file` decides test or source. */
export function accountWordsIn(file: string, source: string): AccountWordFinding[] {
  const out: AccountWordFinding[] = [];
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const lines = source.split('\n');
  const inTest = isTestFile(file);
  const add = (node: ts.Node, word: string, kind: AccountWordKind) => {
    // `Triage` is only held to the helper in source files, and only where it is the whole value.
    if (word === TRIAGE && (inTest || kind === 'quoted' || kind === 'pattern' || kind === 'lowered')) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    out.push({ file, line: line + 1, word, kind, text: lines[line].trim().slice(0, 140) });
  };
  const quotedIn = (node: ts.Node, text: string) => {
    for (const word of SCANNED_WORDS) {
      if (new RegExp(`(['"\`])${word}\\1`).test(text)) add(node, word, 'quoted');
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
    if (named && (ts.isIdentifier(named) || ts.isPrivateIdentifier(named)) && SCANNED_WORDS.includes(named.text)) {
      add(named, named.text, 'name');
    }

    if (ts.isRegularExpressionLiteral(node)) {
      for (const word of SCANNED_WORDS) {
        if (new RegExp(`\\b${word}\\b`).test(node.text)) add(node, word, 'pattern');
      }
      return;
    }

    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      if (SCANNED_WORDS.includes(node.initializer.text)) add(node.initializer, node.initializer.text, 'literal');
      else quotedIn(node.initializer, node.initializer.text);
      return;
    }

    // Another capitalisation compared with an account type.
    if (
      ts.isBinaryExpression(node) &&
      ['===', '!==', '==', '!='].includes(node.operatorToken.getText(sf))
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
          add(side, DOCTOR_WORD, 'lowered');
        }
      }
    }

    const folded =
      ts.isExpression(node) || ts.isLiteralTypeNode(node)
        ? fold(ts.isLiteralTypeNode(node) ? node.literal : node)
        : undefined;
    if (folded !== undefined) {
      if (SCANNED_WORDS.includes(folded)) {
        add(node, folded, isPlainLiteral(node) ? 'literal' : 'built');
      } else {
        quotedIn(node, folded);
      }
      // A whole written text was looked at; its parts are not looked at again.
      return;
    }
    if (ts.isTemplateExpression(node)) {
      quotedIn(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('${}'));
      for (const span of node.templateSpans) visit(span.expression);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

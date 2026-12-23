// apps/mobile/src/testing/clinicianWordScan.ts
// Finds the texts people read that say "doctor" in a source file (plan
// docs/features/specialties-and-demo-entry, D9 and phase W2). The phone's guard test
// (src/config/__tests__/clinicianWord.guard.test.ts) runs it over apps/mobile/src.
//
// The rules are the web guard's (apps/web/lib/clinicianWord.guard.test.ts), copied so both read
// a file the same way; that file runs under bun's test runner and can't be loaded by jest. Two
// rules are the phone's own:
//   - the phone queries its local database with SQL in plain strings, and the stored value in
//     quotes inside such a query (`account_type = 'Doctor'`) is not a text;
//   - a field's `placeholder` is read as it stands, so an example address there counts
//     ("doctor@example.com" was the hint in the sign-in field, for every kind of account).
//
// What it looks at: string literals, template strings and JSX text, found with the TypeScript
// parser (so comments, names of variables and types are never looked at).
//
// What it leaves alone, because nobody reads it as a word:
//   - module paths (imports), type positions, and what is passed to console.*;
//   - tokens joined to other characters with - _ / or @: routes ("doctor-notes"), ids
//     ("all-doctors"), e-mail addresses;
//   - a literal that is the one word `doctor` or `doctors` in lower case, and that word in
//     quotes inside a longer string (SQL): role words, speakers and keys the code compares
//     or sends;
//   - the stored account type `Doctor` where the code compares, lists, sends or stores it.
//     Anywhere else the capitalised word counts as text and must be on the list.
import ts from 'typescript';

export const WORD = /\bdoctors?\b/i;
// A token where the word is joined to something: a path, a CSS name, an id, an address.
const JOINED = /[\w\-/.@:[\]()$%{}*]*(?:[-_/]doctors?|doctors?[-_/@])[\w\-/.@:[\]()$%{}*]*/gi;
// The lower-case word in quotes inside a string: a value in SQL or in a message about values.
const QUOTED_VALUE = /'doctors?'/g;
// A local query: the stored account type in quotes is a value the query compares.
const SQL = /\b(SELECT|UPDATE|INSERT INTO|DELETE FROM|WHERE)\b/;
const STORED_VALUE_IN_SQL = /['"]Doctor['"]/g;
const STORED_NAMES = /^(accountType|account_type|accountTypes|authAccountType|userType|newType|oldType)$/;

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

/** The hint shown in an empty field: `placeholder="…"` or `placeholder={'…'}`. */
function isPlaceholder(node: ts.Node): boolean {
  const parent = node.parent;
  const attribute = parent && ts.isJsxExpression(parent) ? parent.parent : parent;
  return !!attribute && ts.isJsxAttribute(attribute) && attribute.name.getText() === 'placeholder';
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
    const withoutValues = SQL.test(text) ? text.replace(STORED_VALUE_IN_SQL, " ") : text;
    const withoutJoined = isPlaceholder(node) ? withoutValues : withoutValues.replace(JOINED, " ");
    if (!WORD.test(withoutJoined.replace(QUOTED_VALUE, " "))) return;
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

// ── An account type printed as it is stored ─────────────────────────────────────────────────
//
// The second way a screen says "Doctor": it prints the stored value (`{user.accountType}`).
// `rawAccountTypesIn` finds the places where a value with one of the names below reaches a
// text people read without passing through a function that gives the word (`accountTypeWord`,
// `accountTypeLabel`, a role's `label`):
//   - `{…}` between JSX tags, and the text attributes (`label`, `title`, `message`, …);
//   - `${…}` in a template string, outside console.* calls and SQL;
//   - `{type}` inside `.map(type => …)` over a list of the stored account types.
const TYPE_NAMES =
  /^(accountType|account_type|oldAccountType|newAccountType|userAccountType|user_account_type|editorAccountType|editor_account_type|currentAccountType|newType|oldType)$/;
const TEXT_ATTRIBUTES =
  /^(label|title|subtitle|message|description|placeholder|text|accessibilityLabel|accessibilityHint|value|badge)$/;
/** What a `.map` runs over when its items are the stored account types. */
const STORED_TYPE_LIST = /['"]Doctor['"]|STORED_ACCOUNT_TYPES|ACCOUNT_TYPE_VALUES|ROLE_OPTIONS/;

/** Does this expression, used as text, print a value that holds an account type as stored? */
function printsStoredType(node: ts.Expression, loopNames: ReadonlySet<string>): boolean {
  if (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node)) {
    return printsStoredType(node.expression, loopNames);
  }
  if (ts.isIdentifier(node)) return TYPE_NAMES.test(node.text) || loopNames.has(node.text);
  if (ts.isPropertyAccessExpression(node)) return TYPE_NAMES.test(node.name.text);
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return printsStoredType(node.right, loopNames);
    if (
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.PlusToken
    ) {
      return printsStoredType(node.left, loopNames) || printsStoredType(node.right, loopNames);
    }
    return false;
  }
  if (ts.isConditionalExpression(node)) {
    return printsStoredType(node.whenTrue, loopNames) || printsStoredType(node.whenFalse, loopNames);
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.some((span) => printsStoredType(span.expression, loopNames));
  }
  // `[a, b].filter(Boolean).join(' / ')`
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const method = node.expression.name.text;
    if (method === 'join' || method === 'filter') return printsStoredType(node.expression.expression, loopNames);
    return false;
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.some((element) => printsStoredType(element as ts.Expression, loopNames));
  }
  return false;
}

/** Places in a file where an account type is printed as stored. Same shape as findingsIn. */
export function rawAccountTypesIn(file: string, source: string): Finding[] {
  const out: Finding[] = [];
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const reported: Array<[number, number]> = [];
  const report = (node: ts.Node) => {
    const start = node.getStart(sf);
    // Once per place: a template inside an expression that was reported is the same place.
    if (reported.some(([from, to]) => start >= from && node.getEnd() <= to)) return;
    reported.push([start, node.getEnd()]);
    const line = sf.getLineAndCharacterOfPosition(start).line + 1;
    out.push({ file, line, text: node.getText(sf).replace(/\s+/g, ' ').trim() });
  };
  const visit = (node: ts.Node, loopNames: ReadonlySet<string>) => {
    let names = loopNames;
    // `.map(type => …)` over the stored account types: `type` holds one inside the callback.
    if (
      (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
      ts.isCallExpression(node.parent) &&
      ts.isPropertyAccessExpression(node.parent.expression) &&
      node.parent.expression.name.text === 'map' &&
      STORED_TYPE_LIST.test(node.parent.expression.expression.getText(sf))
    ) {
      const first = node.parameters[0]?.name;
      if (first && ts.isIdentifier(first)) names = new Set([...loopNames, first.text]);
      else if (first && ts.isObjectBindingPattern(first)) {
        const bound = first.elements.map((e) => e.name).filter(ts.isIdentifier).map((n) => n.text);
        names = new Set([...loopNames, ...bound.filter((n) => n === 'type')]);
      }
    }
    if (ts.isJsxExpression(node) && node.expression) {
      const parent = node.parent;
      const isChild = ts.isJsxElement(parent) || ts.isJsxFragment(parent);
      const isTextAttribute = ts.isJsxAttribute(parent) && TEXT_ATTRIBUTES.test(parent.name.getText(sf));
      if ((isChild || isTextAttribute) && printsStoredType(node.expression, names)) report(node.expression);
    } else if (
      ts.isTemplateExpression(node) &&
      !isConsoleArgument(node) &&
      !isModulePathOrType(node) &&
      !SQL.test(node.getText(sf)) &&
      printsStoredType(node, names)
    ) {
      // A template handed to a text attribute or a JSX child is reported there, once.
      const parent = node.parent;
      const key = ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent) ? parent.parent.name.getText(sf) : '';
      if (key !== 'key' && key !== 'testID') report(node);
    }
    ts.forEachChild(node, (child) => visit(child, names));
  };
  visit(sf, new Set());
  return out;
}

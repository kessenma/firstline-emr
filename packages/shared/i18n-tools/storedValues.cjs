// packages/shared/i18n-tools/storedValues.cjs
//
// Finds a translated text that is used as a value: saved, sent, compared, or used as a key.
// With a translation loaded such code would save or compare Arabic or German text. On a
// clinical status, a drug route or an event type that is a patient-safety fault.
//
// It reads source with the TypeScript parser (no type check) and follows a translated text
// from where it is made to where it is used. Used by
// packages/shared/src/i18n/storedValues.guard.test.ts, which also says what this cannot see.
//
//   const { scanRepo, scanText } = require("./storedValues.cjs");
//   scanRepo(root)                     -> { findings: [{ file, line, rule, what }], files }
//   scanText(source, "sample.tsx")     -> [{ line, rule, what }]   (one file, for tests)
//
// A finding's `rule` is one of:
//   module-scope   t() or plural() runs when the file loads: a constant holds one language for good
//   compared       the text is an operand of ===, a `case`, or searched for in a list
//   key            the text is an object key, an index, or a key of a Map or Set
//   attribute      the text is the value of value=, name=, id=, key=, href= ... of an element
//   stored-key     the text sits under a property named like a stored field (value, status, code ...)
//   sent           the text reaches a call that saves or sends (fetch, JSON.stringify, insert ...)
//   stored-list    a list mixes plain stored values with a marked text
//   unknown        a place nobody has judged yet: add it to the lists below, or fix the code
"use strict";
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const APPS = [
  { dir: "apps/web" },
  { dir: "apps/mobile/src", also: ["apps/mobile/App.tsx"] },
  { dir: "packages/shared/src" },
];
const SKIP_DIRS = /^(node_modules|\.next|\.git|\.turbo|\.expo|dist|build|out|coverage|ios|android|Pods)$/;
const TEST_FILE = /(^|\/)(__tests__|__mocks__|__fixtures__|testing)\/|\.(test|spec|stories)\.tsx?$|\.d\.ts$/;
/** The facade itself makes translated text and hands it on: not a screen, not scanned. */
const FACADE_DIR = "packages/shared/src/i18n";

// ── The lists a person keeps ───────────────────────────────────────────────────────────────

/** Attributes whose text a person reads (the marker's list, and names that end like one). */
const READ_ATTRS = new Set([
  "placeholder", "title", "label", "alt", "aria-label", "description", "helperText", "message", "text",
  "tooltip", "emptyText", "emptyMessage", "subtitle", "header", "heading", "caption", "confirmText",
  "cancelText", "confirmLabel", "cancelLabel", "buttonText", "hint", "accessibilityLabel",
  "accessibilityHint", "headerTitle", "tabBarLabel", "summary", "loadingText", "submitLabel",
  "actionLabel", "errorMessage", "successMessage", "legend", "emptyLabel", "fieldLabel", "tooltipText",
  "addLabel", "removeLabel", "okLabel", "failLabel", "continueLabel", "changeLabel", "help", "altText",
  "externalLinkText", "labelPrefix", "aria-description", "aria-valuetext", "aria-roledescription",
  "aria-placeholder", "children", "content", "noun", "prefix", "suffix", "empty", "note", "detail", "details",
  "question", "answer", "reason", "word", "words", "line", "lines", "notice", "warning", "error", "success",
  "info", "trigger", "fallback",
]);
const LOOKS_READ = /(label|labels|text|title|message|hint|placeholder|tooltip|description|caption|heading|help|error|prompt|subtitle|copy|note|notice|warning|line|lines|word|words|sentence|name\w*Label)$/i;

/** Attributes and keys that hold what is stored, sent, compared or routed on. */
const VALUE_NAMES = new Set([
  "value", "defaultValue", "values", "name", "id", "key", "href", "to", "src", "type", "className", "class",
  "style", "testID", "htmlFor", "role", "action", "method", "target", "rel", "nativeID", "accessibilityRole",
  "variant", "mode", "dir", "lang", "code", "status", "state", "kind", "route", "path", "slug", "field", "column",
  "priority", "category", "accessor", "accessorKey", "dataKey", "url", "unit", "language", "locale", "event",
  "eventType", "specialty", "gender", "severity", "source", "selected", "checked", "defaultChecked",
  "aria-controls", "aria-labelledby", "aria-describedby", "aria-owns", "aria-activedescendant",
]);

/** Calls that save or send what they are given. */
const SINK_CALLS = /^(fetch|JSON\.stringify|encodeURIComponent|encodeURI|btoa|structuredClone|localStorage\.setItem|sessionStorage\.setItem|router\.(push|replace|prefetch)|navigation\.(navigate|push|replace)|sql)$/;
const SINK_LAST = /^(post|put|patch|insert|values|upsert|where|eq|ne|inArray|like|ilike|setItem|append|navigate|redirect|mutate|mutateAsync|dispatch|emit|postMessage|setValue|setFieldValue|register|onChange|onValueChange|onSelect|onSubmit|onSave|handleChange|handleSelect|handleSave|handleSubmit|execute|query)$/;
const SINK_PREFIX = /^(save|store|persist|create|update|upsert|insert|submit|write|patch|post|put|send|upload)[A-Z]\w*$/;
const NOT_A_SINK = /^(createElement|createI18n|createContext|createPortal|updateTitle|sendToast)$/;

/** Calls that look a text up as a key, or compare with it. */
const KEY_METHODS = /^(has|get|delete|add)$/;
const COMPARE_METHODS = /^(includes|indexOf|lastIndexOf|startsWith|endsWith|match|test|findIndex)$/;

/** Calls whose text arguments a person reads at once, and state setters of shown text. */
const SHOW_CALLS = /^(Alert\.alert|alert|confirm|window\.alert|window\.confirm|toast(\.(success|error|info|warning|message))?|showToast|setToast|triggerToast|showError|showSuccess|showAlert|console\.\w+|Error|TypeError|String|isolate|stripIsolates|React\.createElement|createElement|cloneElement|clinicalDateOr|cn|clsx|notify|removedLocally|wordFitFontScale|readMeasureEntry|typedNumberHelp)$/;
/** Components that only draw their `value=` (a field nobody can type in). */
const DRAWN_VALUE_TAGS = new Set(["ReadOnlyField"]);
const SET_CALLS = /^set([A-Z]\w*)?(Error|ErrorMessage|Warning|Notice|Success|SuccessMessage|StatusMessage|Toast|Title|Label|Hint|Feedback|Banner)$/;
/** Lists of shown parts are built with these; what is pushed is joined and drawn. */
const LIST_BUILDERS = /^(push|unshift|concat)$/;
/** Methods that give back text (or a list of texts) made from the text they are called on. */
const TEXT_METHODS = /^(trim|trimStart|trimEnd|toLowerCase|toUpperCase|toLocaleLowerCase|toLocaleUpperCase|normalize|slice|substring|padEnd|padStart|replace|replaceAll|concat|toString|join|filter|map|flatMap|sort|reverse|flat|split|at|charAt|repeat)$/;
/** Methods that only look at the text they are called on: searching the shown word is fine. */
const LOOK_METHODS = /^(includes|startsWith|endsWith|indexOf|lastIndexOf|localeCompare|match|search|test|forEach|some|every|find|findIndex|length|charCodeAt|codePointAt)$/;
/** Hooks and helpers that hand their argument back unchanged. */
const PASS_THROUGH = /^(useMemo|useCallback|React\.useMemo|React\.useCallback|Object\.freeze|Object\.values|Object\.entries|Array\.from|Promise\.resolve)$/;

// ── Files ──────────────────────────────────────────────────────────────────────────────────

function listFiles(root, dir) {
  const out = [];
  const walk = (rel) => {
    let entries = [];
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const child = rel + "/" + e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.test(e.name)) walk(child);
      } else if (/\.tsx?$/.test(e.name)) out.push(child);
    }
  };
  walk(dir);
  return out.sort();
}

function repoFiles(root) {
  const out = [];
  for (const app of APPS) {
    for (const rel of app.also || []) if (fs.existsSync(path.join(root, rel))) out.push(rel);
    out.push(...listFiles(root, app.dir));
  }
  return out.filter((rel) => !TEST_FILE.test(rel) && !rel.startsWith(FACADE_DIR + "/"));
}

/** Where an import points, as a path from the repository root without extension or `/index`. */
function resolveImport(fromRel, spec) {
  let target = null;
  if (spec.startsWith(".")) target = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  else if (spec.startsWith("@/")) target = (fromRel.startsWith("apps/mobile/") ? "apps/mobile/src/" : "apps/web/") + spec.slice(2);
  else if (spec === "@firstline/shared") target = "packages/shared/src";
  else if (spec.startsWith("@firstline/shared/")) target = "packages/shared/src/" + spec.slice("@firstline/shared/".length);
  if (target === null) return null;
  return target.replace(/\.tsx?$/, "").replace(/\/index$/, "");
}
const isFacade = (target) => target === FACADE_DIR || target === FACADE_DIR + "/core" || target === FACADE_DIR + "/dates";
const moduleOf = (rel) => rel.replace(/\.tsx?$/, "").replace(/\/index$/, "");

// ── One file ───────────────────────────────────────────────────────────────────────────────

const calleeName = (n) =>
  ts.isIdentifier(n)
    ? n.text
    : ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.name)
      ? (calleeName(n.expression) ? calleeName(n.expression) + "." : "?.") + n.name.text
      : "";
const lastPart = (name) => name.slice(name.lastIndexOf(".") + 1);
/** The last two parts of a dotted name: "p.router.push" -> "router.push". */
const lastTwo = (name) => name.split(".").slice(-2).join(".");
const named = (pattern, name) => pattern.test(name) || pattern.test(lastTwo(name)) || pattern.test(lastPart(name));
const isFunctionLike = (n) =>
  ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n) ||
  ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) || ts.isConstructorDeclaration(n);
const COMPARE_OPS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanEqualsToken,
]);
const PASS_OPS = new Set([
  ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken,
]);

/**
 * Reads one file.
 *   shared.labelFns     Map "module#name" -> true: functions (anywhere) that return translated text
 *   shared.descriptors  Map "module#name" -> true: module constants that hold marked texts
 * Returns the findings and what this file adds to the two maps.
 */
function readFile(source, rel, shared) {
  const kind = /\.tsx$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, kind);
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const textOf = (node) => node.getText(sf).replace(/\s+/g, " ").slice(0, 90);
  const findings = [];
  const seen = new Set();
  const report = (node, rule, what) => {
    const key = node.getStart(sf) + rule;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ line: lineOf(node), rule, what: `${what}: ${textOf(node)}` });
  };

  // Names in this file that make translated text ("t"), mark a text ("msg"), or hold marks ("held").
  const makers = new Map();
  const here = moduleOf(rel);
  const known = (map, target, name) => map.has(target + "#" + name) || map.has(path.posix.dirname(target) + "#" + name);
  (function survey(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const target = resolveImport(rel, node.moduleSpecifier.text);
      const named = node.importClause && node.importClause.namedBindings;
      if (target !== null && named && ts.isNamedImports(named)) {
        for (const el of named.elements) {
          const original = (el.propertyName || el.name).text;
          if (isFacade(target) || /(^|\/)i18n\/server$/.test(target)) {
            if (original === "t" || original === "plural") makers.set(el.name.text, "t");
            if (original === "msg") makers.set(el.name.text, "msg");
          } else if (known(shared.labelFns, target, original)) makers.set(el.name.text, "t");
          else if (known(shared.descriptors, target, original)) makers.set(el.name.text, "held");
        }
      }
    }
    // const { t } = await requestI18n()  /  const { t } = i18nFor(lang)  /  const { t } = createI18n(...)
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      let init = node.initializer;
      if (ts.isAwaitExpression(init)) init = init.expression;
      if (ts.isCallExpression(init) && /^(requestI18n|i18nFor|createI18n|currentI18n|getRequestI18n)$/.test(lastPart(calleeName(init.expression)))) {
        for (const el of node.name.elements) {
          const original = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : ts.isIdentifier(el.name) ? el.name.text : "";
          if ((original === "t" || original === "plural") && ts.isIdentifier(el.name)) makers.set(el.name.text, "t");
        }
      }
    }
    ts.forEachChild(node, survey);
  })(sf);

  /** t("…"), plural(…), a label function, or i18n.t(…). */
  const isTextCall = (node) => {
    if (!ts.isCallExpression(node)) return false;
    const callee = node.expression;
    if (ts.isIdentifier(callee)) return makers.get(callee.text) === "t";
    if (ts.isPropertyAccessExpression(callee) && (callee.name.text === "t" || callee.name.text === "plural")) {
      const owner = calleeName(callee.expression);
      return /i18n$/i.test(owner) || (ts.isCallExpression(callee.expression) && /^(currentI18n|getRequestI18n)$/.test(calleeName(callee.expression.expression)));
    }
    return false;
  };
  const isMarkCall = (node) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && makers.get(node.expression.text) === "msg";

  /** True when the expression is, or is put together from, translated text. */
  const givesText = (expr) => {
    if (!expr) return false;
    if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isNonNullExpression(expr) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(expr))) return givesText(expr.expression);
    if (isTextCall(expr)) return true;
    if (ts.isConditionalExpression(expr)) return givesText(expr.whenTrue) || givesText(expr.whenFalse);
    if (ts.isBinaryExpression(expr) && PASS_OPS.has(expr.operatorToken.kind)) return givesText(expr.left) || givesText(expr.right);
    if (ts.isTemplateExpression(expr)) return expr.templateSpans.some((s) => givesText(s.expression));
    if (ts.isArrayLiteralExpression(expr)) return expr.elements.some((e) => givesText(ts.isSpreadElement(e) ? e.expression : e));
    if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) && TEXT_METHODS.test(expr.expression.name.text)) return givesText(expr.expression.expression);
    return false;
  };

  // Functions of this file that return translated text: their calls are translated text too.
  const functions = [];
  (function collect(node) {
    if (ts.isFunctionDeclaration(node) && node.name && node.body) functions.push({ name: node.name.text, fn: node, top: node.parent === sf });
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
      const statement = node.parent && node.parent.parent;
      functions.push({ name: node.name.text, fn: node.initializer, top: !!statement && statement.parent === sf });
    }
    ts.forEachChild(node, collect);
  })(sf);
  const returnsOf = (fn) => {
    if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return [fn.body];
    const out = [];
    (function walk(node) {
      if (node !== fn && isFunctionLike(node)) return;
      if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
      ts.forEachChild(node, walk);
    })(fn);
    return out;
  };
  const labelFns = new Set();
  for (let again = true; again; ) {
    again = false;
    for (const f of functions) {
      if (makers.get(f.name) === "t") continue;
      if (returnsOf(f.fn).some(givesText)) {
        makers.set(f.name, "t");
        if (f.top) labelFns.add(f.name);
        again = true;
      }
    }
  }

  // Module constants that hold marked texts: `const X = msg("…")`, `const LIST = [msg("…"), …]`.
  const descriptors = new Set();
  for (const statement of sf.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const d of statement.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || !d.initializer) continue;
      let init = d.initializer;
      while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(init))) init = init.expression;
      const direct = isMarkCall(init) || (ts.isArrayLiteralExpression(init) && init.elements.some(isMarkCall));
      if (direct) {
        descriptors.add(d.name.text);
        makers.set(d.name.text, "held");
      }
    }
  }

  // ── Where a translated text goes ───────────────────────────────────────────────────────

  const inFunction = (node) => {
    for (let p = node.parent; p; p = p.parent) if (isFunctionLike(p)) return true;
    return false;
  };
  const propName = (name) => (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name) ? name.text : null);
  const tagOf = (attr) => {
    const owner = attr.parent && attr.parent.parent;
    return owner && (ts.isJsxOpeningElement(owner) || ts.isJsxSelfClosingElement(owner)) ? owner.tagName.getText(sf) : "";
  };
  const attrNameOf = (attr) => (ts.isIdentifier(attr.name) ? attr.name.text : attr.name.getText(sf));

  /** Is the name one a person reads, one that is stored, or neither? */
  const judgeName = (name) => {
    if (VALUE_NAMES.has(name) || /^data-/.test(name)) return "value";
    if (READ_ATTRS.has(name) || LOOKS_READ.test(name)) return "read";
    return "unknown";
  };

  /** The object or list `node` sits in: does it reach a call that saves or sends? */
  const carriedTo = (node) => {
    for (let p = node.parent, child = node; p; child = p, p = p.parent) {
      if (ts.isObjectLiteralExpression(p) || ts.isArrayLiteralExpression(p) || ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) ||
          ts.isSpreadAssignment(p) || ts.isSpreadElement(p) || ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isConditionalExpression(p)) continue;
      if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.arguments && p.arguments.includes(child)) {
        const name = calleeName(p.expression);
        if (isSink(name)) return { node: p, name };
        if (/^JSON\.stringify$/.test(name)) return { node: p, name };
        return null;
      }
      return null;
    }
    return null;
  };
  const isSink = (name) => {
    const last = lastPart(name);
    if (NOT_A_SINK.test(last)) return false;
    return SINK_CALLS.test(name) || SINK_CALLS.test(lastTwo(name)) || SINK_LAST.test(last) || SINK_PREFIX.test(last);
  };

  const followed = new Set();
  /** Follows the uses of a variable that holds translated text (or a marked text). */
  const followName = (decl, name, strict, depth, isList) => {
    if (depth > 4) return;
    let scope = decl.parent;
    while (scope && !ts.isBlock(scope) && !ts.isSourceFile(scope) && !isFunctionLike(scope)) scope = scope.parent;
    if (!scope) scope = sf;
    const mark = scope.pos + ":" + name;
    if (followed.has(mark)) return;
    followed.add(mark);
    (function walk(node) {
      if (ts.isIdentifier(node) && node.text === name && node !== decl) {
        const p = node.parent;
        const isNameOnly =
          (ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isPropertyAssignment(p) && p.name === node) ||
          (ts.isVariableDeclaration(p) && p.name === node) || (ts.isBindingElement(p) && (p.name === node || p.propertyName === node)) ||
          ts.isJsxAttribute(p) || ts.isParameter(p) || ts.isImportSpecifier(p) || ts.isExportSpecifier(p) || ts.isTypeReferenceNode(p) ||
          ts.isTypeQueryNode(p) || ts.isPropertySignature(p) || ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p) || ts.isLabeledStatement(p);
        if (!isNameOnly) judge(node, strict, depth + 1, isList);
      }
      ts.forEachChild(node, walk);
    })(scope);
  };

  /**
   * Judges where the expression `start` goes. `strict` is true for translated text (a place
   * nobody judged is a finding) and false for a marked text, which is inert until shown.
   */
  function judge(start, strict, depth, listFromStart) {
    let node = start;
    let isList = !!listFromStart;
    for (;;) {
      const p = node.parent;
      if (!p) return;
      if (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(p)) ||
          ts.isAwaitExpression(p) || ts.isSpreadElement(p)) { node = p; continue; }
      if (ts.isConditionalExpression(p)) {
        if (p.condition === node) return;
        node = p; continue;
      }
      if (ts.isPrefixUnaryExpression(p) || ts.isTypeOfExpression(p) || ts.isExpressionStatement(p) || ts.isIfStatement(p)) return;
      if (ts.isBinaryExpression(p)) {
        const op = p.operatorToken.kind;
        if (COMPARE_OPS.has(op)) return report(p, "compared", "a translated text is compared");
        if (op === ts.SyntaxKind.InKeyword) return report(p, "key", "a translated text is looked up as a key");
        if (op === ts.SyntaxKind.AmpersandAmpersandToken && p.left === node) return;
        if (PASS_OPS.has(op) || op === ts.SyntaxKind.CommaToken) { node = p; continue; }
        if (op === ts.SyntaxKind.EqualsToken || op === ts.SyntaxKind.PlusEqualsToken || op === ts.SyntaxKind.QuestionQuestionEqualsToken || op === ts.SyntaxKind.BarBarEqualsToken) {
          if (p.right !== node) return;
          if (ts.isIdentifier(p.left)) return followName(p.left, p.left.text, strict, depth, isList);
          if (ts.isPropertyAccessExpression(p.left)) return judgeUnder(p, p.left.name.text, strict, start);
          if (ts.isElementAccessExpression(p.left)) return strict ? report(p, "unknown", "a translated text is stored in a computed place") : undefined;
          return;
        }
        return strict ? report(p, "unknown", "a translated text is used in an expression nobody judged") : undefined;
      }
      if (ts.isTemplateSpan(p)) { node = p.parent; continue; }
      if (ts.isTaggedTemplateExpression(p)) return report(p, "sent", "a translated text is put into a tagged template");
      if (ts.isArrayLiteralExpression(p)) {
        if (!strict && p.elements.some((e) => ts.isStringLiteralLike(e)) && p.elements.some(isMarkCall)) {
          report(p, "stored-list", "a list mixes plain stored values with a marked text");
        }
        const sink = carriedTo(node);
        if (sink) return report(sink.node, "sent", `a translated text is given to ${sink.name}()`);
        node = p; isList = true; continue;
      }
      if (ts.isPropertyAccessExpression(p) && p.expression === node) {
        const method = p.name.text;
        const call = p.parent && ts.isCallExpression(p.parent) && p.parent.expression === p ? p.parent : null;
        if (isList && call && /^(includes|indexOf|lastIndexOf|some|find|findIndex)$/.test(method)) return report(call, "compared", "a list of translated texts is searched");
        if (!strict && method === "message") return; // the English of a marked text
        if (call && TEXT_METHODS.test(method)) { node = call; continue; }
        if (LOOK_METHODS.test(method) || LIST_BUILDERS.test(method)) return;
        if (!strict) return;
        return report(p, "unknown", `a translated text is used through .${method}`);
      }
      if (ts.isElementAccessExpression(p)) {
        if (p.argumentExpression === node) return report(p, "key", "a translated text is used as an index or key");
        node = p; continue;
      }
      if (ts.isComputedPropertyName(p)) return report(p, "key", "a translated text is used as an object key");
      if (ts.isCaseClause(p)) return report(p, "compared", "a translated text is a case of a switch");
      if (ts.isJsxExpression(p)) {
        const gp = p.parent;
        if (ts.isJsxAttribute(gp)) {
          const name = attrNameOf(gp);
          const verdict = judgeName(name);
          if (verdict === "value" && name === "value" && DRAWN_VALUE_TAGS.has(tagOf(gp))) return;
          if (verdict === "value") return report(gp, "attribute", `a translated text is the ${name}= of <${tagOf(gp)}>`);
          if (verdict === "unknown" && strict && !/^on[A-Z]/.test(name)) return report(gp, "unknown", `a translated text is given to ${name}= of <${tagOf(gp)}>, a prop nobody judged`);
          return;
        }
        return; // drawn as a child
      }
      if (ts.isJsxSpreadAttribute(p)) return;
      if (ts.isPropertyAssignment(p) && p.initializer === node) {
        const name = propName(p.name);
        if (name === null) return strict ? report(p, "unknown", "a translated text is stored under a computed key") : undefined;
        return judgeUnder(p, name, strict, start);
      }
      if (ts.isShorthandPropertyAssignment(p)) return judgeUnder(p, p.name.text, strict, start);
      if (ts.isPropertyDeclaration(p) && p.initializer === node) return judgeUnder(p, p.name.getText(sf), strict, start);
      if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.arguments && p.arguments.includes(node)) {
        const name = calleeName(p.expression);
        const last = lastPart(name);
        const callee = p.expression;
        if (ts.isIdentifier(callee) && (makers.get(callee.text) === "t" || makers.get(callee.text) === "msg")) return; // a message or its values
        if (isTextCall(p)) return;
        if (isSink(name)) return report(p, "sent", `a translated text is given to ${name}()`);
        if (KEY_METHODS.test(last)) return report(p, "key", `a translated text is the key of .${last}()`);
        if (last === "set" && p.arguments[0] === node) return report(p, "key", "a translated text is the key of .set()");
        if (COMPARE_METHODS.test(last)) return report(p, "compared", `a translated text is looked for with .${last}()`);
        if (named(SHOW_CALLS, name) || SET_CALLS.test(last) || LIST_BUILDERS.test(last) || last === "set" || last === "localeCompare") return;
        if (named(PASS_THROUGH, name)) { node = p; continue; }
        // A function of this file: go on inside it, at the parameter the text is given to.
        const local = ts.isIdentifier(callee) ? functions.find((f) => f.name === callee.text) : undefined;
        const param = local ? local.fn.parameters[p.arguments.indexOf(node)] : undefined;
        if (param && ts.isIdentifier(param.name)) return followName(param.name, param.name.text, strict, depth, isList);
        if (!strict) return;
        return report(p, "unknown", `a translated text is given to ${name || "a call"}(), which nobody judged`);
      }
      if (ts.isVariableDeclaration(p) && p.initializer === node) {
        if (ts.isIdentifier(p.name)) return followName(p.name, p.name.text, strict, depth, isList);
        return;
      }
      if (ts.isBindingElement(p) && p.initializer === node) {
        if (ts.isIdentifier(p.name)) return followName(p.name, p.name.text, strict, depth, isList);
        return;
      }
      if (ts.isParameter(p) && p.initializer === node) {
        if (ts.isIdentifier(p.name)) return followName(p.name, p.name.text, strict, depth, isList);
        return;
      }
      if (ts.isReturnStatement(p) || ts.isArrowFunction(p) || ts.isYieldExpression(p) || ts.isThrowStatement(p)) return; // the caller's use: label functions are followed by name
      if (ts.isExportAssignment(p)) return;
      if (!strict) return;
      return report(p, "unknown", `a translated text is used in a place nobody judged (${ts.SyntaxKind[p.kind]})`);
    }
  }

  /** A translated text under a property or field called `name`. */
  function judgeUnder(holder, name, strict, start) {
    // The values of a message are placeholders ({kind}, {status}), not stored fields.
    const object = holder.parent;
    const call = object && ts.isObjectLiteralExpression(object) ? object.parent : null;
    if (call && ts.isCallExpression(call) && call.arguments[1] === object && (isTextCall(call) || (ts.isIdentifier(call.expression) && makers.get(call.expression.text) === "t"))) return;
    if (call && ts.isCallExpression(call) && call.arguments[2] === object && isTextCall(call)) return;
    const verdict = judgeName(name);
    if (verdict === "value") return report(holder, "stored-key", `a translated text is stored under "${name}"`);
    const sink = carriedTo(holder);
    if (sink) return report(sink.node, "sent", `a translated text is given to ${sink.name}()`);
    // The object itself may be kept in a variable and sent later.
    for (let p = holder.parent; p; p = p.parent) {
      if (ts.isObjectLiteralExpression(p) || ts.isArrayLiteralExpression(p) || ts.isPropertyAssignment(p) || ts.isParenthesizedExpression(p) || ts.isAsExpression(p)) continue;
      if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) followCarrier(p.name);
      break;
    }
  }

  /** A variable that holds an object or list with translated text in it: only sending it is a finding. */
  function followCarrier(decl) {
    let scope = decl.parent;
    while (scope && !ts.isBlock(scope) && !ts.isSourceFile(scope) && !isFunctionLike(scope)) scope = scope.parent;
    if (!scope) return;
    (function walk(node) {
      if (ts.isIdentifier(node) && node.text === decl.text && node !== decl) {
        const sink = carriedTo(node);
        if (sink) report(sink.node, "sent", `an object that holds a translated text is given to ${sink.name}()`);
      }
      ts.forEachChild(node, walk);
    })(scope);
  }

  (function visit(node) {
    if (isTextCall(node)) {
      if (!inFunction(node)) report(node, "module-scope", "translated when the file loads, so the constant holds one language for good");
      else judge(node, true, 0);
    } else if (isMarkCall(node)) {
      judge(node, false, 0);
    } else if (ts.isIdentifier(node) && makers.get(node.text) === "held") {
      const p = node.parent;
      const isUse = !(ts.isVariableDeclaration(p) && p.name === node) && !ts.isImportSpecifier(p) && !ts.isExportSpecifier(p) &&
        !(ts.isPropertyAccessExpression(p) && p.name === node) && !(ts.isPropertyAssignment(p) && p.name === node);
      if (isUse) judge(node, false, 0);
    }
    ts.forEachChild(node, visit);
  })(sf);

  findings.sort((a, b) => a.line - b.line);
  return { findings, labelFns: [...labelFns].map((n) => here + "#" + n), descriptors: [...descriptors].map((n) => here + "#" + n) };
}

/** One file on its own, for tests. `shared` may name label functions of other files. */
function scanText(source, rel, shared) {
  const maps = { labelFns: new Map(), descriptors: new Map() };
  for (const key of (shared && shared.labelFns) || []) maps.labelFns.set(key, true);
  for (const key of (shared && shared.descriptors) || []) maps.descriptors.set(key, true);
  return readFile(source, rel || "sample.tsx", maps).findings;
}

/** Every source file of the two apps and the shared package. */
function scanRepo(root) {
  const files = repoFiles(root).map((rel) => ({ rel, source: fs.readFileSync(path.join(root, rel), "utf8") }));
  const shared = { labelFns: new Map(), descriptors: new Map() };
  // Only files that can hold a translated text are parsed: they name the facade, or import
  // something that gives translated text. Repeated until no new label function turns up.
  let results = new Map();
  for (let round = 0; round < 6; round++) {
    const names = new Set([...shared.labelFns.keys(), ...shared.descriptors.keys()].map((k) => k.slice(k.indexOf("#") + 1)));
    const wanted = names.size ? new RegExp("\\b(" + [...names].map((n) => n.replace(/[$]/g, "\\$")).join("|") + ")\\b") : null;
    let grew = false;
    results = new Map();
    for (const f of files) {
      if (!/\bi18n\b/.test(f.source) && !(wanted && wanted.test(f.source))) continue;
      const read = readFile(f.source, f.rel, shared);
      results.set(f.rel, read.findings);
      for (const key of read.labelFns) if (!shared.labelFns.has(key)) { shared.labelFns.set(key, true); grew = true; }
      for (const key of read.descriptors) if (!shared.descriptors.has(key)) { shared.descriptors.set(key, true); grew = true; }
    }
    if (!grew) break;
  }
  const findings = [];
  for (const [file, list] of results) for (const f of list) findings.push({ file, ...f });
  return { findings, files: results.size, labelFns: [...shared.labelFns.keys()].sort(), descriptors: [...shared.descriptors.keys()].sort() };
}

module.exports = { scanRepo, scanText, repoFiles, resolveImport, READ_ATTRS, VALUE_NAMES };

if (require.main === module) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, "..", "..", ".."));
  const result = scanRepo(root);
  for (const f of result.findings) console.log(`${f.file}:${f.line}  [${f.rule}]  ${f.what}`);
  console.log(`${result.findings.length} findings in ${result.files} files read; ${result.labelFns.length} label functions, ${result.descriptors.length} constants of marked texts`);
  process.exit(result.findings.length ? 1 : 0);
}

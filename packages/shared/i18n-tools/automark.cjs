// packages/shared/i18n-tools/automark.cjs
//
// The build-time marker (docs/features/languages, decision D3). It finds English text in
// places that are drawn on screen and wraps it in a lookup call. Source files on disk are
// never touched: the build configs run it through `automark-loader.cjs` just before the
// normal compile, and only when `UI_LANGUAGES` offers a language besides English.
//
//   transform(source, filename, opts?) ->
//     { code, changed, messages, leftovers, handMarks, ranges, error? }
//   opts.runtime   module the lookup calls are imported from (default: the shared facade)
//   opts.compared  Set of texts the app's code compares; left out, it is read from the app
//                  the file belongs to (comparedTexts), `false` switches the check off
//
// What it marks, inside functions only:
//   text      <p>Save</p>                           <p>{__t("Save")}</p>
//   mixed     <p>Hello {name}, welcome</p>           <p>{__tx("Hello {name}, welcome", { name })}</p>
//   attr      placeholder="Search"                   placeholder={__t("Search")}
//   expr      {busy ? "Saving…" : "Save"}            {busy ? __t("Saving…") : __t("Save")}
//   template  title={`Delete ${user.name}`}          title={__t("Delete {name}", { name: user.name })}
//   call      toast("Saved"), Alert.alert("A", "B")  toast(__t("Saved"))
//   label     <b><Plus /> Add vitals</b>             <b><Plus />{" "}{__t("Add vitals")}</b>
//   rich      <T>Read the <a href={x}>terms</a></T>  <T message="Read the <0>terms</0>" …>…</T>
//
// What it never marks: anything that is not drawn. Object keys, class names, test ids,
// routes, stored values, comparisons, log lines and what is sent to a server are not in
// the list above, and the rules below keep the marked places clear of them. A text that
// the code compares anywhere in the app is not marked where it is handed on (a prop of a
// component, a state setter): it could reach that comparison translated.
//
// It edits the text of the file in place (no reprint), so every unmarked character and
// every line number stays as it was. The same edits can later be written into the files.
"use strict";
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const RUNTIME = "@firstline/shared/i18n/auto";
const FACADE = /(^|\/)(@firstline\/shared\/i18n(\/react)?|i18n\/server)$/;

/** Attributes whose text a person reads. */
const READ_ATTRS = new Set([
  "placeholder", "title", "label", "alt", "aria-label", "description", "helperText", "message", "text",
  "tooltip", "emptyText", "emptyMessage", "subtitle", "header", "heading", "caption", "confirmText",
  "cancelText", "confirmLabel", "cancelLabel", "buttonText", "hint", "accessibilityLabel",
  "accessibilityHint", "headerTitle", "tabBarLabel", "summary", "loadingText", "submitLabel",
  "actionLabel", "errorMessage", "successMessage", "legend", "emptyLabel",
  // Added after reading every attribute that held words and was not marked (both apps):
  "fieldLabel", "tooltipText", "addLabel", "removeLabel", "okLabel", "failLabel", "continueLabel",
  "changeLabel", "help", "altText", "externalLinkText", "labelPrefix",
]);
/** An attribute that is not on the list but is named like one that is read: reported, not marked. */
const LOOKS_READ = /(label|text|title|message|hint|placeholder|tooltip|description|caption|heading|help|error|prompt|subtitle)$/i;
/** An example address in a placeholder is the same in every language. */
const ADDRESS = /^(https?:\/\/\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/;

/** Calls whose text arguments are shown to a person at once. (`prompt` is left out: its second argument comes back as data.) */
const SHOW_CALLS = /^(Alert\.alert|alert|confirm|window\.alert|window\.confirm|toast(\.(success|error|info|warning|message))?|showToast|setToast|triggerToast|showError|showSuccess|showAlert)$/;
/**
 * State setters whose text is shown later: `setError`, `setUploadError`, `setNotice` ...
 * A setter's value can also be compared or sent, so a text given to one is marked only when
 * the same file never compares that text. Setters of anything else (`setStatus`, `setMessage`,
 * `setValue`) are never marked: what they hold is often stored or sent.
 */
const SET_CALLS = /^set([A-Z]\w*)?(Error|ErrorMessage|Warning|Notice|Success|SuccessMessage|StatusMessage)$/;
/** Keys of an object given to a show call that hold text (`toast({ title, description })`). */
const SHOW_KEYS = /^(text|title|message|description|label)$/;

/** Elements whose content is never translated. */
const SKIP_ELEMENTS = new Set(["code", "pre", "style", "script", "Script", "kbd", "samp", "Trans", "Clinical", "Code"]);

const hasLetter = (s) => /\p{L}/u.test(s);
/** Attributes that say how an icon looks, never what it says. */
const LOOKS_ONLY = /^(className|class|style|size|color|fill|stroke|strokeWidth|width|height|aria-hidden|name|key|testID|data-testid)$/;

/** True for text that reads like words, false for ids, class lists, paths, colours. */
function looksProse(s) {
  const x = s.trim();
  if (x.length < 2 || !hasLetter(x)) return false;
  if (/^(https?:|mailto:|tel:|\/|\.\/|\.\.\/|@\/|#[0-9a-fA-F]{3,8}$|rgba?\(|hsla?\()/.test(x)) return false;
  if (/^[a-z][\w-]*$/.test(x)) return false; // one lower-case token: an id, a class, a key
  if (/^[A-Z0-9_]+$/.test(x) && x.length > 3) return false; // CONSTANT_CASE
  if (/^[a-z]+([A-Z][a-z0-9]+)+$/.test(x)) return false; // camelCase
  if (/^[\w-]+([.:/][\w-]+)+$/.test(x)) return false; // a.b.c, file.ext, a/b, a:b
  if (/\b(flex|grid|px-|py-|mt-|mb-|text-(xs|sm|base|lg|xl)|bg-|rounded|border-|w-full|items-center|justify-)/.test(x)) return false;
  return true;
}

/** JSX text as React draws it: lines trimmed and joined with one space, empty lines dropped. */
function cleanJsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/);
  let last = 0;
  for (let i = 0; i < lines.length; i++) if (/[^ \t]/.test(lines[i])) last = i;
  let out = "";
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/\t/g, " ");
    if (i !== 0) line = line.replace(/^[ ]+/, "");
    if (i !== lines.length - 1) line = line.replace(/[ ]+$/, "");
    if (line) out += i !== last ? line + " " : line;
  }
  return out;
}

/**
 * Text with HTML entities (`&apos;`, `&nbsp;`) as the compiler reads it. The compiler itself
 * is asked, so the answer cannot differ from the build's. Returns null when it cannot tell.
 */
function decodeWithCompiler(raw, asAttribute) {
  try {
    const src = asAttribute ? `x=<a b="${raw}"/>` : `x=<a>${raw}</a>`;
    const out = ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext } }).outputText;
    const sf = ts.createSourceFile("o.js", out, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    let found = null;
    const visit = (n) => {
      if (found !== null) return;
      if (ts.isCallExpression(n)) {
        const arg = asAttribute ? n.arguments[1] : n.arguments[2];
        if (asAttribute && arg && ts.isObjectLiteralExpression(arg) && arg.properties[0] && ts.isPropertyAssignment(arg.properties[0]) && ts.isStringLiteralLike(arg.properties[0].initializer)) found = arg.properties[0].initializer.text;
        else if (!asAttribute && arg && ts.isStringLiteralLike(arg)) found = arg.text;
        else if (!asAttribute && !arg) found = "";
        return;
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return found;
  } catch {
    return null;
  }
}

// ── Texts the code compares ─────────────────────────────────────────────────────────────
//
// A text handed to a component as a prop, or to a state setter, travels on: the component may
// compare it (`label === "Account Type"`), and a translated text would then take the other
// branch. One file cannot see that, so the whole app is read once and every text that any
// file compares is kept out of those two places. It is reported as a leftover instead.

const COMPARED_RE = [
  /(?:===|!==|==|!=)\s*(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g,
  /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1\s*(?:===|!==|==|!=)/g,
  /\bcase\s+(["'`])((?:\\.|(?!\1)[^\\\n])*)\1\s*:/g,
  /\.(?:includes|startsWith|endsWith|indexOf)\(\s*(["'`])((?:\\.|(?!\1)[^\\\n])*)\1\s*\)/g,
];
const unescape = (text) => text.replace(/\\(.)/g, "$1");

/** The texts one source file compares, tests against a `case`, or searches for. */
function comparedIn(source) {
  const out = new Set();
  for (const re of COMPARED_RE) {
    re.lastIndex = 0;
    for (let m = re.exec(source); m; m = re.exec(source)) if (hasLetter(m[2])) out.add(unescape(m[2]));
  }
  return out;
}

/** The app a file belongs to: the nearest folder above it that holds a package.json. */
function appRootOf(file) {
  let dir = path.dirname(path.resolve(String(file)));
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(path.join(dir, "package.json"))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

const SCAN_SKIP = /^(node_modules|\.next|\.git|dist|build|out|coverage|ios|android|Pods|public|assets|__tests__|__mocks__)$/;
const scans = new Map();

/**
 * Every text compared anywhere in an app's sources and in the shared package (tests left
 * out). Read once per process and app; a build always starts a fresh process.
 */
function comparedTexts(appRoot) {
  if (!appRoot) return new Set();
  const key = path.resolve(appRoot);
  if (scans.has(key)) return scans.get(key);
  const out = new Set();
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!SCAN_SKIP.test(e.name)) walk(path.join(dir, e.name));
      } else if (/\.(tsx?|jsx?)$/.test(e.name) && !/\.(test|spec|stories|d)\.[tj]sx?$/.test(e.name)) {
        try {
          for (const text of comparedIn(fs.readFileSync(path.join(dir, e.name), "utf8"))) out.add(text);
        } catch {
          /* an unreadable file compares nothing */
        }
      }
    }
  };
  walk(key);
  walk(path.resolve(__dirname, "../src"));
  scans.set(key, out);
  return out;
}

function scriptKind(filename) {
  if (/\.tsx$/.test(filename)) return ts.ScriptKind.TSX;
  if (/\.jsx$/.test(filename)) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/.test(filename)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function transform(source, filename, opts = {}) {
  const runtime = opts.runtime || RUNTIME;
  const messages = [];
  const leftovers = [];
  const handMarks = [];
  const result = (extra) => ({ code: source, changed: false, messages, leftovers, handMarks, ranges: [], ...extra });
  if (/^\s*\/\/\s*i18n-auto:\s*off\b/m.test(source)) return result();

  const sf = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, scriptKind(filename));
  if (sf.parseDiagnostics && sf.parseDiagnostics.length) {
    const first = sf.parseDiagnostics[0];
    leftovers.push({ why: "parse error", text: String(ts.flattenDiagnosticMessageText(first.messageText, " ")).slice(0, 80), line: 0 });
    return result({ error: true });
  }

  // Texts compared anywhere in this file's app: given by the caller, or read from disk.
  const comparedInApp = opts.compared instanceof Set ? opts.compared : opts.compared === false ? new Set() : comparedTexts(appRootOf(filename));
  /** Refuses a text that flows on (a prop of a component, a setter) when the code compares it. */
  const flowsOn = (value, at) => {
    if (compared.has(value) || comparedInApp.has(value)) return left("the code compares this text", value, at), true;
    return false;
  };

  const edits = [];
  const used = { __t: false, __tx: false };
  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const textOf = (node) => source.slice(node.getStart(sf), node.end);
  const note = (message, kind, node) => messages.push({ message, kind, line: lineOf(node.getStart(sf)), start: node.getStart(sf) });
  const left = (why, text, node) =>
    leftovers.push({ why, text: String(text).replace(/\s+/g, " ").trim().slice(0, 80), line: lineOf(node.getStart(sf)) });
  /** Replaces [start, end) and keeps the line count, so later lines keep their numbers. */
  const replace = (start, end, text) => {
    const lost = (source.slice(start, end).match(/\n/g) || []).length - (text.match(/\n/g) || []).length;
    edits.push({ start, end, text: text + (lost > 0 ? "\n".repeat(lost) : "") });
  };
  const quote = (s) => JSON.stringify(s);

  // ── What the file itself tells us ────────────────────────────────────────────────────

  /** Local names of the facade's hand marks in this file: name -> "t" | "msg" | "plural" | "T". */
  const marks = new Map();
  /** Texts this file compares with (===, case, includes ...): never given to a setter as a mark. */
  const compared = new Set();
  const COMPARE_METHODS = /^(includes|startsWith|endsWith|indexOf|lastIndexOf|has|get|test|match|localeCompare|split|replace|replaceAll)$/;
  (function survey(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && FACADE.test(node.moduleSpecifier.text)) {
      const named = node.importClause && node.importClause.namedBindings;
      if (named && ts.isNamedImports(named)) {
        for (const el of named.elements) {
          const original = (el.propertyName || el.name).text;
          if (["t", "msg", "plural", "T"].includes(original)) marks.set(el.name.text, original);
        }
      }
    }
    // const { t } = await requestI18n()  /  const { t } = i18nFor(lang)
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      let init = node.initializer;
      if (ts.isAwaitExpression(init)) init = init.expression;
      if (ts.isCallExpression(init) && ts.isIdentifier(init.expression) && /^(requestI18n|i18nFor)$/.test(init.expression.text)) {
        for (const el of node.name.elements) {
          const original = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : ts.isIdentifier(el.name) ? el.name.text : "";
          if (["t", "plural"].includes(original) && ts.isIdentifier(el.name)) marks.set(el.name.text, original);
        }
      }
    }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) {
        for (const side of [node.left, node.right]) if (ts.isStringLiteralLike(side)) compared.add(side.text);
      }
    }
    if (ts.isCaseClause(node) && ts.isStringLiteralLike(node.expression)) compared.add(node.expression.text);
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && COMPARE_METHODS.test(node.expression.name.text)) {
      for (const a of node.arguments) if (ts.isStringLiteralLike(a)) compared.add(a.text);
    }
    ts.forEachChild(node, survey);
  })(sf);

  // ── Small helpers ────────────────────────────────────────────────────────────────────

  const calleeName = (n) =>
    ts.isIdentifier(n) ? n.text : ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.name) ? (calleeName(n.expression) ? calleeName(n.expression) + "." + n.name.text : "") : "";
  const tagName = (n) =>
    ts.isIdentifier(n) ? n.text : ts.isPropertyAccessExpression(n) ? tagName(n.expression) + "." + n.name.text : n.kind === ts.SyntaxKind.ThisKeyword ? "this" : ts.isJsxNamespacedName && ts.isJsxNamespacedName(n) ? n.namespace.text + ":" + n.name.text : "";
  const attrName = (a) => (ts.isIdentifier(a.name) ? a.name.text : a.name.namespace.text + ":" + a.name.name.text);
  /** A plain value: a name or a chain of properties (`user.name`, `a?.b`). */
  const simple = (e) =>
    ts.isIdentifier(e) || e.kind === ts.SyntaxKind.ThisKeyword || (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.name) && simple(e.expression));

  /** Keeps the names of the values of one message apart. */
  function namer() {
    const byName = new Map();
    return {
      nameOf(expr) {
        const src = textOf(expr);
        let base = ts.isIdentifier(expr) ? expr.text : ts.isPropertyAccessExpression(expr) ? expr.name.text : "value";
        base = base.replace(/\W/g, "_");
        if (/^\d/.test(base) || base === "") base = "_" + base;
        let name = base;
        for (let i = 2; byName.has(name) && byName.get(name) !== src; i++) name = base + i;
        byName.set(name, src);
        return name;
      },
      /** `{ name, total: order.total }` */
      object() {
        return "{ " + [...byName].map(([name, src]) => (name === src ? name : `${name}: ${src}`)).join(", ") + " }";
      },
      get size() {
        return byName.size;
      },
    };
  }

  /**
   * Marks the literals of an expression whose value ends up on screen. `force` marks any
   * text with a letter (the place is known to be drawn); otherwise only text that reads
   * like words. `guard` refuses a text for a reason of the caller's.
   */
  function wrapValue(expr, kind, force, guard) {
    while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
    if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
      const value = expr.text;
      if (!(force ? hasLetter(value) : looksProse(value))) return false;
      if (/[{}]/.test(value)) return left("braces", value, expr), false;
      if (guard && guard(value, expr)) return false;
      note(value, kind, expr);
      used.__t = true;
      replace(expr.getStart(sf), expr.end, `__t(${quote(value)})`);
      return true;
    }
    if (ts.isTemplateExpression(expr)) {
      const names = namer();
      let message = expr.head.text;
      let fixed = expr.head.text;
      for (const span of expr.templateSpans) {
        if (!simple(span.expression)) return left("template with a call or sum inside", message + "${…}", expr), false;
        message += "{" + names.nameOf(span.expression) + "}" + span.literal.text;
        fixed += span.literal.text;
      }
      if (!(looksProse(fixed) || (force && hasLetter(fixed)))) return false;
      if (/[{}]/.test(fixed)) return left("braces", fixed, expr), false;
      if (guard && guard(message, expr)) return false;
      note(message, kind, expr);
      used.__t = true;
      replace(expr.getStart(sf), expr.end, `__t(${quote(message)}, ${names.object()})`);
      return true;
    }
    if (ts.isConditionalExpression(expr)) {
      if (/(===|!==|==|!=|>|<)\s*1\b/.test(textOf(expr.condition))) left("hand plural", textOf(expr), expr);
      const a = wrapValue(expr.whenTrue, kind, force, guard);
      const b = wrapValue(expr.whenFalse, kind, force, guard);
      return a || b;
    }
    if (ts.isBinaryExpression(expr)) {
      const op = expr.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) return wrapValue(expr.right, kind, force, guard);
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
        const l = wrapValue(expr.left, kind, force, guard);
        const r = wrapValue(expr.right, kind, force, guard);
        return l || r;
      }
      if (op === ts.SyntaxKind.PlusToken && [expr.left, expr.right].some((x) => ts.isStringLiteralLike(x) && looksProse(x.text))) {
        left("sentence joined with +", textOf(expr), expr);
      }
    }
    return false;
  }

  /** The text of a JSX string attribute as the build reads it, or null when it must be left. */
  function attributeText(lit) {
    const raw = lit.text;
    if (/[\r\n]/.test(raw)) return null; // compilers differ on line breaks inside an attribute
    return raw.includes("&") ? decodeWithCompiler(raw, true) : raw;
  }
  const jsxText = (node) => {
    const raw = source.slice(node.pos, node.end);
    return raw.includes("&") ? decodeWithCompiler(raw, false) : cleanJsxText(raw);
  };

  const isSkipElement = (opening) =>
    SKIP_ELEMENTS.has(tagName(opening.tagName)) ||
    opening.attributes.properties.some((a) => ts.isJsxAttribute(a) && (attrName(a) === "translate" || attrName(a) === "data-i18n-skip"));

  // ── The walk ─────────────────────────────────────────────────────────────────────────

  function visit(node, inFunction) {
    if (ts.isFunctionLike(node) && !ts.isFunctionTypeNode(node) && !ts.isConstructorTypeNode(node)) inFunction = true;

    if (ts.isJsxElement(node)) {
      const opening = node.openingElement;
      if (marks.get(tagName(opening.tagName)) === "T") return compileT(node, inFunction);
      if (isSkipElement(opening)) return;
      visit(opening, inFunction);
      return children(node, node.children, opening.end, node.closingElement.getStart(sf), inFunction);
    }
    if (ts.isJsxSelfClosingElement(node) && isSkipElement(node)) return;
    if (ts.isJsxFragment(node)) {
      return children(node, node.children, node.openingFragment.end, node.closingFragment.getStart(sf), inFunction);
    }

    if (ts.isJsxAttribute(node) && node.initializer && !READ_ATTRS.has(attrName(node)) && LOOKS_READ.test(attrName(node)) && inFunction) {
      let lit = node.initializer;
      if (ts.isJsxExpression(lit) && lit.expression) lit = lit.expression;
      // error={bad ? "Name is required." : undefined}: the literals in ?:, || and && count too.
      const look = (e) => {
        while (ts.isParenthesizedExpression(e)) e = e.expression;
        if (ts.isConditionalExpression(e)) return look(e.whenTrue), look(e.whenFalse);
        if (ts.isBinaryExpression(e) && /^(\|\||&&|\?\?)$/.test(e.operatorToken.getText(sf))) return look(e.left), look(e.right);
        if (ts.isStringLiteralLike(e) && looksProse(e.text) && /\s/.test(e.text.trim())) left("attribute not on the read list", e.text, e);
      };
      look(lit);
    }

    if (ts.isJsxAttribute(node) && READ_ATTRS.has(attrName(node)) && node.initializer) {
      const init = node.initializer;
      if (ts.isStringLiteral(init)) {
        const value = attributeText(init);
        if (value === null) return left("attribute text the compilers read differently", init.text, init);
        if (!hasLetter(value) || ADDRESS.test(value.trim())) return;
        if (!inFunction) return left("module scope", value, init);
        if (/[{}]/.test(value)) return left("braces", value, init);
        if (onComponent(node) && flowsOn(value, init)) return;
        note(value, "attr", init);
        used.__t = true;
        replace(init.getStart(sf), init.end, `{__t(${quote(value)})}`);
        return;
      }
      if (ts.isJsxExpression(init) && init.expression) {
        if (inFunction) wrapValue(init.expression, "attr", true, onComponent(node) ? flowsOn : undefined);
        return visit(init.expression, inFunction);
      }
    }

    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      const last = name.split(".").pop();
      const kind = marks.get(name);
      if (kind === "t" || kind === "msg" || kind === "plural") handMark(node, kind, inFunction);
      else if (name && inFunction) {
        const show = SHOW_CALLS.test(name) || SHOW_CALLS.test(last);
        const set = !show && SET_CALLS.test(last);
        if (show || set) {
          const guard = set ? flowsOn : undefined;
          for (const arg of node.arguments) {
            if (wrapValue(arg, "call", false, guard)) continue;
            if (ts.isObjectLiteralExpression(arg)) showProps(arg, guard);
            if (show && ts.isArrayLiteralExpression(arg)) for (const el of arg.elements) if (ts.isObjectLiteralExpression(el)) showProps(el, guard);
          }
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, inFunction));
  }

  /** True when the attribute sits on a component (`<ProfileField label>`), false on `<input>`. */
  function onComponent(attr) {
    const opening = attr.parent && attr.parent.parent;
    const tag = opening && opening.tagName ? tagName(opening.tagName) : "";
    return /^[A-Z]/.test(tag) || tag.includes(".");
  }

  /** `toast({ title: "Saved" })`, `Alert.alert(…, [{ text: "Cancel" }])`, `setError("email", { message: "…" })` */
  function showProps(obj, guard) {
    for (const p of obj.properties) {
      if (!ts.isPropertyAssignment(p) || ts.isComputedPropertyName(p.name)) continue;
      const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : "";
      if (SHOW_KEYS.test(key)) wrapValue(p.initializer, "call", false, guard);
    }
  }

  /**
   * True for a child that draws no words of its own: an icon, a spinner, a line break, or an
   * expression that gives one of those or nothing (`{busy && <Spinner />}`). Attributes do
   * not count: they are not part of the sentence.
   */
  function wordless(node) {
    if (ts.isJsxExpression(node)) {
      if (!node.expression || node.dotDotDotToken) return !node.dotDotDotToken;
      return wordlessValue(node.expression);
    }
    if (ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      if (/^[a-z]/.test(tag) && !tag.includes(".")) return true; // <br />, <input />, <img />
      return node.attributes.properties.every((a) => ts.isJsxAttribute(a) && LOOKS_ONLY.test(a.name.getText(sf)));
    }
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      return node.children.every((k) => (ts.isJsxText(k) ? !hasLetter(jsxText(k) ?? source.slice(k.pos, k.end)) : wordless(k)));
    }
    return false;
  }
  function wordlessValue(e) {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isJsxElement(e) || ts.isJsxSelfClosingElement(e) || ts.isJsxFragment(e)) return wordless(e);
    if (e.kind === ts.SyntaxKind.NullKeyword || e.kind === ts.SyntaxKind.FalseKeyword || (ts.isIdentifier(e) && e.text === "undefined")) return true;
    if (ts.isConditionalExpression(e)) return wordlessValue(e.whenTrue) && wordlessValue(e.whenFalse);
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return wordlessValue(e.right);
    return false;
  }

  /** The children of an element or fragment: one message when they are text and plain values. */
  function children(parent, kids, from, to, inFunction) {
    const read = new Map();
    for (const k of kids) if (ts.isJsxText(k)) read.set(k, jsxText(k));
    const texts = kids.filter((k) => ts.isJsxText(k) && hasLetter(read.get(k) === null ? source.slice(k.pos, k.end) : read.get(k)));
    const descend = () => {
      for (const k of kids) if (!ts.isJsxText(k)) visit(k, inFunction);
    };
    if (!texts.length) {
      // No text of its own: literals in {expression} children are still drawn.
      if (inFunction) for (const k of kids) if (ts.isJsxExpression(k) && k.expression && !k.dotDotDotToken) wrapValue(k.expression, "expr", true);
      return descend();
    }
    const whole = source.slice(from, to);
    if (!inFunction) return left("module scope", whole, parent), descend();

    // Which children can be part of a sentence (text and plain values), and which stand
    // beside it (elements, and expressions that give an element or nothing).
    const isElement = (k) => ts.isJsxElement(k) || ts.isJsxSelfClosingElement(k) || ts.isJsxFragment(k);
    const inSentence = (k) => {
      if (ts.isJsxText(k)) return true;
      if (!ts.isJsxExpression(k) || k.dotDotDotToken) return false;
      if (!k.expression) return true; // {/* a comment */}
      let e = k.expression;
      while (ts.isParenthesizedExpression(e)) e = e.expression;
      return ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isNumericLiteral(e) || simple(e);
    };
    const beside = kids.filter((k) => !inSentence(k));
    if (beside.length) {
      // An icon next to a label: one run of text, and nothing beside it holds words.
      const runs = [];
      let run = null;
      for (const k of kids) {
        if (inSentence(k)) {
          if (!run) runs.push((run = []));
          run.push(k);
        } else run = null;
      }
      const wordy = runs.filter((r) => r.some((k) => texts.includes(k)));
      const reason = beside.some(isElement) ? "words around an element" : "text next to a computed value";
      if (wordy.length !== 1 || !beside.every(wordless)) return left(reason, whole, parent), descend();
      const r = wordy[0];
      kids = r;
      from = ts.isJsxText(r[0]) ? r[0].pos : r[0].getStart(sf);
      to = r[r.length - 1].end;
      for (const k of beside) visit(k, inFunction);
    }

    const names = namer();
    let message = "";
    let fixed = "";
    for (const k of kids) {
      if (ts.isJsxText(k)) {
        const text = read.get(k);
        if (text === null) return left("text the compiler reads differently", whole, parent), beside.length ? undefined : descend();
        message += text;
        fixed += text;
      } else {
        if (!k.expression) continue; // {/* a comment */}
        let e = k.expression;
        while (ts.isParenthesizedExpression(e)) e = e.expression;
        if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) (message += e.text), (fixed += e.text);
        else if (ts.isNumericLiteral(e)) message += e.text;
        else message += "{" + names.nameOf(e) + "}";
      }
    }
    if (/[{}]/.test(fixed)) return left("braces", whole, parent), beside.length ? undefined : descend();
    const lead = /^[ \t\r\n]*/.exec(message)[0];
    const trail = /[ \t\r\n]*$/.exec(message.slice(lead.length))[0];
    const core = message.slice(lead.length, message.length - trail.length);
    note(core, names.size ? "mixed" : "text", texts[0]);
    const call = names.size ? `__tx(${quote(core)}, ${names.object()})` : `__t(${quote(core)})`;
    used[names.size ? "__tx" : "__t"] = true;
    replace(from, to, (lead ? `{${quote(lead)}}` : "") + `{${call}}` + (trail ? `{${quote(trail)}}` : ""));
  }

  // ── Hand marks: reported for the review tool, and <T> is compiled ─────────────────────

  function handMark(node, kind, inFunction) {
    const line = lineOf(node.getStart(sf));
    const literal = (n) => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n));
    const contextOf = (obj) => {
      if (!obj || !ts.isObjectLiteralExpression(obj)) return undefined;
      for (const p of obj.properties) {
        if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "context") {
          if (literal(p.initializer)) return p.initializer.text;
          left("hand mark: context is not a literal", textOf(node), node);
        }
      }
      return undefined;
    };
    if (kind === "plural") {
      const forms = node.arguments[1];
      const read = {};
      if (forms && ts.isObjectLiteralExpression(forms)) {
        for (const p of forms.properties) if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && literal(p.initializer)) read[p.name.text] = p.initializer.text;
      }
      if (typeof read.one !== "string" || typeof read.other !== "string") return left("hand mark: plural forms are not literals", textOf(node), node);
      if (!inFunction) left("hand mark: plural at module scope", textOf(node), node);
      handMarks.push({ kind, message: pluralMessage(read), line, forms: { one: read.one, other: read.other } });
      return;
    }
    const first = node.arguments[0];
    if (kind === "t" && first && !literal(first)) {
      // t(label) where label came from msg(): fine, nothing to collect here.
      if (simple(first) || ts.isElementAccessExpression(first) || ts.isCallExpression(first)) return;
      return left("hand mark: message is not a literal", textOf(node), node);
    }
    if (!literal(first)) return left("hand mark: message is not a literal", textOf(node), node);
    if (kind === "t" && !inFunction) left("hand mark: t at module scope", textOf(node), node);
    const context = contextOf(kind === "t" ? node.arguments[2] : node.arguments[1]);
    handMarks.push(context ? { kind, message: first.text, context, line } : { kind, message: first.text, line });
  }

  /** `<T>…</T>`: the children become one message with numbered tags; the children stay. */
  function compileT(node, inFunction) {
    const opening = node.openingElement;
    const names = namer();
    const components = [];
    let fixed = "";
    let problem = "";
    const build = (kids) => {
      let out = "";
      for (const k of kids) {
        if (ts.isJsxText(k)) {
          const text = jsxText(k);
          if (text === null) problem = "text the compiler reads differently";
          else (out += text), (fixed += text);
        } else if (ts.isJsxExpression(k)) {
          if (!k.expression) continue;
          let e = k.expression;
          while (ts.isParenthesizedExpression(e)) e = e.expression;
          if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) (out += e.text), (fixed += e.text);
          else if (ts.isNumericLiteral(e)) out += e.text;
          else if (!k.dotDotDotToken && simple(e)) out += "{" + names.nameOf(e) + "}";
          else problem = "a value in <T> that is not a plain name";
        } else if (ts.isJsxSelfClosingElement(k)) {
          components.push(textOf(k));
          out += `<${components.length - 1}/>`;
        } else if (ts.isJsxElement(k)) {
          const index = components.length;
          components.push(source.slice(k.openingElement.getStart(sf), k.openingElement.end - 1) + " />");
          out += `<${index}>` + build(k.children) + `</${index}>`;
        } else problem = "a fragment inside <T>";
      }
      return out;
    };
    const raw = build(node.children);
    const message = raw.trim();
    let context;
    for (const a of opening.attributes.properties) {
      if (!ts.isJsxAttribute(a)) continue;
      const name = attrName(a);
      if (name === "context" && a.initializer && ts.isStringLiteral(a.initializer)) context = a.initializer.text;
      else if (name === "context") problem = "context is not a literal";
      else if (name === "message" || name === "values" || name === "components") problem = "written by the marker only: " + name;
    }
    if (!problem && /[{}<>]/.test(fixed)) problem = "braces or angle brackets in the text";
    if (!problem && !hasLetter(message)) problem = "no text";
    if (problem) return left("<T>: " + problem, textOf(node), node);
    handMarks.push(context ? { kind: "T", message, context, line: lineOf(node.getStart(sf)) } : { kind: "T", message, line: lineOf(node.getStart(sf)) });
    if (!inFunction) return left("<T> at module scope", textOf(node), node);
    const props =
      ` message={${quote(message)}}` +
      (names.size ? ` values={${names.object()}}` : "") +
      (components.length ? ` components={[${components.join(", ")}]}` : "");
    const at = opening.tagName.end;
    edits.push({ start: at, end: at, text: props.replace(/\n/g, " ") });
  }

  visit(sf, false);

  if (!edits.length || opts.write === false) return result();

  // Edits never overlap by construction; if two ever do, the inner one is dropped and reported.
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  const kept = [];
  for (const e of edits) {
    const prev = kept[kept.length - 1];
    if (prev && e.start < prev.end) leftovers.push({ why: "overlapping marks", text: source.slice(e.start, e.end).slice(0, 80), line: lineOf(e.start) });
    else kept.push(e);
  }
  let code = "";
  let at = 0;
  for (const e of kept) {
    code += source.slice(at, e.start) + e.text;
    at = e.end;
  }
  code += source.slice(at);

  // The import goes in front of the first statement that is not a "use client" kind of line,
  // on the same line, so line numbers and leading comments stay as they were.
  const wanted = Object.keys(used).filter((k) => used[k]);
  if (wanted.length) {
    let first = sf.statements.find((s) => !(ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression)));
    const where = first ? first.getStart(sf) : source.length;
    const shift = kept.filter((e) => e.end <= where).reduce((n, e) => n + e.text.length - (e.end - e.start), 0);
    const line = `import { ${wanted.join(", ")} } from ${quote(runtime)}; `;
    code = code.slice(0, where + shift) + line + code.slice(where + shift);
  }
  return { code, changed: true, messages, leftovers, handMarks, ranges: kept.map((e) => [e.start, e.end]) };
}

/** The one message a plural is stored as. The same text as `pluralMessage()` in the facade. */
function pluralMessage(forms) {
  return `{count, plural, one {${forms.one}} other {${forms.other}}}`;
}

/** Files the marker leaves alone, by path. Bundlers only hand it files an app imports. */
function shouldMark(file) {
  const f = String(file || "").replace(/\\/g, "/");
  if (!/\.(tsx|ts)$/.test(f) || /\.d\.ts$/.test(f)) return false;
  if (/\/node_modules\//.test(f)) return false;
  if (/\/packages\/shared\//.test(f)) return false; // hand marks only; the facade itself lives here
  if (/\/app\/api\//.test(f)) return false; // route handlers: server-made text is Phase 5
  if (/\/(__tests__|__mocks__|__fixtures__|testing)\//.test(f) || /\.(test|spec|stories)\.tsx?$/.test(f)) return false;
  return true;
}

module.exports = {
  transform, shouldMark, pluralMessage, looksProse, cleanJsxText, comparedIn, comparedTexts, appRootOf,
  READ_ATTRS, SHOW_CALLS, SET_CALLS, SKIP_ELEMENTS, RUNTIME,
};

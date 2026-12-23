// packages/shared/i18n-tools/english.cjs
//
// "With the marker on and English active, real files render the same text as with the
// marker off" (docs/features/languages/contract.md → Tests that keep it honest).
//
// The apps are not installed where the shared tests run, so the files are not rendered.
// Instead both versions of a file (as on disk, and as the marker rewrites it) are compiled
// and compared piece by piece. A lookup call `__t("Hello {name}", { name })` is replaced by
// what the facade gives for it in English (the facade's own fill function is used), and
// neighbouring pieces of text are joined, as React joins them on screen. After that the two
// versions must be the same, character for character.
"use strict";
const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const marker = require("./automark.cjs");
const sources = require("./sources.cjs");
const engine = require("../src/i18n/engine.ts");

const OPEN = "\u27e6";
const CLOSE = "\u27e7";
const compile = (code, file) => ts.transpileModule(code, { fileName: file, compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText;

/** The compiled file as one string in which every drawn text reads `TEXT<…>`. */
function drawn(code, file) {
  const js = compile(code, file);
  const sf = ts.createSourceFile("out.js", js, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const src = (node) => node.getText(sf).replace(/\s+/g, " ");
  const isSimple = (e) => ts.isIdentifier(e) || e.kind === ts.SyntaxKind.ThisKeyword || (ts.isPropertyAccessExpression(e) && isSimple(e.expression));
  const calleeIs = (node, re) => ts.isCallExpression(node) && re.test(node.expression.getText(sf));

  /** The text a node stands for when it is a piece of drawn text, else null. */
  const textOf = (node) => {
    while (ts.isParenthesizedExpression(node)) node = node.expression;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
      let out = node.head.text;
      for (const span of node.templateSpans) out += OPEN + src(span.expression) + CLOSE + span.literal.text;
      return out;
    }
    if (calleeIs(node, /^__tx?$/) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      const values = {};
      const given = node.arguments[1];
      if (given && ts.isObjectLiteralExpression(given)) {
        for (const p of given.properties) {
          if (ts.isShorthandPropertyAssignment(p)) values[p.name.text] = OPEN + p.name.text + CLOSE;
          else if (ts.isPropertyAssignment(p)) values[p.name.getText(sf)] = OPEN + src(p.initializer) + CLOSE;
        }
      }
      // English with no catalog: the facade fills the text as written.
      return engine.fillPlain(node.arguments[0].text, values, (v) => String(v));
    }
    return null;
  };

  const norm = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === marker.RUNTIME) return "";
    const text = textOf(node);
    if (text !== null) return `TEXT<${text}>`;
    if (calleeIs(node, /^React\.createElement$/)) {
      const [type, props, ...kids] = node.arguments;
      // Children that are text or a plain value are one run of text on screen.
      const shown = [];
      let run = null;
      for (const kid of kids) {
        let inner = kid;
        while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
        const piece = textOf(inner) ?? (ts.isNumericLiteral(inner) ? inner.text : isSimple(inner) ? OPEN + src(inner) + CLOSE : null);
        if (piece === null) {
          if (run !== null) shown.push(`TEXT<${run}>`);
          run = null;
          shown.push(norm(kid));
        } else run = (run ?? "") + piece;
      }
      if (run !== null) shown.push(`TEXT<${run}>`);
      return `EL(${norm(type)},${props ? propsOf(props) : ""},${shown.join(",")})`;
    }
    const parts = [];
    ts.forEachChild(node, (child) => {
      const text = norm(child);
      if (text !== "") parts.push(text); // (no return value: a truthy one would stop the walk)
    });
    return parts.length ? `${ts.SyntaxKind[node.kind]}(${parts.join(",")})` : src(node);
  };
  /** Props of an element; what the marker writes onto `<T>` is not drawn by itself. */
  const propsOf = (props) => {
    if (!ts.isObjectLiteralExpression(props)) return norm(props);
    const kept = props.properties.filter((p) => !(ts.isPropertyAssignment(p) && /^(message|values|components)$/.test(p.name.getText(sf)) && props.properties.some((q) => ts.isPropertyAssignment(q) && q.name.getText(sf) === "message")));
    return kept.length ? `{${kept.map(norm).join(",")}}` : "null";
  };
  return norm(sf);
}

/** Compares one file with its marked version. `same` is false with the first place that differs. */
function compareFile(root, rel) {
  const abs = path.join(root, rel);
  const source = fs.readFileSync(abs, "utf8");
  const result = marker.transform(source, abs);
  if (!result.changed) return { marked: false, same: true, marks: 0 };
  const a = drawn(source, abs);
  const b = drawn(result.code, abs);
  if (a === b) return { marked: true, same: true, marks: result.messages.length };
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  return { marked: true, same: false, marks: result.messages.length, off: a.slice(Math.max(0, at - 80), at + 80), on: b.slice(Math.max(0, at - 80), at + 80) };
}

/**
 * Compares the files the marker changes in both apps. `every` takes each n-th of them
 * (1 = all). Returns how many were compared and the ones that differ.
 */
function compareApps(root, every = 1) {
  const out = { files: 0, marks: 0, differing: [] };
  let seen = 0;
  for (const app of sources.APPS.filter((a) => a.name !== "shared")) {
    for (const rel of sources.appFiles(root, app)) {
      if (sources.TEST_FILE.test(rel) || !marker.shouldMark(path.join(root, rel))) continue;
      const source = fs.readFileSync(path.join(root, rel), "utf8");
      if (!marker.transform(source, path.join(root, rel), { write: false }).messages.length) continue;
      if (seen++ % every !== 0) continue;
      const r = compareFile(root, rel);
      out.files++;
      out.marks += r.marks;
      if (!r.same) out.differing.push({ file: rel, off: r.off, on: r.on });
    }
  }
  return out;
}

module.exports = { drawn, compareFile, compareApps };

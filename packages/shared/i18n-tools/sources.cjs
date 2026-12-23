// packages/shared/i18n-tools/sources.cjs
//
// Finds every English text of the apps: what the build-time marker would mark, the hand
// marks (`t`, `msg`, `plural`, `<T>`) and the patient tables. Nothing is written to a
// source file. `extract` turns the result into catalogs/source.jsonl.
"use strict";
const fs = require("fs");
const path = require("path");
const marker = require("./automark.cjs");
const tables = require("./tables.cjs");
const classify = require("./classify.cjs");
const glossaryLib = require("./glossary.cjs");

const CONTEXT_MARK = "\u241f";
/** The catalog key of a message. The same text as `messageKey()` in the facade (a test holds that). */
const messageKey = (message, context) => (context ? message + CONTEXT_MARK + context : message);

const SOURCE_FILE = "packages/shared/src/i18n/catalogs/source.jsonl";
const APPS = [
  { name: "web", dir: "apps/web" },
  // The phone's first file sits beside its source folder and is bundled with it.
  { name: "phone", dir: "apps/mobile/src", also: ["apps/mobile/App.tsx"] },
  { name: "shared", dir: "packages/shared/src" },
];
const SKIP_DIRS = /^(node_modules|\.next|\.git|\.turbo|\.expo|dist|build|out|coverage|ios|android|Pods)$/;
const TEST_FILE = /(^|\/)(__tests__|__mocks__|__fixtures__|testing)\/|\.(test|spec|stories)\.tsx?$|\.d\.ts$/;
const FACADE_DIR = "packages/shared/src/i18n";

/** Every `.ts` / `.tsx` under a folder, as sorted paths from the repository root. */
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

/** The source files of one app. */
const appFiles = (root, app) => [...(app.also || []).filter((rel) => fs.existsSync(path.join(root, rel))), ...listFiles(root, app.dir)];

/**
 * The shared package imports the facade by a relative path (`./core`, `../i18n`), which
 * the marker does not know as the facade. In memory only, such an import is given the
 * facade's package name, so the marker reports the file's hand marks. Lines stay as they are.
 */
function withFacadeNamed(source, rel) {
  if (!/\b(msg|plural|t|T)\b/.test(source)) return source;
  return source.replace(/(\bfrom\s+)(["'])(\.{1,2}\/[^"']*|\.{1,2})\2/g, (whole, from, quote, spec) => {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec)).replace(/\.tsx?$/, "");
    if (target === FACADE_DIR || target === FACADE_DIR + "/index" || target === FACADE_DIR + "/core") return from + quote + "@firstline/shared/i18n" + quote;
    if (target === FACADE_DIR + "/react") return from + quote + "@firstline/shared/i18n/react" + quote;
    return whole;
  });
}

/** `{ name, total: order.total }` after a marked message in the marker's output: name → source. */
function valuesIn(code, message) {
  const at = code.indexOf("(" + JSON.stringify(message) + ", { ");
  if (at < 0) return null;
  const from = at + JSON.stringify(message).length + 5;
  const to = code.indexOf(" })", from);
  if (to < 0) return null;
  const out = {};
  for (const part of code.slice(from, to).split(", ")) {
    const [name, ...rest] = part.split(": ");
    if (/^\w+$/.test(name)) out[name] = rest.length ? rest.join(": ") : name;
  }
  return out;
}

/**
 * Reads the three source trees. Returns the messages by key, the places the marker left for
 * a hand mark, and counts.
 */
function collect(root) {
  const messages = new Map();
  const leftovers = [];
  const counts = { web: { files: 0, filesWithMarks: 0, marks: 0 }, phone: { files: 0, filesWithMarks: 0, marks: 0 }, shared: { files: 0 }, handMarks: 0, tables: { files: 0, texts: 0, unread: 0 }, parseErrors: 0 };
  const perApp = { web: new Set(), phone: new Set() };
  const neighbours = new Map();

  const entry = (message, context) => {
    const key = messageKey(message, context);
    if (!messages.has(key)) messages.set(key, { key, message, context: context || "", refs: [], apps: new Set(), kinds: new Set(), values: {}, table: { ar: new Map(), de: new Map() } });
    return messages.get(key);
  };
  const addRef = (m, app, file, line, kind) => {
    m.refs.push({ file, line, kind });
    m.apps.add(app);
    m.kinds.add(kind);
  };

  for (const app of APPS) {
    for (const rel of appFiles(root, app)) {
      if (TEST_FILE.test(rel)) continue;
      const abs = path.join(root, rel);
      const marked = app.name !== "shared" && marker.shouldMark(abs);
      let source = fs.readFileSync(abs, "utf8");
      if (app.name === "shared") source = withFacadeNamed(source, rel);
      // The real path: from it the marker finds the app and the texts that app compares.
      const result = marker.transform(source, abs, marked ? {} : { write: false });
      if (result.error) counts.parseErrors++;
      if (app.name === "shared") counts.shared.files++;
      if (marked) {
        counts[app.name].files++;
        if (result.messages.length) counts[app.name].filesWithMarks++;
        counts[app.name].marks += result.messages.length;
        const inOrder = [...result.messages].sort((a, b) => a.start - b.start);
        inOrder.forEach((found, i) => {
          const m = entry(found.message, "");
          addRef(m, app.name, rel, found.line, found.kind);
          perApp[app.name].add(m.key);
          if (found.message.includes("{") && !Object.keys(m.values).length) m.values = valuesIn(result.code, found.message) || {};
          if (!neighbours.has(m.key)) {
            const near = [inOrder[i - 1], inOrder[i + 1]].filter(Boolean).map((n) => n.message).filter((t) => t !== found.message);
            neighbours.set(m.key, near);
          }
        });
        for (const l of result.leftovers) leftovers.push({ app: app.name, file: rel, why: l.why, text: l.text, line: l.line });
      }
      for (const h of result.handMarks) {
        const m = entry(h.message, h.context);
        if (h.kind === "plural") m.forms = h.forms;
        addRef(m, app.name, rel, h.line, h.kind);
        if (perApp[app.name]) perApp[app.name].add(m.key);
        counts.handMarks++;
      }
      if (tables.isTableFile(rel)) {
        const read = tables.readTableFile(fs.readFileSync(abs, "utf8"), abs);
        counts.tables.files++;
        counts.tables.texts += read.texts.length;
        counts.tables.unread += read.unread;
        for (const text of read.texts) {
          const m = entry(text.en, "");
          addRef(m, app.name, rel, text.line || 0, "table");
          for (const lang of ["ar", "de"]) {
            if (typeof text[lang] !== "string" || text[lang] === "") continue;
            if (!m.table[lang].has(text[lang])) m.table[lang].set(text[lang], []);
            m.table[lang].get(text[lang]).push(rel);
          }
        }
      }
    }
  }
  for (const m of messages.values()) m.refs.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  return { messages, leftovers, counts, perApp, neighbours };
}

/**
 * The lines of source.jsonl: one object per message, sorted by key. `skip` says why a
 * message gets no row in the review files (nothing in it to translate).
 */
function buildSource(collected, glossary) {
  const nothing = glossaryLib.makeNothingToTranslate(glossary);
  const finder = glossaryLib.makeTermFinder(glossary);
  const safetyTerm = (message) => finder.find(message).some((t) => t.safety);
  const out = [];
  for (const m of collected.messages.values()) {
    const files = [...new Set(m.refs.map((r) => r.file))];
    const e = { message: m.message };
    if (m.context) e.context = m.context;
    if (m.forms) e.forms = { one: m.forms.one, other: m.forms.other };
    e.kinds = [...m.kinds].sort();
    e.apps = [...m.apps].sort();
    e.audience = classify.audienceOf(files);
    const reasons = classify.safetyReasons(m.forms ? m.forms.one + " " + m.forms.other : m.message, files, safetyTerm);
    if (reasons.length) e.safety = reasons;
    const why = m.forms || m.context ? false : nothing(m.message);
    if (why) e.skip = why;
    if (Object.keys(m.values).length) e.values = m.values;
    // The texts the patient tables hold today, the most used first.
    const table = {};
    for (const lang of ["ar", "de"]) {
      const texts = [...m.table[lang]].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).map(([text]) => text);
      if (texts.length) table[lang] = texts;
    }
    if (Object.keys(table).length) e.table = table;
    e.places = m.refs.length;
    // Up to five places; the ones that make the text's audience come first.
    const rank = (r) => classify.AUDIENCES.indexOf(classify.audienceOfFile(r.file));
    e.refs = [...m.refs].sort((a, b) => rank(a) - rank(b)).slice(0, 5).map((r) => r.file + ":" + r.line);
    out.push(e);
  }
  out.sort((a, b) => {
    const x = messageKey(a.message, a.context);
    const y = messageKey(b.message, b.context);
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return out;
}

const keyOfEntry = (e) => messageKey(e.message, e.context);
const serializeSource = (entries) => entries.map((e) => JSON.stringify(e) + "\n").join("");

/** Reads source.jsonl. Lines that do not parse or come twice (after a union merge) are reported. */
function readSource(root) {
  const file = path.join(root, SOURCE_FILE);
  const entries = [];
  const problems = [];
  if (!fs.existsSync(file)) return { entries, problems: [`${SOURCE_FILE}: not found`], text: "" };
  const text = fs.readFileSync(file, "utf8");
  const seen = new Set();
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const e = JSON.parse(line);
      const key = keyOfEntry(e);
      if (seen.has(key)) problems.push(`${SOURCE_FILE}:${i + 1}: "${e.message.slice(0, 40)}" is listed twice (run extract)`);
      seen.add(key);
      entries.push(e);
    } catch {
      problems.push(`${SOURCE_FILE}:${i + 1}: not a JSON line (run extract)`);
    }
  });
  return { entries, problems, text };
}

/** What decides a message's rows in the review files. Places and line numbers are left out. */
const signature = (e) => JSON.stringify([e.message, e.context || "", e.forms || null, e.audience, e.safety || [], e.skip || "", e.values || null, e.table || null]);

/**
 * Compares the committed list with a fresh one. Texts added, removed or classed differently
 * make the list stale; a text that only moved to another line or file does not.
 */
function staleness(committed, fresh) {
  const old = new Map(committed.map((e) => [keyOfEntry(e), e]));
  const now = new Map(fresh.map((e) => [keyOfEntry(e), e]));
  const added = [];
  const removed = [];
  const changed = [];
  let moved = 0;
  for (const [key, e] of now) {
    if (!old.has(key)) added.push(e);
    else if (signature(old.get(key)) !== signature(e)) changed.push(e);
    else if (JSON.stringify(old.get(key)) !== JSON.stringify(e)) moved++;
  }
  for (const [key, e] of old) if (!now.has(key)) removed.push(e);
  return { stale: added.length + removed.length + changed.length > 0, added, removed, changed, moved };
}

module.exports = { CONTEXT_MARK, messageKey, SOURCE_FILE, APPS, TEST_FILE, listFiles, appFiles, withFacadeNamed, valuesIn, collect, buildSource, keyOfEntry, serializeSource, readSource, signature, staleness };

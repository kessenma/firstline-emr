// packages/shared/i18n-tools/rows.cjs
//
// The rows of the review files: how they are made from the list of English texts, what a
// translation must hold to be accepted, how a file that came back from a reviewer is taken
// in, and how the catalogs the apps load are made from the rows.
//
// Rules: docs/features/languages/contract.md → The review file. For people who review:
// packages/shared/src/i18n/review/README.md.
"use strict";
const crypto = require("crypto");
const csv = require("./csv.cjs");
const classify = require("./classify.cjs");
const glossaryLib = require("./glossary.cjs");
const { messageKey } = require("./sources.cjs");
// The facade's own formatter and plural rules, loaded as they are (plain Node reads them).
const engine = require("../src/i18n/engine.ts");
const { PLURAL_CATEGORIES } = require("../src/i18n/pluralRules.ts");

const LANGS = ["ar", "de"];
const LANG_NAMES = { ar: "Arabic", de: "German" };
const STATUSES = ["new", "machine", "reviewed", "question"];
const REVIEW_DIR = "packages/shared/src/i18n/review";
const CATALOG_DIR = "packages/shared/src/i18n/catalogs";
const NOTE_MARK = " // ";

/** The id of a row: short, never a number or a date for a spreadsheet, the same on every run. */
function makeId(lang, key, form) {
  return "r" + crypto.createHash("sha1").update(`${lang}\u241e${key}\u241e${form || ""}`).digest("hex").slice(0, 10);
}

// ── Notes for the reviewer ───────────────────────────────────────────────────────────────

const PLURAL_EXAMPLES = {
  ar: { zero: "0", one: "1", two: "2", few: "3 to 10, 103", many: "11 to 99, 111", other: "100, 101, 1000, 1.5" },
  de: { one: "1", other: "0, 2, 3, 1.5" },
};

/** A value a reviewer can picture for a placeholder, from its name. */
function exampleFor(name) {
  const n = name.toLowerCase().replace(/\d+$/, "");
  if (/unit/.test(n)) return "mg";
  if (/drug|medication|medicine/.test(n)) return "Ketamine";
  if (/dose|amount|weight|value|rate/.test(n)) return "1.5";
  if (/count|total|length|size|days|hours|minutes|seconds|remaining|attempts|number|num|step|page|index|limit|max|min|^n$/.test(n)) return "3";
  if (/e?mail/.test(n)) return "name@example.org";
  if (/date|day|dob|birth/.test(n)) return "4 Mar 2026";
  if (/time/.test(n)) return "14:05";
  if (/org|clinic|hospital|mission|site/.test(n)) return "City Clinic";
  if (/name|user|patient|doctor|clinician|sender|author|dr/.test(n)) return "Amina Yusuf";
  if (/code|token/.test(n)) return "A1B2C3";
  return "";
}

/** A translation as it is stored: composed letters, no stray marks, no space at the ends. */
const cleanText = (cell) => String(cell || "").replace(/\r\n?/g, "\n").replace(/\ufeff/g, "").normalize("NFC").trim();

const placeholderNames = (text) => engine.plainPlaceholdersOf(text);
const tagsOf = (text) => text.match(/<\/?\d+\/?>/g) || [];

/**
 * The part of a row's note the tool writes: what a reviewer needs to place the text and to
 * leave its values alone. `extra` (the sending file only) adds the glossary's words.
 */
function generatedNote(entry, row, lang, tools, extra) {
  const parts = [];
  if (entry.context) parts.push(`Meaning: ${entry.context}.`);
  if (row.form) parts.push(`Plural form "${row.form}": for ${PLURAL_EXAMPLES[lang][row.form]}. # is the number.`);
  const names = placeholderNames(row.english);
  if (names.length) {
    const told = names.map((name) => {
      // Where the value comes from in the code, when that is short enough to say something.
      const from = entry.values && entry.values[name];
      const src = from && from !== name && from.length <= 32 ? ` (${from})` : "";
      const example = exampleFor(name);
      return `{${name}}${src}${example ? ` e.g. ${example}` : ""}`;
    });
    parts.push(`Keep as written: ${told.join("; ")}.`);
  }
  if (tagsOf(row.english).length) parts.push("Keep the tags (<0>…</0>) around the matching words.");
  if (row.english.includes("\n")) parts.push("\\n is a line break: keep it.");
  const never = tools.never(row.english).map((t) => t.term);
  if (never.length) parts.push(`Do not translate: ${never.join(", ")}.`);
  if (entry.safety) parts.push(`Safety: ${entry.safety.join(", ")}.`);
  const table = entry.table && entry.table[lang];
  if (table && table.length) parts.push(`Patients see this today as: ${table.map((t) => `"${t}"`).join(" / ")}${table.length > 1 ? " (the patient texts differ)" : ""}.`);
  if (extra) {
    const terms = tools.terms.find(row.english).slice(0, 4);
    if (terms.length) parts.push(`Glossary: ${terms.map((t) => `${t.term} = ${[...new Set(t[lang])].join(" or ")}`).join("; ")}.`);
  }
  return parts.join(" ");
}

/**
 * What a person added to a note cell. `generated` is the text (or the texts) the tool may
 * have written there. A cell that no longer starts with the tool's text is kept whole:
 * better a remark that repeats the tool than a remark lost.
 */
function remarkOf(cell, generated) {
  const text = String(cell || "").trim();
  const known = (Array.isArray(generated) ? generated : [generated]).map((g) => String(g || "").trim());
  if (text === "" || known.includes(text)) return "";
  for (const g of known.filter(Boolean).sort((a, b) => b.length - a.length)) {
    if (text.startsWith(g)) return text.slice(g.length).replace(/^\s*\/\/\s*/, "").trim();
  }
  const at = text.lastIndexOf(NOTE_MARK);
  if (at >= 0) return text.slice(at + NOTE_MARK.length).trim();
  return text.replace(/^\/\/\s*/, "").trim();
}
const noteCell = (generated, remark) => (remark ? (generated ? generated + NOTE_MARK : "// ") + remark : generated);

function tools(glossary) {
  return { never: glossaryLib.makeNeverMatcher(glossary), terms: glossaryLib.makeTermFinder(glossary) };
}

// ── Rows from the list of texts ──────────────────────────────────────────────────────────

const whereOf = (entry) => {
  const file = (entry.refs[0] || "").replace(/:\d+$/, "");
  return file ? `${classify.placeInWords(file)} \u2014 ${file}` : "";
};

/** The rows one text needs in one language: one, or one per plural form of that language. */
function rowsOfEntry(entry, lang, kit) {
  if (entry.skip) return [];
  const key = messageKey(entry.message, entry.context);
  const base = { audience: entry.audience, safety: entry.safety ? "yes" : "", where: whereOf(entry), key };
  const forms = entry.forms ? PLURAL_CATEGORIES[lang] : [""];
  return forms.map((form) => {
    const english = entry.forms ? (form === "one" ? entry.forms.one : entry.forms.other) : entry.message;
    const row = { id: makeId(lang, key, form), ...base, english, form, translation: "", status: "new", reviewer: "", reviewed_on: "", previous: "", remark: "" };
    row.generated = generatedNote(entry, row, lang, kit);
    return row;
  });
}

const AUDIENCE_RANK = (a) => classify.AUDIENCES.indexOf(a);
function compareRows(lang) {
  const order = PLURAL_CATEGORIES[lang];
  return (a, b) =>
    (a.safety === "yes" ? 0 : 1) - (b.safety === "yes" ? 0 : 1) ||
    AUDIENCE_RANK(a.audience) - AUDIENCE_RANK(b.audience) ||
    (a.where < b.where ? -1 : a.where > b.where ? 1 : 0) ||
    ((a.key || a.english) < (b.key || b.english) ? -1 : (a.key || a.english) > (b.key || b.english) ? 1 : 0) || // the forms of one plural stay together
    order.indexOf(a.form) - order.indexOf(b.form) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** How alike two texts are, 0 to 1 (edit distance over the longer length, case and spaces aside). */
function similarity(a, b) {
  const x = a.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 240);
  const y = b.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 240);
  if (x === y) return 1;
  const longer = Math.max(x.length, y.length);
  if (!longer || Math.abs(x.length - y.length) / longer > 0.5) return 0;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = row;
  }
  return 1 - prev[y.length] / longer;
}
const fileOfWhere = (where) => (where.split(" \u2014 ")[1] || "").trim();

/**
 * Brings a language's rows in line with the list of texts. Kept rows keep what people
 * wrote. A text that is new gets a row `new`; what a patient table says for it today is
 * shown in the note, and with `opts.takeTableTexts` it is taken as an unread draft. A row
 * whose text is gone leaves the file; if it held a translation it goes to the `gone` list,
 * and the most alike new text of the same place gets it as `previous`.
 */
function syncRows(lang, entries, existing, gone, glossary, opts = {}) {
  const kit = tools(glossary);
  const had = new Map(existing.map((r) => [r.id, r]));
  const aside = new Map(gone.map((r) => [r.id, r]));
  const stats = { rows: 0, added: 0, kept: 0, left: 0, setAside: 0, restored: 0, fromTables: 0, previousFilled: 0 };
  const rows = [];
  const fresh = [];
  for (const entry of entries) {
    for (const row of rowsOfEntry(entry, lang, kit)) {
      const old = had.get(row.id) || aside.get(row.id);
      if (old) {
        for (const f of ["translation", "status", "reviewer", "reviewed_on", "previous", "remark"]) row[f] = old[f] || (f === "status" ? "new" : "");
        if (had.has(row.id)) stats.kept++;
        else (stats.restored++, aside.delete(row.id));
        had.delete(row.id);
      } else {
        fresh.push(row);
        stats.added++;
      }
      const table = !row.form && entry.table && entry.table[lang] ? cleanText(entry.table[lang][0]) : "";
      if (opts.takeTableTexts && table && row.status === "new" && !row.translation) (row.translation = table), (row.status = "machine"), stats.fromTables++;
      rows.push(row);
    }
  }
  // What is left in `had` has no text any more.
  const leaving = [...had.values()];
  stats.left = leaving.length;
  const worthKeeping = leaving.filter((r) => r.translation || r.remark || r.status !== "new");
  const pairs = [];
  for (const old of worthKeeping.filter((r) => r.translation)) {
    for (const row of fresh) {
      if (row.form !== old.form) continue;
      let score = similarity(old.english, row.english);
      if (score >= 0.6 && fileOfWhere(old.where) && fileOfWhere(old.where) === fileOfWhere(row.where)) score += 0.1;
      if (score >= 0.6) pairs.push({ score, old, row });
    }
  }
  pairs.sort((a, b) => b.score - a.score || (a.row.id < b.row.id ? -1 : 1));
  const usedOld = new Set();
  for (const p of pairs) {
    if (usedOld.has(p.old.id) || p.row.previous) continue;
    p.row.previous = p.old.translation;
    usedOld.add(p.old.id);
    stats.previousFilled++;
  }
  for (const old of worthKeeping) (aside.set(old.id, old), stats.setAside++);
  rows.sort(compareRows(lang));
  stats.rows = rows.length;
  const goneRows = [...aside.values()].sort((a, b) => (a.english < b.english ? -1 : a.english > b.english ? 1 : a.id < b.id ? -1 : 1));
  return { rows, gone: goneRows, stats };
}

/** A row as the cells of the file. */
const cellsOf = (row) => ({ ...row, note: noteCell(row.generated || "", row.remark || "") });
const serializeRows = (rows) => csv.writeCsv(csv.COLUMNS, rows.map(cellsOf));

/**
 * Rows of a committed review file. The tool-written part of each note is worked out again
 * from the list of texts, so what a person added after it can be told apart.
 */
function parseReview(text, lang, entries, glossary) {
  const kit = tools(glossary);
  const skeleton = new Map();
  for (const entry of entries) for (const row of rowsOfEntry(entry, lang, kit)) skeleton.set(row.id, row);
  const table = csv.readTable(text);
  const rows = table.rows.map((r) => {
    const base = skeleton.get(r.id);
    const generated = base ? base.generated : "";
    const row = { id: r.id || "", audience: r.audience || "", safety: r.safety || "", english: r.english || "", form: r.form || "", translation: r.translation || "", where: r.where || "", status: r.status || "new", reviewer: r.reviewer || "", reviewed_on: r.reviewed_on || "", previous: r.previous || "", generated, remark: remarkOf(r.note, generated), key: base ? base.key : "" };
    if (!base) {
      // A row whose text is gone: the note is kept as it was written.
      const note = String(r.note || "").trim();
      const at = note.lastIndexOf(NOTE_MARK);
      row.generated = at >= 0 ? note.slice(0, at).trim() : note.startsWith("//") ? "" : note;
      row.remark = at >= 0 ? note.slice(at + NOTE_MARK.length).trim() : note.startsWith("//") ? note.slice(2).trim() : "";
    }
    return row;
  });
  return { rows, columns: table.columns };
}

// ── What a translation must hold ─────────────────────────────────────────────────────────

const SHEET_ERROR = /^(#(NAME\?|VALUE!|REF!|DIV\/0!|N\/A|NULL!|NUM!|ERROR!|GETTING_DATA)|Err:\d+)$/i;
const DIRECTION_CONTROLS = /[\u202a-\u202e\u2066-\u2069]/;
const OTHER_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/;
const ARABIC_LETTER = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufefc]/;
const numbersOf = (text) => (text.replace(/\{\w+\}|<\/?\d+\/?>/g, " ").match(/\d+(?:[.,]\d+)*/g) || []).sort();

/** Tags must be the same ones, opened and closed in a way that nests. */
function tagProblem(english, translation) {
  const want = tagsOf(english).slice().sort().join(" ");
  const got = tagsOf(translation);
  if (got.slice().sort().join(" ") !== want) return `tags differ: the English has ${want || "none"}, the translation ${got.slice().sort().join(" ") || "none"}`;
  const open = [];
  for (const tag of got) {
    const n = /\d+/.exec(tag)[0];
    if (tag.endsWith("/>")) continue;
    if (tag.startsWith("</")) {
      if (open.pop() !== n) return `tag ${tag} closes in the wrong place`;
    } else open.push(n);
  }
  return open.length ? `tag <${open[0]}> is not closed` : "";
}

/**
 * Checks one translation against its English. `errors` stop an import of the row and fail
 * `check`; `notes` are reported. A text the patient tables use today is not refused for
 * breaking a rule about never-translated terms or digits: it is reported (`tableNotes`).
 */
function validate(lang, entry, row, text, kit) {
  const errors = [];
  const notes = [];
  const tableNotes = [];
  const english = row.english;
  const inUse = !!(entry && entry.table && entry.table[lang] && entry.table[lang].some((t) => cleanText(t) === cleanText(text)));
  if (SHEET_ERROR.test(text.trim())) return { errors: [`"${text.trim()}" is a spreadsheet error, not a translation (a cell that starts with = + - or @ was read as a formula)`], notes, tableNotes };
  if (text.includes("\ufffd")) errors.push("holds a replacement character: the file was saved in an encoding that lost letters");
  const bare = text.replace(/\{\w+\}|<\/?\d+\/?>/g, "");
  if (/\?{2,}/.test(bare) && !/\p{L}/u.test(bare) && /\p{L}/u.test(english)) errors.push("only question marks are left: the file was saved in a format that lost the letters (save as CSV UTF-8)");
  if (DIRECTION_CONTROLS.test(text)) errors.push("holds a direction control character (U+202A to U+202E, U+2066 to U+2069): the apps add these themselves");
  if (lang === "de" && ARABIC_LETTER.test(text)) errors.push("holds Arabic letters in the German file");

  // A text only the patient tables hold never goes through the facade's formatter: its
  // values are written the table's way ({org}, {{org.name}}) and must simply be the same ones.
  const tableOnly = !!(entry && entry.kinds && entry.kinds.length === 1 && entry.kinds[0] === "table");
  if (tableOnly) {
    const marks = (s) => (s.match(/\{\{[^{}]*\}\}|\{[^{}]*\}/g) || []).sort();
    const want = [...new Set(marks(english))];
    const got = [...new Set(marks(text))];
    const missing = want.filter((m) => !got.includes(m));
    const added = got.filter((m) => !want.includes(m));
    if (missing.length) errors.push(`${missing.join(", ")} of the English is missing`);
    if (added.length) errors.push(`${added.join(", ")} is not in the English`);
  }

  // Does it parse, and does it take the same values?
  let parts = null;
  const englishIsIcu = !row.form && engine.hasIcuChoice(english);
  if (!tableOnly) try {
    parts = engine.parseMessage(row.form ? `{count, plural, other {${text}}}` : text);
  } catch (err) {
    const why = String(err && err.message ? err.message : err).replace(/ in message:.*$/s, "");
    errors.push(/unsupported format/.test(why) ? `${why}: a number, date or time is never formatted inside a message` : `does not parse as a message (${why}); a single { or } must be written as '{' or '}'`);
  }
  if (parts) {
    if (!englishIsIcu && engine.hasIcuChoice(text)) errors.push("holds a plural or a choice the English does not have");
    const got = engine.placeholdersOf(parts).filter((n) => !(row.form && n === "count" && !placeholderNames(english).includes("count")));
    let want = placeholderNames(english);
    if (englishIsIcu) {
      try {
        want = engine.placeholdersOf(engine.parseMessage(english));
      } catch {
        /* reported for the English text itself */
      }
    }
    const missing = want.filter((n) => !got.includes(n));
    const added = got.filter((n) => !want.includes(n));
    if (missing.length) {
      const hidden = missing.filter((n) => new RegExp(`'\\{${n}\\}`).test(text));
      errors.push(`${missing.map((n) => `{${n}}`).join(", ")} of the English is missing` + (hidden.length ? " (an apostrophe right before { hides the value: write \u2019 or leave a space)" : ""));
    }
    if (added.length) errors.push(`${added.map((n) => `{${n}}`).join(", ")} is not in the English`);
    if (row.form && english.includes("#") && !text.includes("#") && !["zero", "one", "two"].includes(row.form)) errors.push(`the number sign # is missing (form "${row.form}" covers many numbers)`);
  }
  const tags = tagProblem(english, text);
  if (tags) errors.push(tags);

  for (const term of kit.never(english)) {
    if (glossaryLib.keepsTerm(text, term)) continue;
    (inUse ? tableNotes : errors).push(`"${term.term}" must stay as written (never translated)`);
  }
  if (OTHER_DIGITS.test(text)) (inUse ? tableNotes : errors).push("holds Arabic or Persian digits: numbers are written with 0-9 in every language");
  if (numbersOf(english).join(" ") !== numbersOf(text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))).join(" ")) notes.push(`numbers differ from the English (${numbersOf(english).join(", ") || "none"})`);
  if ((english.match(/\n/g) || []).length !== (text.match(/\n/g) || []).length) notes.push("line breaks differ from the English");
  if (text.trim() === english.trim() && /\p{L}{2}/u.test(bare) && !kit.never(english).length) notes.push("the same as the English");
  else if (lang === "ar" && !ARABIC_LETTER.test(bare) && /\p{L}{2}/u.test(bare) && !kit.never(english).length) notes.push("no Arabic letters");
  return { errors, notes, tableNotes };
}

// ── Catalogs ─────────────────────────────────────────────────────────────────────────────

const edges = (english, text) => /^\s*/.exec(english)[0] + text + /\s*$/.exec(english)[0];

/**
 * What the apps load for one language: `{ "<English>␟<context>": "<translation>" }`. Rows
 * with a translation count (drafts too: a draft language is marked as one, plan D7). A text
 * only the patient tables hold is left out (the tables are read by their own code). A
 * plural is written only when every form of the language has a text.
 */
function catalogOf(lang, entries, rows) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = {};
  for (const entry of entries) {
    if (entry.skip || (entry.kinds.length === 1 && entry.kinds[0] === "table")) continue;
    const key = messageKey(entry.message, entry.context);
    if (entry.forms) {
      const forms = PLURAL_CATEGORIES[lang].map((form) => [form, byId.get(makeId(lang, key, form))]);
      if (forms.some(([, r]) => !r || !r.translation)) continue;
      out[key] = `{count, plural, ${forms.map(([form, r]) => `${form} {${r.translation}}`).join(" ")}}`;
    } else {
      const row = byId.get(makeId(lang, key, ""));
      if (row && row.translation) out[key] = edges(entry.message, row.translation);
    }
  }
  return out;
}

/** One entry per line, sorted by key. */
function serializeCatalog(catalog) {
  const keys = Object.keys(catalog).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!keys.length) return "{}\n";
  return "{\n" + keys.map((k) => JSON.stringify(k) + ": " + JSON.stringify(catalog[k])).join(",\n") + "\n}\n";
}

// ── Counts ───────────────────────────────────────────────────────────────────────────────

const emptyCounts = () => ({ new: 0, machine: 0, reviewed: 0, question: 0 });

/** Counts per language and audience, and whether a language is still a draft (plan D7). */
function statusOf(entries, rowsByLang) {
  const source = { texts: entries.length, toTranslate: 0, nothingToTranslate: 0, safety: 0, audience: { patient: 0, clinical: 0, admin: 0, it: 0 } };
  for (const e of entries) {
    if (e.skip) {
      source.nothingToTranslate++;
      continue;
    }
    source.toTranslate++;
    source.audience[e.audience]++;
    if (e.safety) source.safety++;
  }
  const languages = {};
  for (const lang of LANGS) {
    const rows = rowsByLang[lang] || [];
    const audience = { patient: emptyCounts(), clinical: emptyCounts(), admin: emptyCounts(), it: emptyCounts() };
    const safety = emptyCounts();
    const all = emptyCounts();
    let waiting = 0;
    for (const r of rows) {
      const s = STATUSES.includes(r.status) ? r.status : "new";
      all[s]++;
      if (audience[r.audience]) audience[r.audience][s]++;
      if (r.safety === "yes") safety[s]++;
      if ((r.safety === "yes" || r.audience === "patient") && s !== "reviewed") waiting++;
    }
    // A draft until every patient-facing and every safety row is reviewed. No rows: nothing was read yet.
    languages[lang] = { draft: rows.length === 0 || waiting > 0, rows: rows.length, unreadPatientOrSafety: waiting, all, safety, audience };
  }
  return { source, languages };
}
const serializeStatus = (status) => JSON.stringify(status, null, 2) + "\n";

module.exports = {
  LANGS, LANG_NAMES, STATUSES, REVIEW_DIR, CATALOG_DIR, NOTE_MARK, PLURAL_CATEGORIES, engine,
  makeId, exampleFor, generatedNote, remarkOf, noteCell, tools, whereOf, rowsOfEntry, compareRows, similarity, syncRows, cellsOf,
  serializeRows, parseReview, validate, tagProblem, numbersOf, catalogOf, serializeCatalog, statusOf, serializeStatus, placeholderNames,
  SHEET_ERROR, ARABIC_LETTER, cleanText,
};

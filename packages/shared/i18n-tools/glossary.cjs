// packages/shared/i18n-tools/glossary.cjs
//
// The glossary (packages/shared/src/i18n/glossary.csv) as the tool reads it: the terms that
// are never translated, the drug names (read from the anesthesia catalog, not copied), and
// the word each translated term should get.
"use strict";
const fs = require("fs");
const path = require("path");
const { parseCsv, fromCell } = require("./csv.cjs");

const GLOSSARY_FILE = "packages/shared/src/i18n/glossary.csv";
const DRUG_FILE = "packages/shared/src/anesthesia/catalog.ts";
const GLOSSARY_COLUMNS = ["term_en", "ar", "de", "never_translate", "part", "note", "status"];
/** Kinds of word the glossary uses (a context may follow a colon: `noun: medication`). */
const PARTS = ["noun", "verb", "label", "button", "status", "unit", "abbreviation", "name"];
/** Catalog entries that name a kind of drug, not a substance: translated like any word. */
const GENERIC_DRUG_ENTRIES = new Set(["Antibiotic", "Lipid emulsion 20%"]);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOT_WORD_BEFORE = "(?<![\\p{L}\\p{N}])";
const NOT_WORD_AFTER = "(?![\\p{L}\\p{N}])";
// Units written like an English word; after a value they are the word when a word follows.
const UNITS_THAT_ARE_WORDS = new Set(["in"]);
const WORD_FOLLOWS = "(?!\\s+[\\p{L}{])";

function readGlossary(root) {
  const file = path.join(root, GLOSSARY_FILE);
  const problems = [];
  if (!fs.existsSync(file)) return { rows: [], problems: [`${GLOSSARY_FILE}: not found`], never: [], drugs: [] };
  const { rows } = parseCsv(fs.readFileSync(file, "utf8"));
  const [head, ...body] = rows;
  const names = head ? head.cells.map((c) => c.trim()) : [];
  if (names.join(",") !== GLOSSARY_COLUMNS.join(",")) problems.push(`${GLOSSARY_FILE}: columns are "${names.join(",")}", expected "${GLOSSARY_COLUMNS.join(",")}"`);
  const out = [];
  const seen = new Map();
  for (const r of body) {
    const row = { line: r.line };
    names.forEach((n, i) => (row[n] = fromCell(r.cells[i] ?? "").trim()));
    const at = `${GLOSSARY_FILE}:${r.line}`;
    if (!row.term_en) problems.push(`${at}: no English term`);
    const kind = (row.part || "").split(":")[0].trim();
    if (!PARTS.includes(kind)) problems.push(`${at}: part "${row.part}" is not one of ${PARTS.join(", ")}`);
    row.never = row.never_translate === "yes";
    if (row.never_translate && row.never_translate !== "yes") problems.push(`${at}: never_translate is "${row.never_translate}", expected "yes" or empty`);
    if (row.never && (row.ar || row.de)) problems.push(`${at}: "${row.term_en}" is never translated but has a translation`);
    if (!row.never && (!row.ar || !row.de)) problems.push(`${at}: "${row.term_en}" has no ${!row.ar ? "Arabic" : "German"} word`);
    if (!["machine", "reviewed", "question"].includes(row.status)) problems.push(`${at}: status "${row.status}"`);
    const meaning = row.term_en + "\u241f" + row.part;
    if (seen.has(meaning)) problems.push(`${at}: "${row.term_en}" (${row.part}) is also on line ${seen.get(meaning)}: one meaning, one row`);
    seen.set(meaning, r.line);
    row.kind = kind;
    row.safety = /\bsafety\b/i.test(row.note || "");
    out.push(row);
  }
  return { rows: out, problems, never: out.filter((r) => r.never), drugs: readDrugNames(root) };
}

/** Drug names of the anesthesia catalog: the second argument of each `drug(…)` line. */
function readDrugNames(root) {
  const file = path.join(root, DRUG_FILE);
  if (!fs.existsSync(file)) return [];
  const names = new Set();
  const source = fs.readFileSync(file, "utf8");
  for (const m of source.matchAll(/\bdrug\(\s*(['"])[^'"]*\1\s*,\s*(['"])((?:(?!\2).)+)\2/g)) {
    if (GENERIC_DRUG_ENTRIES.has(m[3])) continue;
    const name = m[3].split(",")[0].trim(); // "Bupivacaine, heavy" → "Bupivacaine"
    if (name) names.add(name);
  }
  return [...names].sort();
}

/**
 * Finds the never-translate terms an English text holds. Units are only seen where a unit
 * stands: after a number or a value (`5 mg`, `{dose} mg`), between brackets or slashes
 * (`(kg)`, `mg/kg`), or as the whole text. So the unit `in` is not found in a sentence.
 * A unit that is also an English word (`in`) is the word when another word or value follows
 * it (`{total} in all`, `8000 in the firewall`) and the unit otherwise (`12 in`, `7 in (18 cm)`).
 */
function makeNeverMatcher(glossary) {
  const terms = [];
  for (const row of glossary.never) {
    const t = escapeRe(row.term_en);
    if (row.kind === "unit") {
      const word = UNITS_THAT_ARE_WORDS.has(row.term_en) ? WORD_FOLLOWS : "";
      terms.push({ term: row.term_en, kind: "unit", res: [new RegExp(`(?<=[\\d}] ?)${t}${NOT_WORD_AFTER}${word}`, "u"), new RegExp(`(?<=[(/])${t}(?=[)/])`, "u"), new RegExp(`^${t}$`, "u")] });
    } else terms.push({ term: row.term_en, kind: row.kind, res: [new RegExp(NOT_WORD_BEFORE + t + NOT_WORD_AFTER, "u")] });
  }
  for (const name of glossary.drugs) terms.push({ term: name, kind: "drug", res: [new RegExp(NOT_WORD_BEFORE + escapeRe(name) + NOT_WORD_AFTER, "iu")] });
  return (english) => terms.filter((t) => t.res.some((re) => re.test(english)));
}

/** True when the translation still holds the term as written. */
function keepsTerm(translation, term) {
  if (term.kind === "drug") return translation.toLowerCase().includes(term.term.toLowerCase());
  return translation.includes(term.term);
}

/**
 * True for an English text with nothing to translate: only never-translate terms, format
 * hints (YYYY-MM-DD, HH:mm), values and signs. The unit `in` alone is left to a person.
 */
function makeNothingToTranslate(glossary) {
  const exact = new Set([...glossary.never.map((r) => r.term_en), ...glossary.drugs]);
  exact.delete("in");
  // Names of other products, written the same in every language.
  const also = new Set(["iOS", "Android", "macOS", "Windows", "Linux", "GitHub", "Docker", "Coolify", "WhatsApp", "Google", "Apple", "Chrome", "Safari", "Firefox", "TestFlight", "HL7", "LiveKit", "MinIO", "PostgreSQL", "Postgres", "JSON", "HTTP", "HTTPS", "OIDC"]);
  const hint = /^(Y{2,4}|M{1,4}|D{1,2}|d{1,2}|H{1,2}|h{1,2}|m{1,2}|s{1,2}|a|A|Z)$/;
  return (english) => {
    const bare = english.replace(/\{\w+\}/g, " ");
    const words = bare.split(/[^\p{L}\p{N}%°²/.+-]+|(?<=\p{L})[/.](?=\p{L})/u).filter((w) => /\p{L}/u.test(w));
    if (!words.length) return /\p{L}/u.test(bare) ? false : "no words";
    if (words.every((w) => exact.has(w) || exact.has(w.replace(/[.:]$/, "")))) return "never-translate term";
    if (words.every((w) => also.has(w))) return "product or technical name";
    const parts = bare.split(/[^A-Za-z]+/).filter(Boolean);
    if (parts.length >= 2 && parts.every((p) => hint.test(p)) && /[YMDHhms]{2}/.test(bare)) return "format hint";
    return false;
  };
}

const AR_MARKS = /[\u064b-\u0652\u0670\u0640]/g;
/**
 * Arabic as it is compared: no vowel marks, one form of alef, and each word without the
 * article (also behind a one-letter prefix: "بالجرعة", "للمريض" hold "جرعة", "مريض").
 */
const normAr = (s) =>
  s
    .replace(AR_MARKS, "")
    .replace(/[\u0623\u0625\u0622]/g, "\u0627")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0649/g, "\u064a")
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.replace(/^[\u0648\u0641\u0628\u0643]?\u0627\u0644(?=\p{L}{2})/u, "").replace(/^\u0644\u0644(?=\p{L}{2})/u, ""))
    .filter(Boolean)
    .join(" ");
/** Ways a glossary word may show in a sentence: without the Arabic article, a German stem. */
function variantsOf(word, lang) {
  const out = new Set();
  for (const alt of word.split(/\s*\/\s*|\s+(?:und|oder|or|أو)\s+/)) {
    const a = alt.trim();
    if (!a) continue;
    if (lang === "ar") out.add(normAr(a));
    else {
      const low = a.toLowerCase();
      out.add(low.length > 5 ? low.replace(/(en|er|e|n|s)$/, "") : low);
    }
  }
  return [...out].filter((v) => v.length >= 2);
}

/**
 * The glossary's translated terms an English text holds, with the word each should get.
 * A term with several meanings accepts the word of any of them (the tool cannot tell which
 * meaning a sentence has).
 */
function makeTermFinder(glossary) {
  const byTerm = new Map();
  for (const row of glossary.rows) {
    if (row.never || !row.term_en) continue;
    const key = row.term_en.toLowerCase();
    if (!byTerm.has(key)) byTerm.set(key, { term: row.term_en, ar: [], de: [], safety: false, re: new RegExp(NOT_WORD_BEFORE + escapeRe(row.term_en) + NOT_WORD_AFTER, "iu") });
    const entry = byTerm.get(key);
    entry.ar.push(row.ar);
    entry.de.push(row.de);
    entry.safety = entry.safety || row.safety;
  }
  const terms = [...byTerm.values()].sort((a, b) => b.term.length - a.term.length);
  const find = (english) => {
    // Longest first, and a longer term hides the shorter ones inside it ("Care team" hides "Team").
    // A value's name ({name}) is not a word of the text.
    let rest = english.replace(/\{\{[^{}]*\}\}|\{[^{}]*\}|<\/?\d+\/?>/g, " ");
    const found = [];
    for (const t of terms) {
      if (t.re.test(rest)) {
        found.push(t);
        rest = rest.replace(new RegExp(t.re.source, "giu"), " ");
      }
    }
    return found;
  };
  const uses = (translation, term, lang) => {
    if (lang !== "ar") {
      const hay = translation.toLowerCase();
      return term[lang].some((word) => variantsOf(word, lang).some((v) => hay.includes(v)));
    }
    // Arabic words change at the end ("الوصفة", "وصفتك"): each word of the glossary's term
    // must begin some word of the translation, its last letter aside.
    const hay = normAr(translation).split(" ");
    const stem = (w) => (w.length > 3 ? w.slice(0, -1) : w);
    // A one-letter word in front ("بسجلك", "كمريض") is not part of the word.
    const begins = (h, s) => h.startsWith(s) || (h.length > s.length && /^[\u0648\u0641\u0628\u0643\u0644]/.test(h) && h.slice(1).startsWith(s));
    return term.ar.some((word) => variantsOf(word, "ar").some((v) => v.split(" ").every((w) => hay.some((h) => begins(h, stem(w))))));
  };
  return { find, uses };
}

module.exports = { GLOSSARY_FILE, DRUG_FILE, GLOSSARY_COLUMNS, PARTS, readGlossary, readDrugNames, makeNeverMatcher, keepsTerm, makeNothingToTranslate, makeTermFinder, variantsOf, escapeRe };

// packages/shared/i18n-tools/repo.cjs
//
// The tool's files in a checkout, and the steps that read and write them. Every step takes
// the repository root, so the tests can run the same code on a small made-up repository.
"use strict";
const fs = require("fs");
const path = require("path");
const sources = require("./sources.cjs");
const glossaryLib = require("./glossary.cjs");
const rowsLib = require("./rows.cjs");
const returned = require("./returned.cjs");
const csv = require("./csv.cjs");

const DEFAULT_ROOT = path.resolve(__dirname, "../../..");
const { LANGS, REVIEW_DIR, CATALOG_DIR } = rowsLib;
const files = {
  source: sources.SOURCE_FILE,
  review: (lang) => `${REVIEW_DIR}/${lang}.csv`,
  gone: (lang) => `${REVIEW_DIR}/${lang}.gone.csv`,
  catalog: (lang) => `${CATALOG_DIR}/${lang}.json`,
  status: `${REVIEW_DIR}/status.json`,
};
const read = (root, rel) => (fs.existsSync(path.join(root, rel)) ? fs.readFileSync(path.join(root, rel), "utf8") : "");
function write(root, rel, text) {
  const abs = path.join(root, rel);
  if (fs.existsSync(abs) && fs.readFileSync(abs, "utf8") === text) return false;
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
  return true;
}

/** Everything the tool keeps in the repository, as it is on disk. */
function load(root = DEFAULT_ROOT) {
  const glossary = glossaryLib.readGlossary(root);
  const source = sources.readSource(root);
  const state = { root, glossary, source, entries: source.entries, review: {}, gone: {}, catalogText: {}, statusText: read(root, files.status) };
  for (const lang of LANGS) {
    const text = read(root, files.review(lang));
    const goneText = read(root, files.gone(lang));
    state.review[lang] = { text, ...rowsLib.parseReview(text, lang, source.entries, glossary) };
    state.gone[lang] = { text: goneText, ...rowsLib.parseReview(goneText, lang, [], glossary) };
    state.catalogText[lang] = read(root, files.catalog(lang));
  }
  return state;
}

/**
 * The files as they should be for a list of texts and a set of rows: review files, gone
 * files, catalogs and the status file.
 */
function render(entries, rowsByLang, goneByLang) {
  const out = { [files.source]: sources.serializeSource(entries) };
  for (const lang of LANGS) {
    out[files.review(lang)] = rowsLib.serializeRows(rowsByLang[lang]);
    if (goneByLang[lang].length) out[files.gone(lang)] = rowsLib.serializeRows(goneByLang[lang]);
    out[files.catalog(lang)] = rowsLib.serializeCatalog(rowsLib.catalogOf(lang, entries, rowsByLang[lang]));
  }
  out[files.status] = rowsLib.serializeStatus(rowsLib.statusOf(entries, rowsByLang));
  return out;
}

/** A fresh list of texts from the code, without writing anything. */
function freshSource(root = DEFAULT_ROOT, glossary = glossaryLib.readGlossary(root)) {
  const collected = sources.collect(root);
  return { collected, entries: sources.buildSource(collected, glossary) };
}

/** `extract`: reads the code, then brings every generated file in line. */
function extract(root = DEFAULT_ROOT, opts = {}) {
  const state = load(root);
  const { collected, entries } = freshSource(root, state.glossary);
  const rowsByLang = {};
  const goneByLang = {};
  const stats = {};
  for (const lang of LANGS) {
    // Rows are matched by id; the notes of kept rows are worked out again from the new list.
    const synced = rowsLib.syncRows(lang, entries, state.review[lang].rows, state.gone[lang].rows, state.glossary, { takeTableTexts: !!opts.takeTableTexts });
    rowsByLang[lang] = synced.rows;
    goneByLang[lang] = synced.gone;
    stats[lang] = synced.stats;
  }
  const rendered = render(entries, rowsByLang, goneByLang);
  const written = [];
  if (!opts.dryRun) for (const [rel, text] of Object.entries(rendered)) if (write(root, rel, text)) written.push(rel);
  return { collected, entries, stats, rendered, written, before: sources.staleness(state.entries, entries) };
}

/** Is the committed list of texts what the code holds now? (plan D6: the ratchet) */
function freshness(root = DEFAULT_ROOT) {
  const state = load(root);
  const { collected, entries } = freshSource(root, state.glossary);
  return { ...sources.staleness(state.entries, entries), collected, entries, state };
}

/** The neighbours of each text on its screen, for the file that is sent out. */
function neighbours(root) {
  return sources.collect(root).neighbours;
}

/**
 * `export`: the rows for a reviewer. `only` picks audiences and `safety`; `statuses` picks
 * by state. The file holds more help than the committed one: neighbour texts in `where`,
 * the glossary's words in `note`.
 */
function exportRows(root, lang, opts = {}) {
  const state = load(root);
  const kit = rowsLib.tools(state.glossary);
  const near = opts.near === false ? new Map() : neighbours(root);
  const entryOfKey = new Map(state.entries.map((e) => [sources.keyOfEntry(e), e]));
  const only = opts.only && opts.only.length ? opts.only : null;
  const statuses = opts.statuses && opts.statuses.length ? opts.statuses : null;
  const picked = state.review[lang].rows.filter((r) => (!only || only.includes(r.audience) || (r.safety === "yes" && only.includes("safety"))) && (!statuses || statuses.includes(r.status)));
  const short = (t) => (t.length > 50 ? t.slice(0, 47) + "…" : t).replace(/\s+/g, " ");
  const out = picked.map((r) => {
    const entry = entryOfKey.get(r.key);
    const around = (near.get(r.key) || []).map(short);
    return {
      ...r,
      where: r.where + (entry && entry.places > 1 ? ` (and ${entry.places - 1} more)` : "") + (around.length ? ` \u00b7 next to: ${around.map((t) => `"${t}"`).join(", ")}` : ""),
      generated: entry ? rowsLib.generatedNote(entry, r, lang, kit, true) : r.generated,
    };
  });
  const words = out.reduce((n, r) => n + r.english.split(/\s+/).filter(Boolean).length, 0);
  return { text: rowsLib.serializeRows(out), rows: out.length, words, of: state.review[lang].rows.length };
}

/** `import`: takes a returned file in, then writes the review file, the catalog and the status again. */
function importReturned(root, lang, bytes, opts = {}) {
  const state = load(root);
  const result = returned.importFile(lang, bytes, { rows: state.review[lang].rows, gone: state.gone[lang].rows }, state.entries, state.glossary, opts);
  const rowsByLang = {};
  const goneByLang = {};
  for (const l of LANGS) {
    rowsByLang[l] = l === lang ? result.rows : state.review[l].rows;
    goneByLang[l] = l === lang ? result.gone : state.gone[l].rows;
  }
  rowsByLang[lang] = [...rowsByLang[lang]].sort(rowsLib.compareRows(lang));
  const rendered = render(state.entries, rowsByLang, goneByLang);
  delete rendered[files.source]; // an import never changes the list of English texts
  const written = [];
  if (!opts.dryRun) for (const [rel, text] of Object.entries(rendered)) if (write(root, rel, text)) written.push(rel);
  return { report: result.report, written, rendered };
}

module.exports = { DEFAULT_ROOT, files, load, render, freshSource, extract, freshness, exportRows, importReturned, read, write, csv };

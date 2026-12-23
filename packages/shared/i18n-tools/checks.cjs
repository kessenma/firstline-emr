// packages/shared/i18n-tools/checks.cjs
//
// `check`: what must hold before a catalog is trusted. It reads the committed files only
// (the list of texts, the review files, the catalogs, the glossary), so it is quick; whether
// the list of texts is still what the code holds is `status`'s question.
//
// Errors fail the command. Reports are printed with counts and a few examples.
"use strict";
const repo = require("./repo.cjs");
const rowsLib = require("./rows.cjs");
const sources = require("./sources.cjs");
const { LANGS, LANG_NAMES, STATUSES, engine } = rowsLib;

const show = (s) => JSON.stringify(String(s).length > 60 ? String(s).slice(0, 57) + "…" : String(s));

function checkAll(root = repo.DEFAULT_ROOT) {
  const state = repo.load(root);
  const errors = [];
  const reports = [];
  const report = (title, items, total) => items.length && reports.push({ title, count: items.length, total, examples: items.slice(0, 5) });
  const kit = rowsLib.tools(state.glossary);

  // 1. The glossary and the list of texts.
  errors.push(...state.glossary.problems, ...state.source.problems);
  const sorted = sources.serializeSource([...state.entries].sort((a, b) => (sources.keyOfEntry(a) < sources.keyOfEntry(b) ? -1 : 1)));
  if (state.source.text !== sorted && !state.source.problems.length) errors.push(`${repo.files.source}: not sorted, or not written by the tool (run extract)`);
  for (const e of state.entries) {
    if (e.kinds.length === 1 && e.kinds[0] === "table") continue; // the tables keep their own way of writing values
    const texts = e.forms ? [e.forms.one, e.forms.other] : [e.message];
    for (const text of texts) {
      // English is shown as written, never parsed, unless it holds a plural or a choice.
      const formats = /\{\s*\w+\s*,\s*(number|date|time|selectordinal)\b/.exec(text);
      if (formats) errors.push(`English text ${show(text)} formats a ${formats[1]} inside the message: pass the value in, formatted (${e.refs[0]})`);
      else if (!e.forms && engine.hasIcuChoice(text)) {
        try {
          engine.parseMessage(text);
        } catch (err) {
          errors.push(`English text ${show(text)} does not parse: ${String(err.message).replace(/ in message:.*$/s, "")} (${e.refs[0]})`);
        }
      }
      for (const name of text.match(/\{[^{}]*\}/g) || []) {
        if (!e.forms && !engine.hasIcuChoice(text) && !/^\{[A-Za-z_]\w*\}$/.test(name)) errors.push(`English text ${show(text)}: ${name} is not a named value (${e.refs[0]})`);
      }
    }
  }

  // 2. Each language's rows.
  const entryOfKey = new Map(state.entries.map((e) => [sources.keyOfEntry(e), e]));
  const rowsByLang = {};
  const goneByLang = {};
  for (const lang of LANGS) {
    const rel = repo.files.review(lang);
    const rows = state.review[lang].rows;
    rowsByLang[lang] = rows;
    goneByLang[lang] = state.gone[lang].rows;
    const seen = new Set();
    const tableNotes = [];
    const numberNotes = [];
    const same = [];
    const offGlossary = [];
    const tableDiffers = [];
    let translated = 0;
    let withTerm = 0;
    for (const r of rows) {
      const at = `${rel} ${r.id} ${show(r.english)}`;
      if (seen.has(r.id)) errors.push(`${at}: the id is in the file twice`);
      seen.add(r.id);
      if (!STATUSES.includes(r.status)) errors.push(`${at}: status "${r.status}"`);
      if (r.status === "new" && r.translation) errors.push(`${at}: has a translation but its status is new`);
      if ((r.status === "machine" || r.status === "reviewed") && !r.translation) errors.push(`${at}: status ${r.status} but no translation`);
      if (r.status === "reviewed" && !r.reviewer) errors.push(`${at}: reviewed, but nobody is named`);
      if (r.status === "reviewed" && !/^\d{4}-\d{2}-\d{2}$/.test(r.reviewed_on)) errors.push(`${at}: reviewed, but reviewed_on is "${r.reviewed_on}"`);
      if (!r.translation) continue;
      if (r.translation !== rowsLib.cleanText(r.translation)) errors.push(`${at}: the translation has space at its ends or letters that are not composed (import writes it clean)`);
      translated++;
      const entry = entryOfKey.get(r.key);
      const v = rowsLib.validate(lang, entry, r, r.translation, kit);
      for (const problem of v.errors) errors.push(`${at}: ${problem}`);
      for (const note of v.tableNotes) tableNotes.push(`${r.id} ${show(r.english)}: ${note}`);
      if (v.notes.some((n) => n.startsWith("numbers differ"))) numberNotes.push(`${r.id} ${show(r.english)} -> ${show(r.translation)}`);
      if (v.notes.includes("the same as the English") || v.notes.includes("no Arabic letters")) same.push(`${r.id} ${show(r.english)}`);
      const terms = kit.terms.find(r.english);
      if (terms.length) withTerm++;
      for (const term of terms) if (!kit.terms.uses(r.translation, term, lang)) offGlossary.push(`${r.id} ${show(r.english)} -> ${show(r.translation)}: glossary has ${term.term} = ${[...new Set(term[lang])].join(" or ")}`);
      const table = entry && entry.table && entry.table[lang];
      const differs = table && r.status === "reviewed" ? table.find((t) => rowsLib.cleanText(t) !== r.translation) : undefined;
      if (differs !== undefined) tableDiffers.push(`${r.id} ${show(r.english)}: reviewed ${show(r.translation)}, a table has ${show(differs)} (${entry.refs[0]})`);
    }
    const name = LANG_NAMES[lang];
    report(`${name}: texts the patient tables use today that break a rule (reported, not refused)`, tableNotes);
    report(`${name}: numbers differ between the English and the translation`, numberNotes);
    report(`${name}: translation equal to the English, or without ${name === "Arabic" ? "Arabic letters" : "a change"}`, same);
    report(`${name}: a glossary term is in the English, its word is not in the translation (of ${withTerm} translated rows with a term)`, offGlossary, translated);
    report(`${name}: a reviewed translation differs from a patient table (the table needs the new text)`, tableDiffers);

    // The file is what the tool would write for these rows and this list of texts.
    const synced = rowsLib.syncRows(lang, state.entries, rows, goneByLang[lang], state.glossary);
    if (rowsLib.serializeRows(synced.rows) !== state.review[lang].text) {
      const why = synced.stats.added || synced.stats.left ? `${synced.stats.added} rows missing, ${synced.stats.left} too many against ${repo.files.source}` : "the rows are there, but not written the way the tool writes them (order, quoting, notes)";
      errors.push(`${rel}: ${why}. Run extract (or import, for a returned file); never edit this file's shape by hand`);
    }
  }

  // 3. The generated files say what the review files say.
  const rendered = repo.render(state.entries, rowsByLang, goneByLang);
  for (const lang of LANGS) {
    if (rendered[repo.files.catalog(lang)] !== state.catalogText[lang]) errors.push(`${repo.files.catalog(lang)}: not what ${repo.files.review(lang)} gives. Run extract; never edit a catalog by hand`);
  }
  if (rendered[repo.files.status] !== state.statusText) errors.push(`${repo.files.status}: not what the review files give. Run status --write`);

  // 4. The patient tables among themselves.
  const tablesDiffer = state.entries.filter((e) => e.table && Object.values(e.table).some((t) => t.length > 1));
  report("the patient tables hold two texts for one English text", tablesDiffer.map((e) => `${show(e.message)}: ${Object.values(e.table).filter((t) => t.length > 1).map((t) => t.map(show).join(" / ")).join("; ")}`));
  return { errors, reports, state };
}

module.exports = { checkAll };

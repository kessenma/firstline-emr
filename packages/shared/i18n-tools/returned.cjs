// packages/shared/i18n-tools/returned.cjs
//
// Takes in a review file that came back from a person (`import <lang> <file>`). The file
// has been through a spreadsheet, so nothing about its shape is trusted: rows are found by
// their id, in any order; a row that is not in the file stays as it is; a row that cannot
// be taken is listed with the reason and nothing about it changes. A reviewed row is never
// replaced by a text without a review mark.
"use strict";
const csv = require("./csv.cjs");
const rowsLib = require("./rows.cjs");
const { messageKey } = require("./sources.cjs");

const REVIEWED_WORDS = ["reviewed", "review", "ok", "okay", "done", "yes", "x", "\u2713", "\u2714"];
const QUESTION_WORDS = ["question", "?", "\u061f", "unsure"];

/** The status a cell stands for: one of the four, "" for an empty cell, null when it is not understood. */
function readStatus(cell) {
  const x = String(cell || "").normalize("NFKC").trim().toLowerCase().replace(/^["'\u201c\u201d\u2018\u2019\u00ab\u00bb\s]+|["'\u201c\u201d\u2018\u2019\u00ab\u00bb\s.!]+$/g, "");
  if (x === "") return "";
  if (REVIEWED_WORDS.includes(x)) return "reviewed";
  if (QUESTION_WORDS.includes(x)) return "question";
  if (x === "machine" || x === "draft") return "machine";
  if (x === "new") return "new";
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y, m, d) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 2020 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/**
 * A date as a spreadsheet may have rewritten it. "" for an empty cell; null when it cannot
 * be read or has two readings (03/04/2027).
 */
function readDate(cell) {
  const s = String(cell || "").trim();
  if (s === "") return "";
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s); // 23.12.2026: day first
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const [a, b] = [+m[1], +m[2]];
    if (a > 12 && b <= 12) return iso(y, b, a);
    if (b > 12 && a <= 12) return iso(y, a, b);
    return a === b ? iso(y, a, b) : null;
  }
  m = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*\.?[\s,-]+(\d{4})$/.exec(s); // 23 Dec 2026
  if (m && MONTHS.includes(m[2].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = /^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s); // Dec 23, 2026
  if (m && MONTHS.includes(m[1].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  if (/^\d{5}$/.test(s)) {
    // A spreadsheet's day number (days since 1899-12-30).
    const d = new Date(Date.UTC(1899, 11, 30) + +s * 86400000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

/** A translation as it is stored: composed letters, no stray marks, no space at the ends. */
const cleanText = (cell) => String(cell || "").replace(/\r\n?/g, "\n").replace(/\ufeff/g, "").normalize("NFC").trim();
/** English as a spreadsheet may have changed its looks: quotes, spaces. */
const looseEnglish = (s) =>
  String(s || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();

/**
 * Applies a returned file to a language's rows.
 *   current  { rows, gone }       the rows in the repository
 *   entries  the list of texts     (source.jsonl)
 *   opts     { today, reviewer }   the day of the import; a name for rows that carry none
 * Returns the new rows and a report. Nothing is written here.
 */
function importFile(lang, bytes, current, entries, glossary, opts = {}) {
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const decoded = csv.decodeBytes(bytes);
  const table = csv.readTable(decoded.text);
  const report = {
    encoding: decoded.encoding, delimiter: table.delimiter === "\t" ? "tab" : table.delimiter, fileRows: table.rows.length, applied: [], unchanged: 0, notInFile: 0, refused: [],
    keptReviewed: 0, editedNotMarked: [], draftsCleared: 0, changedReviewed: [], englishEdited: [], unknownColumns: table.unknownColumns, datesSetToToday: 0, questionsWithoutNote: 0,
    keptAside: 0, sameAsEnglish: 0, numbersDiffer: [], unclosedQuote: table.unclosedQuote,
  };
  for (const need of ["id", "translation", "status"]) {
    if (!table.columns.includes(need)) {
      const err = new Error(`the file has no "${need}" column (found: ${table.columns.join(", ") || "none"}). Nothing was read.`);
      err.code = "NO_COLUMN";
      throw err;
    }
  }
  const kit = rowsLib.tools(glossary);
  const entryOfKey = new Map(entries.map((e) => [messageKey(e.message, e.context), e]));
  const rows = current.rows.map((r) => ({ ...r }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const gone = current.gone.map((r) => ({ ...r }));
  const goneById = new Map(gone.map((r) => [r.id, r]));
  const otherLang = rowsLib.LANGS.find((l) => l !== lang);
  const otherIds = new Set();
  for (const e of entries) for (const r of rowsLib.rowsOfEntry(e, otherLang, kit)) otherIds.add(r.id);

  const refuse = (r, reason) => report.refused.push({ line: r.__line, id: r.id || "", english: r.english || (byId.get(r.id) || {}).english || "", translation: r.translation || "", status: r.status || "", reviewer: r.reviewer || "", note: r.note || "", reason });

  // The same row twice: once is enough when both say the same; otherwise neither is taken.
  const groups = new Map();
  for (const r of table.rows) {
    r.id = String(r.id || "").trim();
    if (r.__extra) {
      refuse(r, `the row has more cells than the header has columns (${r.__extra.length} too many): a cell was split`);
      continue;
    }
    if (!r.id) {
      if (cleanText(r.translation) || cleanText(r.status)) refuse(r, "the row has no id");
      continue;
    }
    if (!groups.has(r.id)) groups.set(r.id, []);
    groups.get(r.id).push(r);
  }
  const seenIds = new Set();
  let wrongLanguage = 0;
  for (const [id, group] of groups) {
    seenIds.add(id);
    const say = (r) => JSON.stringify([cleanText(r.translation), readStatus(r.status), cleanText(r.reviewer), cleanText(r.note)]);
    if (group.length > 1 && new Set(group.map(say)).size > 1) {
      for (const r of group) refuse(r, `the row is in the file ${group.length} times with different content (lines ${group.map((g) => g.__line).join(", ")}): keep one`);
      continue;
    }
    const r = group[0];
    const cur = byId.get(id);
    const text = cleanText(r.translation);
    const status = readStatus(r.status);

    if (!cur) {
      const aside = goneById.get(id);
      if (aside) {
        // The English text is no longer in the apps. What the reviewer wrote is kept aside.
        if (status === "reviewed" && text && text !== aside.translation) {
          aside.translation = text;
          aside.status = "reviewed";
          aside.reviewer = cleanText(r.reviewer) || opts.reviewer || aside.reviewer;
          aside.reviewed_on = readDate(r.reviewed_on) || today;
        }
        report.keptAside++;
        refuse(r, "this English text is no longer in the apps (changed or removed since the file was made); the row was kept aside, not shown");
      } else if (otherIds.has(id)) {
        wrongLanguage++;
        refuse(r, `this row belongs to the ${rowsLib.LANG_NAMES[otherLang]} file`);
      } else refuse(r, "unknown id: the id cell was changed, or the row is from an older file whose English text is gone");
      continue;
    }
    if (status === null) {
      refuse(r, `status "${String(r.status).trim()}" is not understood: write reviewed or question`);
      continue;
    }
    const entry = entryOfKey.get(cur.key);
    if (r.english !== undefined && r.english !== "" && !rowsLib.SHEET_ERROR.test(r.english.trim()) && looseEnglish(r.english) !== looseEnglish(cur.english)) {
      report.englishEdited.push({ id, line: r.__line, english: cur.english, inFile: r.english });
    }
    const remark = r.note === undefined ? cur.remark : rowsLib.remarkOf(r.note, [entry ? rowsLib.generatedNote(entry, cur, lang, kit, true) : "", cur.generated]);
    const textChanged = text !== cur.translation;
    const checkText = () => {
      const v = rowsLib.validate(lang, entry, cur, text, kit);
      if (v.errors.length) return refuse(r, v.errors.join("; ")), false;
      if (v.notes.includes("the same as the English")) report.sameAsEnglish++;
      const numbers = v.notes.find((n) => n.startsWith("numbers differ"));
      if (numbers) report.numbersDiffer.push({ id, english: cur.english, translation: text });
      return true;
    };
    const apply = (next) => {
      const before = { translation: cur.translation, status: cur.status };
      Object.assign(cur, next);
      report.applied.push({ id, english: cur.english, was: before, now: { translation: cur.translation, status: cur.status } });
    };

    if (status === "reviewed") {
      if (!text) {
        refuse(r, "marked reviewed, but the translation is empty");
        continue;
      }
      if (!checkText()) continue;
      const stillSame = cur.status === "reviewed" && !textChanged;
      const reviewer = cleanText(r.reviewer) || (stillSame ? cur.reviewer : "") || opts.reviewer || "";
      if (!reviewer) {
        refuse(r, "marked reviewed, but nobody is named: fill the reviewer column or pass --reviewer");
        continue;
      }
      let on = readDate(r.reviewed_on);
      if (!on) {
        on = stillSame && cur.reviewed_on ? cur.reviewed_on : today;
        if (on === today && String(r.reviewed_on || "").trim() !== "") report.datesSetToToday++;
      }
      if (stillSame && reviewer === cur.reviewer && on === cur.reviewed_on && remark === cur.remark) {
        report.unchanged++;
        continue;
      }
      if (cur.status === "reviewed" && textChanged) report.changedReviewed.push({ id, english: cur.english, was: cur.translation, now: text });
      apply({ translation: text, status: "reviewed", reviewer, reviewed_on: on, remark });
      continue;
    }
    if (status === "question") {
      if (text && !checkText()) continue;
      if (!remark) report.questionsWithoutNote++;
      if (cur.status === "question" && !textChanged && remark === cur.remark) {
        report.unchanged++;
        continue;
      }
      apply({ translation: text, status: "question", reviewer: cleanText(r.reviewer) || opts.reviewer || "", reviewed_on: "", remark });
      continue;
    }
    // No review mark on the row (new, machine or an empty cell).
    if (cur.status === "reviewed") {
      if (!textChanged) {
        report.keptReviewed++;
        continue;
      }
      refuse(r, "the row is reviewed in the repository; the file has another text and no review mark. The reviewed text was kept");
      continue;
    }
    if (!textChanged) {
      if (remark !== cur.remark) apply({ remark });
      else report.unchanged++;
      continue;
    }
    if (!text) {
      report.draftsCleared++;
      apply({ translation: "", status: "new", reviewer: "", reviewed_on: "", remark });
      continue;
    }
    if (!checkText()) continue;
    report.editedNotMarked.push({ id, english: cur.english, translation: text });
    apply({ translation: text, status: cur.status === "question" ? "question" : "machine", reviewer: "", reviewed_on: "", remark });
  }
  report.notInFile = rows.filter((r) => !seenIds.has(r.id)).length;
  report.wrongLanguage = wrongLanguage;
  return { rows, gone, report };
}

/** The rows that were not taken, as a file the reviewer can open: the same columns plus `problem`. */
function refusedFile(report) {
  const columns = ["line", "id", "english", "translation", "status", "reviewer", "note", "problem"];
  return csv.writeCsv(columns, report.refused.map((r) => ({ ...r, problem: r.reason })));
}

/** The report as lines for the terminal. */
function describe(report, lang) {
  const lines = [];
  const show = (s) => (s.length > 70 ? s.slice(0, 67) + "…" : s).replace(/\n/g, "\\n");
  lines.push(`file: ${report.fileRows} rows, ${report.encoding}, cells separated by ${report.delimiter}`);
  const toReviewed = report.applied.filter((a) => a.now.status === "reviewed").length;
  lines.push(`taken: ${report.applied.length} rows (${toReviewed} now reviewed)`);
  lines.push(`unchanged: ${report.unchanged + report.keptReviewed}; not in the file, left as they are: ${report.notInFile}`);
  if (report.editedNotMarked.length) lines.push(`edited but not marked reviewed, kept as drafts: ${report.editedNotMarked.length}`);
  if (report.draftsCleared) lines.push(`drafts cleared by the reviewer: ${report.draftsCleared}`);
  if (report.changedReviewed.length) lines.push(`reviewed rows whose text changed: ${report.changedReviewed.length}`, ...report.changedReviewed.slice(0, 5).map((c) => `  ${c.id} "${show(c.english)}": "${show(c.was)}" -> "${show(c.now)}"`));
  if (report.sameAsEnglish) lines.push(`taken with a translation equal to the English: ${report.sameAsEnglish}`);
  if (report.numbersDiffer.length) lines.push(`taken, but the numbers differ from the English: ${report.numbersDiffer.length}`, ...report.numbersDiffer.slice(0, 5).map((c) => `  ${c.id} "${show(c.english)}" -> "${show(c.translation)}"`));
  if (report.englishEdited.length) lines.push(`english cell differs from the app's text (ignored, the id decides): ${report.englishEdited.length}`, ...report.englishEdited.slice(0, 3).map((c) => `  line ${c.line} ${c.id}: "${show(c.inFile)}"`));
  if (report.questionsWithoutNote) lines.push(`questions without a note saying why: ${report.questionsWithoutNote}`);
  if (report.datesSetToToday) lines.push(`review dates that could not be read, set to the day of the import: ${report.datesSetToToday}`);
  const unknown = Object.entries(report.unknownColumns);
  if (unknown.length) lines.push(`columns the tool does not know, not read: ${unknown.map(([name, n]) => `${name} (${n} cells)`).join(", ")}`);
  if (report.unclosedQuote) lines.push("the file ends inside a quoted cell: its last row may be cut off");
  if (report.wrongLanguage) lines.push(`${report.wrongLanguage} rows belong to the other language's file: is this the ${rowsLib.LANG_NAMES[lang]} file?`);
  lines.push(`NOT taken: ${report.refused.length} rows`);
  for (const r of report.refused.slice(0, 40)) lines.push(`  line ${r.line} ${r.id || "(no id)"} "${show(r.english)}": ${r.reason}`);
  if (report.refused.length > 40) lines.push(`  … and ${report.refused.length - 40} more (all are in the file of rows not taken)`);
  return lines;
}

module.exports = { importFile, refusedFile, describe, readStatus, readDate, cleanText, looseEnglish };

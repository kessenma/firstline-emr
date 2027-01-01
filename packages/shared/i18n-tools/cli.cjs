#!/usr/bin/env node
// packages/shared/i18n-tools/cli.cjs
//
// The translation tool (docs/features/languages/contract.md → The tool). Plain Node, no
// build step:
//
//   node packages/shared/i18n-tools/cli.cjs extract
//   node packages/shared/i18n-tools/cli.cjs export ar --only patient,safety --out ~/Desktop/firstline-ar.csv
//   node packages/shared/i18n-tools/cli.cjs import ar ~/Downloads/firstline-ar.csv --reviewer "A. B."
//   node packages/shared/i18n-tools/cli.cjs status [--write] [--strict]
//   node packages/shared/i18n-tools/cli.cjs check
//
// The parts: sources.cjs (finds the English texts), tables.cjs (reads the patient tables),
// classify.cjs (audience and safety), glossary.cjs, rows.cjs (the review rows and the
// catalogs), returned.cjs (takes a returned file in), checks.cjs, csv.cjs, repo.cjs.
"use strict";
const fs = require("fs");
const path = require("path");
const repo = require("./repo.cjs");
const rowsLib = require("./rows.cjs");
const returned = require("./returned.cjs");
const { checkAll } = require("./checks.cjs");
const { formatCallsCommand } = require("./formatCalls.cjs");

const HELP = `Translation tool. Commands:

  extract                 Read the code again: write the list of English texts, add rows for
                          new texts to both review files, move rows whose text is gone aside,
                          write the catalogs and the status file. Run it after a merge of main.
    --dry-run             Say what would change, write nothing.
    --take-table-texts    Also put what the patient tables say today into empty rows, as
                          unread drafts (status machine). Off unless asked for.

  export <ar|de> --out <file>
                          Write a review file to send to a native speaker.
    --only <list>         Rows to put in: patient, safety, clinical, admin, it (comma separated).
                          The first file to send: --only patient,safety
    --status <list>       Only rows in these states: new, machine, reviewed, question.

  import <ar|de> <file>   Take a returned file in. Rows are found by id; rows that cannot be
                          taken are listed and written to <file>.not-imported.csv.
    --reviewer <name>     The name for rows marked reviewed that carry none.
    --date <YYYY-MM-DD>   The day of the review, for rows that carry no readable date.
    --dry-run             Report only, write nothing.

  status                  Counts per language and audience, draft or not, what the marker
                          left for a hand mark, and whether the list of texts is up to date.
    --write               Write review/status.json.
    --strict              Exit with 1 when the list of texts is out of date.

  check                   Refuse what must not ship: a message that does not parse, values
                          that differ from the English, a translated never-translate term,
                          catalogs that are not what the review files give.

  format-calls            Count the places on screens that write a date, time or number
                          without the helpers (the format guard, README D21).
    --write               Pin today's counts (lower them after a fix).

  --root <dir>            Work on another checkout (default: the one this file is in).
`;

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) rest.push(a);
    else if (["--dry-run", "--write", "--strict", "--help", "--take-table-texts"].includes(a)) flags[a.slice(2)] = true;
    else flags[a.slice(2)] = argv[++i];
  }
  return { flags, rest };
}
const list = (value) => (value ? String(value).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean) : []);
const n = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const out = (line = "") => process.stdout.write(line + "\n");
const expand = (p) => path.resolve(String(p).replace(/^~(?=\/|$)/, process.env.HOME || "~"));

function needLang(lang) {
  if (!rowsLib.LANGS.includes(lang)) {
    out(`Say which language: ${rowsLib.LANGS.join(" or ")}.`);
    process.exit(2);
  }
  return lang;
}

/** Near duplicates: the same words, different case, spacing or punctuation. */
function nearDuplicates(entries) {
  const groups = new Map();
  for (const e of entries) {
    if (e.skip) continue;
    const key = e.message.toLowerCase().replace(/[^\p{L}\p{N}{}]+/gu, " ").trim() + "\u241f" + (e.context || "");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e.message);
  }
  const many = [...groups.values()].filter((g) => g.length > 1);
  return { groups: many.length, texts: many.reduce((sum, g) => sum + g.length, 0), extra: many.reduce((sum, g) => sum + g.length - 1, 0), examples: many.slice(0, 5) };
}

function printSourceCounts(collected, entries) {
  const c = collected.counts;
  out(`marker: web ${n(c.web.marks)} marks in ${n(c.web.filesWithMarks)} of ${n(c.web.files)} files; phone ${n(c.phone.marks)} in ${n(c.phone.filesWithMarks)} of ${n(c.phone.files)}`);
  out(`hand marks: ${n(c.handMarks)}; patient tables: ${n(c.tables.texts)} English texts in ${c.tables.files} files (${c.tables.unread} values not read)`);
  const web = collected.perApp.web;
  const phone = collected.perApp.phone;
  const both = [...web].filter((k) => phone.has(k)).length;
  out(`distinct English texts: ${n(entries.length)} (web ${n(web.size)}, phone ${n(phone.size)}, in both ${n(both)})`);
  const near = nearDuplicates(entries);
  out(`near duplicates (same words, other case or punctuation): ${n(near.groups)} groups, ${n(near.texts)} texts, ${n(near.extra)} rows more than needed`);
  const status = rowsLib.statusOf(entries, {});
  const s = status.source;
  out(`to translate: ${n(s.toTranslate)} (nothing to translate in ${s.nothingToTranslate}); patient ${n(s.audience.patient)}, clinical ${n(s.audience.clinical)}, admin ${n(s.audience.admin)}, it ${n(s.audience.it)}; safety ${n(s.safety)}`);
  const first = entries.filter((e) => !e.skip && (e.safety || e.audience === "patient"));
  out(`first file (patient or safety): ${n(first.length)} texts, ${n(first.reduce((sum, e) => sum + e.message.split(/\s+/).filter(Boolean).length, 0))} words`);
}

function printLanguages(status) {
  for (const lang of rowsLib.LANGS) {
    const l = status.languages[lang];
    out(`${lang}: ${n(l.rows)} rows; new ${n(l.all.new)}, machine ${n(l.all.machine)}, reviewed ${n(l.all.reviewed)}, question ${n(l.all.question)}; draft: ${l.draft ? "yes" : "no"} (${n(l.unreadPatientOrSafety)} patient or safety rows not reviewed)`);
    for (const a of ["patient", "clinical", "admin", "it"]) {
      const c = l.audience[a];
      out(`  ${a.padEnd(8)} new ${String(c.new).padStart(5)}  machine ${String(c.machine).padStart(5)}  reviewed ${String(c.reviewed).padStart(5)}  question ${String(c.question).padStart(4)}`);
    }
    out(`  ${"safety".padEnd(8)} new ${String(l.safety.new).padStart(5)}  machine ${String(l.safety.machine).padStart(5)}  reviewed ${String(l.safety.reviewed).padStart(5)}  question ${String(l.safety.question).padStart(4)}`);
  }
}

const commands = {
  extract({ flags, root }) {
    const result = repo.extract(root, { dryRun: !!flags["dry-run"], takeTableTexts: !!flags["take-table-texts"] });
    printSourceCounts(result.collected, result.entries);
    const b = result.before;
    out(`against the list before: ${b.added.length} texts added, ${b.removed.length} gone, ${b.changed.length} classed differently, ${b.moved} only moved`);
    for (const lang of rowsLib.LANGS) {
      const s = result.stats[lang];
      out(`${lang}: ${n(s.rows)} rows; ${s.added} added, ${s.fromTables} filled from the patient tables, ${s.left} left (${s.setAside} set aside with their translation), ${s.restored} came back, ${s.previousFilled} got a previous translation`);
    }
    out(flags["dry-run"] ? "dry run: nothing written" : result.written.length ? `written: ${result.written.join(", ")}` : "nothing to write: every file was up to date");
    return 0;
  },

  export({ flags, rest, root }) {
    const lang = needLang(rest[0]);
    if (!flags.out) {
      out("Say where to write the file: --out <file>  (for example --out ~/Desktop/firstline-" + lang + ".csv). Do not write it into the repository.");
      return 2;
    }
    const only = list(flags.only);
    const bad = only.filter((x) => !["patient", "clinical", "admin", "it", "safety"].includes(x));
    const statuses = list(flags.status);
    const badStatus = statuses.filter((x) => !rowsLib.STATUSES.includes(x));
    if (bad.length || badStatus.length) {
      out(`Not understood: ${[...bad, ...badStatus].join(", ")}. --only takes patient, safety, clinical, admin, it; --status takes ${rowsLib.STATUSES.join(", ")}.`);
      return 2;
    }
    const result = repo.exportRows(root, lang, { only, statuses });
    const file = expand(flags.out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, result.text);
    out(`${file}: ${n(result.rows)} of ${n(result.of)} ${rowsLib.LANG_NAMES[lang]} rows, ${n(result.words)} English words`);
    out(`Send it with packages/shared/src/i18n/review/README.md (how to review). Take it back in with: import ${lang} <file>`);
    return 0;
  },

  import({ flags, rest, root }) {
    const lang = needLang(rest[0]);
    if (!rest[1]) {
      out("Say which file: import " + lang + " <file>");
      return 2;
    }
    const file = expand(rest[1]);
    if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) {
      out("--date takes YYYY-MM-DD");
      return 2;
    }
    let result;
    try {
      result = repo.importReturned(root, lang, fs.readFileSync(file), { reviewer: flags.reviewer, today: flags.date, dryRun: !!flags["dry-run"] });
    } catch (err) {
      if (err.code === "NOT_UNICODE" || err.code === "NO_COLUMN") {
        out(`${file}: ${err.message}`);
        return 1;
      }
      throw err;
    }
    for (const line of returned.describe(result.report, lang)) out(line);
    if (result.report.refused.length) {
      const refusedPath = file.replace(/\.csv$/i, "") + ".not-imported.csv";
      if (!flags["dry-run"]) fs.writeFileSync(refusedPath, returned.refusedFile(result.report));
      out(`rows not taken${flags["dry-run"] ? " would be" : ""} written to ${refusedPath}: fix them there or in the sheet, then import again`);
    }
    out(flags["dry-run"] ? "dry run: nothing written" : result.written.length ? `written: ${result.written.join(", ")}` : "nothing changed in the repository");
    return result.report.refused.length ? 1 : 0;
  },

  status({ flags, root }) {
    const fresh = repo.freshness(root);
    const state = fresh.state;
    printSourceCounts(fresh.collected, fresh.entries);
    const rowsByLang = {};
    for (const lang of rowsLib.LANGS) rowsByLang[lang] = state.review[lang].rows;
    const status = rowsLib.statusOf(state.entries, rowsByLang);
    printLanguages(status);
    const left = {};
    for (const l of fresh.collected.leftovers) {
      const area = l.file.split("/").slice(0, l.file.startsWith("apps/mobile") ? 5 : 4).join("/");
      left[area] = (left[area] || 0) + 1;
    }
    const areas = Object.entries(left).sort((a, b) => b[1] - a[1]);
    out(`left for a hand mark: ${n(fresh.collected.leftovers.length)} places in ${areas.length} areas; most: ${areas.slice(0, 8).map(([a, c]) => `${a} ${c}`).join(", ")}`);
    const why = {};
    for (const l of fresh.collected.leftovers) why[l.why] = (why[l.why] || 0) + 1;
    out(`  by reason: ${Object.entries(why).sort((a, b) => b[1] - a[1]).map(([w, c]) => `${w} ${c}`).join("; ")}`);
    if (fresh.stale) {
      out(`OUT OF DATE: the code holds ${fresh.added.length} texts that are not in the list, ${fresh.removed.length} of the list are gone, ${fresh.changed.length} are classed differently. Run: node packages/shared/i18n-tools/cli.cjs extract`);
      for (const e of fresh.added.slice(0, 5)) out(`  new: ${JSON.stringify(e.message.slice(0, 70))} (${e.refs[0]})`);
      for (const e of fresh.removed.slice(0, 5)) out(`  gone: ${JSON.stringify(e.message.slice(0, 70))}`);
    } else out(`the list of texts is up to date with the code (${fresh.moved} texts only moved to another line or file)`);
    if (flags.write) {
      const text = rowsLib.serializeStatus(status);
      out(repo.write(root, repo.files.status, text) ? `written: ${repo.files.status}` : `${repo.files.status} was up to date`);
    }
    return fresh.stale && flags.strict ? 1 : 0;
  },

  check({ root }) {
    const result = checkAll(root);
    for (const r of result.reports) {
      out(`report: ${r.title}: ${n(r.count)}`);
      for (const example of r.examples) out(`    ${example}`);
    }
    if (result.errors.length) {
      out(`check FAILED: ${result.errors.length} problems`);
      for (const e of result.errors.slice(0, 60)) out(`  ${e}`);
      if (result.errors.length > 60) out(`  … and ${result.errors.length - 60} more`);
      return 1;
    }
    out(`check passed: ${n(result.state.entries.length)} English texts, ${rowsLib.LANGS.map((l) => `${l} ${n(result.state.review[l].rows.length)} rows`).join(", ")}`);
    return 0;
  },

  "format-calls"({ flags, root }) {
    return formatCallsCommand(root, flags.write ? ["--write"] : []);
  },

  mark() {
    out("mark --write is Phase 8 (writing the marks into the source files). It is not built.");
    return 2;
  },
};

function main(argv) {
  const { flags, rest } = parseArgs(argv);
  const command = rest.shift();
  if (!command || flags.help || !commands[command]) {
    out(HELP);
    return command && commands[command] ? 0 : command ? 2 : 0;
  }
  const root = flags.root ? expand(flags.root) : repo.DEFAULT_ROOT;
  return commands[command]({ flags, rest, root });
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { main, nearDuplicates };

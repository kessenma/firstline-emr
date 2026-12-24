// packages/shared/i18n-tools/formatCalls.cjs
//
// The format guard (docs/features/languages README D21, Kyle's Q2 and Q12: "I just want to
// setup some tests to make sure this works and doesn't break"): finds the places on screens
// that write a date, a time or a number themselves instead of through the helpers
// (clinicalDate, clinicalDateOr, displayNumber, the web and phone date helpers), so they skip
// the person's formats.
//
// What counts as writing it yourself, per line of a component, page, hook or helper:
//   .toLocaleDateString(  .toLocaleTimeString(  .toLocaleString(  Intl.DateTimeFormat
//   Intl.NumberFormat  date-fns format(  .toFixed(
// A line that also calls a helper (clinicalDate…, displayNumber, shownNumber) is not counted.
//
// The web and phone guards pin today's count per file (formatCalls.known.json next to each)
// and fail when a file gains one, or a new file has one. Lowering a count is welcome: the
// test says so and the pin is lowered with `node packages/shared/i18n-tools/cli.cjs
// format-calls --write`.
//
// What it cannot see: a formatter under another name, a number joined into a string with
// `${n}`, a date drawn from a stored string as it is. Not every call is a clinical value
// either: many are log times on admin pages, which may stay as they are.
"use strict";
const fs = require("fs");
const path = require("path");

const CALL = /\.toLocale(?:Date|Time)?String\(|\bIntl\.(?:DateTimeFormat|NumberFormat)\b|\bformat\(\s*(?:new Date|parseISO|date|d\b)|\.toFixed\(/g;
const HELPER = /\bclinicalDate(?:Or)?\(|\bdisplayNumber\(|\bshownNumber\(|\bformatNumber\(|\bclinicalNumber\(/;
const SKIP_DIRS = new Set(["node_modules", "__tests__", ".next", "debug", "testing", "__mocks__"]);

/** Where each app's screens live, relative to the repo. */
const AREAS = {
  web: { roots: ["apps/web/components", "apps/web/app", "apps/web/hooks"], skip: ["apps/web/app/api/"] },
  mobile: { roots: ["apps/mobile/src"], skip: [] },
};

function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out);
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.(test|spec|db\.test)\.|\.d\.ts$/.test(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
}

/** { "apps/web/components/x.tsx": 3, ... } for one area. */
function countFormatCalls(repo, area) {
  const conf = AREAS[area];
  if (!conf) throw new Error(`unknown area ${area}`);
  const files = [];
  for (const r of conf.roots) walk(path.join(repo, r), files);
  const counts = {};
  for (const file of files.sort()) {
    const rel = path.relative(repo, file).split(path.sep).join("/");
    if (conf.skip.some((s) => rel.startsWith(s))) continue;
    let n = 0;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*")) continue;
      if (HELPER.test(line)) continue;
      const hits = line.match(CALL);
      if (hits) n += hits.length;
    }
    if (n > 0) counts[rel] = n;
  }
  return counts;
}

/** Files that gained calls, and files whose count went down. */
function compareFormatCalls(known, now) {
  const grew = [];
  const fell = [];
  for (const [file, n] of Object.entries(now)) {
    const was = known[file] || 0;
    if (n > was) grew.push(`${file}: ${was} -> ${n}`);
  }
  for (const [file, was] of Object.entries(known)) {
    const n = now[file] || 0;
    if (n < was) fell.push(`${file}: ${was} -> ${n}`);
  }
  return { grew, fell };
}

function knownPath(repo, area) {
  return path.join(repo, area === "web" ? "apps/web/lib/i18n" : "apps/mobile/src/i18n/__tests__", "formatCalls.known.json");
}

/** `cli.cjs format-calls [--write]`: prints the counts; --write pins them. */
function formatCallsCommand(repo, args) {
  for (const area of Object.keys(AREAS)) {
    const now = countFormatCalls(repo, area);
    const total = Object.values(now).reduce((a, b) => a + b, 0);
    console.log(`${area}: ${total} calls in ${Object.keys(now).length} files`);
    if (args.includes("--write")) {
      fs.writeFileSync(knownPath(repo, area), JSON.stringify(now, null, 2) + "\n");
      console.log(`  wrote ${path.relative(repo, knownPath(repo, area))}`);
    }
  }
  return 0;
}

module.exports = { AREAS, countFormatCalls, compareFormatCalls, formatCallsCommand, knownPath };

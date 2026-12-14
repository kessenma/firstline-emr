// scripts/phone-codes/build.ts
//
// Builds the phone's offline ICD-10-CM lists (OpenEMR plan, Q42 and Q93) from the server's own
// copy, so every code on the phone is a code the server has, with the same title:
//
//   source   apps/web/data/codes/icd10cm-<edition>.tsv.gz  (CODE_LISTS.icd10cm, all 74,879 codes)
//   picks    survey-prefixes.tsv   prefixes common in US office and emergency visits, with their
//                                  number of mentions (count-survey-codes.ts)
//            humanitarian.txt      categories common in humanitarian settings (by hand)
//            codes used in the demo data (apps/web/scripts/seed-demo.ts and
//            scripts/openemr-test/size/gen-patients.ts)
//   output   apps/mobile/src/data/icd10cmCommon.ts   the default list: survey prefixes with at
//                                                    least COMMON_MIN_MENTIONS mentions
//            apps/mobile/src/data/icd10cmExtra.ts    what the larger list adds (Q93): survey
//                                                    prefixes with at least EXTRA_MIN_MENTIONS
//
// Both files ship in the app; an organization setting picks which list phones search (common,
// or common + extra). Every valid code under a picked prefix goes in, except injury and
// poisoning codes (S, T) for later encounters and sequelae: of those only the initial encounter
// (7th character A) is kept.
//
//   bun scripts/phone-codes/build.ts            write both outputs
//   bun scripts/phone-codes/build.ts --check    exit 1 if either output is out of date

import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { bundledPath, readCodeFile } from "../../apps/web/lib/codes/load";
import { CODE_LISTS } from "../../apps/web/lib/codes/systems";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, "..", "..");
const OUT_COMMON = path.join(ROOT, "apps/mobile/src/data/icd10cmCommon.ts");
const OUT_EXTRA = path.join(ROOT, "apps/mobile/src/data/icd10cmExtra.ts");
const DEMO_FILES = ["apps/web/scripts/seed-demo.ts", "scripts/openemr-test/size/gen-patients.ts"];

/** Survey mentions a prefix needs for the default list (3,922 codes for FY2027). */
export const COMMON_MIN_MENTIONS = 20;
/** Survey mentions a prefix needs for the larger list (Q93: "about 6,000"). */
export const EXTRA_MIN_MENTIONS = 10;

/** Injury/poisoning codes with a 7th character: keep the initial encounter only. */
export function keepCode(code: string): boolean {
  const bare = code.replace(".", "");
  if ((bare[0] === "S" || bare[0] === "T") && bare.length === 7) return bare[6] === "A";
  return true;
}

/** Lines of survey-prefixes.tsv / humanitarian.txt: prefix and optional count (`#` comments). */
export function readPrefixLines(file: string): { prefix: string; count: number | null }[] {
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((l) => l.split("#")[0].trim().split(/\s+/))
    .filter((cols) => !!cols[0])
    .map((cols) => ({ prefix: cols[0], count: cols[1] ? Number(cols[1]) : null }));
}

/** Prefixes of a file; with `minCount`, only those counted at least that often. */
export function readPrefixes(file: string, minCount?: number): string[] {
  return readPrefixLines(file)
    .filter((l) => minCount === undefined || (l.count !== null && l.count >= minCount))
    .map((l) => l.prefix);
}

export function under(prefix: string, sortedCodes: readonly string[]): string[] {
  // A category (I10, A00) takes itself and everything below it; a dotted prefix the codes
  // starting with it.
  const dotted = prefix.includes(".");
  return sortedCodes.filter((c) =>
    dotted ? c.startsWith(prefix) : c === prefix || c.startsWith(prefix + "."),
  );
}

function demoCodes(): string[] {
  const found = new Set<string>();
  for (const rel of DEMO_FILES) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const m of text.matchAll(/"([A-Z][0-9][0-9A-Z]\.[0-9A-Z]{1,4})"/g)) found.add(m[1]);
  }
  return [...found].sort();
}

function escapeLine(s: string): string {
  return JSON.stringify(s).replace(/'/g, "\\'").slice(1, -1);
}

const SOURCE_NOTICE = [
  "// Source: National Center for Health Statistics (NCHS), Centers for Disease Control and",
  "// Prevention (CDC), with the Centers for Medicare & Medicaid Services (CMS). The material is",
  "// available at no charge from the CDC website: https://www.cdc.gov/nchs/icd/icd-10-cm/files.html.",
  "// Use of this material does not imply endorsement by CDC, NCHS, CMS, HHS or the US Government.",
];

export interface BuildResult {
  common: { text: string; count: number };
  extra: { text: string; count: number };
  picks: Record<string, number>;
  total: number;
}

export function build(): BuildResult {
  const list = CODE_LISTS.icd10cm;
  const parsed = readCodeFile(bundledPath(list));
  const titles = new Map(parsed.concepts.map((c) => [c.code, c.display]));
  const sorted = [...titles.keys()].sort();

  const chosen = new Set<string>();
  const picks: Record<string, number> = {};
  const addPrefixes = (label: string, prefixes: string[]) => {
    let added = 0;
    for (const p of prefixes) {
      const codes = under(p, sorted).filter(keepCode);
      if (codes.length === 0) throw new Error(`${label}: no ICD-10-CM code under ${p}`);
      for (const c of codes) if (!chosen.has(c)) (chosen.add(c), added++);
    }
    picks[label] = added;
  };
  const surveyFile = path.join(HERE, "survey-prefixes.tsv");
  addPrefixes("survey", readPrefixes(surveyFile, COMMON_MIN_MENTIONS));
  addPrefixes("humanitarian", readPrefixes(path.join(HERE, "humanitarian.txt")));
  const demo = demoCodes().filter((c) => titles.has(c));
  addPrefixes("demo", demo);
  const common = [...chosen].sort();

  addPrefixes("extra", readPrefixes(surveyFile, EXTRA_MIN_MENTIONS));
  const commonSet = new Set(common);
  const extra = [...chosen].filter((c) => !commonSet.has(c)).sort();

  const lines = (codes: string[]) => codes.map((c) => `  '${escapeLine(`${c}\t${titles.get(c)}`)}',`);
  const commonText = [
    "// apps/mobile/src/data/icd10cmCommon.ts",
    "// GENERATED by scripts/phone-codes/build.ts: don't edit by hand; see scripts/phone-codes/README.md.",
    "//",
    `// ${common.length} common ICD-10-CM codes (of ${titles.size}), fiscal year ${list.edition}, for searching`,
    "// problem codes on the phone without a connection (Q42). One `CODE<TAB>title` per entry, titles",
    `// exactly as in apps/web/data/codes/${list.bundledFile}.`,
    "//",
    ...SOURCE_NOTICE,
    "",
    `export const ICD10CM_COMMON_EDITION = '${list.edition}';`,
    "",
    "export const ICD10CM_COMMON: readonly string[] = [",
    ...lines(common),
    "];",
    "",
  ].join("\n");
  const extraText = [
    "// apps/mobile/src/data/icd10cmExtra.ts",
    "// GENERATED by scripts/phone-codes/build.ts: don't edit by hand; see scripts/phone-codes/README.md.",
    "//",
    `// ${extra.length} more ICD-10-CM codes (fiscal year ${list.edition}) that the larger offline list adds to`,
    `// icd10cmCommon.ts (${common.length + extra.length} codes together). Phones search them when the`,
    "// organization picks the larger list (Q93). Same format and source as icd10cmCommon.ts.",
    "//",
    ...SOURCE_NOTICE,
    "",
    `export const ICD10CM_EXTRA_EDITION = '${list.edition}';`,
    "",
    "export const ICD10CM_EXTRA: readonly string[] = [",
    ...lines(extra),
    "];",
    "",
  ].join("\n");
  return {
    common: { text: commonText, count: common.length },
    extra: { text: extraText, count: extra.length },
    picks,
    total: titles.size,
  };
}

function sizes(text: string): string {
  const payload = text.split("\n").filter((l) => l.startsWith("  '")).join("\n");
  const gz = gzipSync(Buffer.from(payload), { level: 9 }).length;
  return (
    `file ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB, list ${(Buffer.byteLength(payload) / 1024).toFixed(0)} KB, ` +
    `${(gz / 1024).toFixed(0)} KB gzipped`
  );
}

if (import.meta.main) {
  const { common, extra, picks } = build();
  console.log(
    `common: ${common.count} codes (survey ${picks.survey}, humanitarian ${picks.humanitarian}, ` +
      `demo ${picks.demo} new); ${sizes(common.text)}`,
  );
  console.log(`extra: ${extra.count} codes (${common.count + extra.count} in the larger list); ${sizes(extra.text)}`);
  const outputs: [string, string][] = [
    [OUT_COMMON, common.text],
    [OUT_EXTRA, extra.text],
  ];
  if (process.argv.includes("--check")) {
    let stale = false;
    for (const [out, text] of outputs) {
      const current = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
      if (current !== text) {
        console.error(`${path.relative(ROOT, out)} is out of date: run bun scripts/phone-codes/build.ts`);
        stale = true;
      } else {
        console.log(`${path.relative(ROOT, out)} is up to date`);
      }
    }
    if (stale) process.exit(1);
  } else {
    for (const [out, text] of outputs) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, text);
      console.log(`wrote ${path.relative(ROOT, out)}`);
    }
  }
}

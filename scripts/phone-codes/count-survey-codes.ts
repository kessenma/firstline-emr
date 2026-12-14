// scripts/phone-codes/count-survey-codes.ts
//
// Step 1 of the phone's offline ICD-10-CM list (OpenEMR plan, Q42): which diagnosis codes are
// common. Counts the diagnoses recorded in two public CDC/NCHS surveys of US visits:
//
//   NAMCS 2019          visits to office-based doctors (primary care and specialists)
//   NHAMCS 2022 (ED)    visits to hospital emergency departments (injuries, infections)
//
// Each visit lists up to five diagnoses, coded in ICD-10-CM and cut to four characters
// ("E119" = E11.9, "I10-" = I10). This counts every mention (unweighted), turns each into a
// dotted prefix and writes the prefixes mentioned at least MIN_MENTIONS times to
// survey-prefixes.tsv. Only these aggregate counts are kept; nothing about a visit.
//
//   bun scripts/phone-codes/count-survey-codes.ts [--dir <download dir>]
//
// Downloads the two zips into --dir (default: $TMPDIR/phone-codes) unless they are there, and
// checks their sha256. Field positions come from the surveys' Stata dictionaries
// (namdict2019.dct, eddict2022.dct; listed in README.md).

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);
/**
 * Prefixes mentioned at least this often are written out. The phone's default list takes those
 * with COMMON_MIN_MENTIONS or more, the larger list (Q93) all of them (build.ts).
 */
export const MIN_MENTIONS = 10;

interface Survey {
  name: string;
  url: string;
  sha256: string;
  /** 1-based inclusive column ranges of DIAG1..DIAG5 in the fixed-width file. */
  diag: [number, number][];
}

const SURVEYS: Survey[] = [
  {
    name: "NAMCS 2019",
    url: "https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Datasets/NAMCS/namcs2019.zip",
    sha256: "2c0a3ea0ce1e50564b1b43f2aace9cf31e026b41d274b3222920ec6e14df7397",
    diag: [[95, 98], [101, 104], [107, 110], [113, 116], [119, 122]],
  },
  {
    name: "NHAMCS 2022 emergency department",
    url: "https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Datasets/NHAMCS/ed2022.zip",
    sha256: "a513693ed05b98bf94d2ff48b50de85afe48dd63cd7d43fb0930f914b18a9f25",
    diag: [[122, 125], [126, 129], [130, 133], [134, 137], [138, 141]],
  },
];

/** "E119" → "E11.9", "I10-" → "I10"; blanks (-9), "ZZZ…" (no diagnosis) and junk → null. */
export function surveyPrefix(raw: string): string | null {
  const v = raw.trim().toUpperCase();
  if (!/^[A-Z][0-9A-Z]{2}[0-9A-Z-]?$/.test(v) || v.startsWith("ZZZ")) return null;
  if (v.length === 3 || v[3] === "-") return v.slice(0, 3);
  return `${v.slice(0, 3)}.${v[3]}`;
}

async function fetchZip(s: Survey, dir: string): Promise<string> {
  const file = path.join(dir, path.basename(s.url));
  if (!fs.existsSync(file)) {
    console.log(`Downloading ${s.url}`);
    const res = await fetch(s.url);
    if (!res.ok) throw new Error(`${s.url}: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const sum = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  if (sum !== s.sha256) throw new Error(`${file}: sha256 ${sum}, expected ${s.sha256}`);
  return file;
}

function unzipText(zip: string): string {
  const out = Bun.spawnSync(["unzip", "-p", zip]);
  if (out.exitCode !== 0) throw new Error(`unzip ${zip} failed: ${out.stderr.toString()}`);
  return out.stdout.toString("latin1");
}

async function main() {
  const args = process.argv.slice(2);
  const dirArg = args.indexOf("--dir");
  const dir = dirArg >= 0 ? args[dirArg + 1] : path.join(os.tmpdir(), "phone-codes");
  fs.mkdirSync(dir, { recursive: true });

  const counts = new Map<string, number>();
  for (const s of SURVEYS) {
    const text = unzipText(await fetchZip(s, dir));
    let visits = 0;
    for (const line of text.split(/\r?\n/)) {
      if (line.length < s.diag[s.diag.length - 1][1]) continue;
      visits++;
      for (const [a, b] of s.diag) {
        const p = surveyPrefix(line.slice(a - 1, b));
        if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
      }
    }
    console.log(`${s.name}: ${visits} visits`);
  }

  const kept = [...counts.entries()]
    .filter(([, n]) => n >= MIN_MENTIONS)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const header = [
    "# Diagnosis code prefixes mentioned at least " + MIN_MENTIONS + " times in NAMCS 2019 and",
    "# NHAMCS 2022 (emergency department), CDC/NCHS public-use files. Written by",
    "# count-survey-codes.ts; aggregate counts only. Columns: prefix TAB mentions.",
  ];
  const out = path.join(HERE, "survey-prefixes.tsv");
  fs.writeFileSync(out, [...header, ...kept.map(([p, n]) => `${p}\t${n}`)].join("\n") + "\n");
  console.log(`${counts.size} prefixes seen, ${kept.length} kept → ${path.relative(process.cwd(), out)}`);
}

if (import.meta.main) {
  await main();
}

// scripts/load-codes.ts
//
// Loads a code list into code_concepts (OpenEMR plan, D16). Never deletes a code.
//
//   bun scripts/load-codes.ts <list>                  load the bundled copy (data/codes/), updating
//                                                      changed names and adding new codes
//   bun scripts/load-codes.ts <list> <file>           load an official file (unzip downloads first):
//                                                      icd10cm  icd10cm-order-<year>.txt (what
//                                                               OpenEMR loads), icd10cm-codes-<year>.txt
//                                                      loinc    Loinc.csv or LoincTableCore.csv
//                                                               (every ACTIVE term without a
//                                                               third-party copyright)
//                                                      rxnorm   rrf/RXNCONSO.RRF from the Current
//                                                               Prescribable Content (or the full
//                                                               release: only SAB=RXNORM is read)
//                                                      or a bundled .tsv / .gz copy of that list.
//   bun scripts/load-codes.ts --startup               every bundled list, adding only codes that are
//                                                      missing; run by the migrate service after the
//                                                      migration gate. A failure is printed but exits
//                                                      0: a code list must not block a deploy.
//   bun scripts/load-codes.ts <list> <file> --write-bundle <out.tsv.gz> [--source-url <url>]
//                                                      rebuild the bundled copy (no database). For
//                                                      loinc this keeps the LOINC_SUBSET codes.
//   bun scripts/load-codes.ts loinc --lookup <fhir base url> --write-bundle <out.tsv.gz>
//                                                      rebuild the LOINC subset from a FHIR
//                                                      terminology server instead of Loinc.csv
//
// Reads DATABASE_URL from the environment, or the monorepo-root .env like check-migrations.ts.
// Relative imports only: the migrate image has no tsconfig paths.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { Pool } from "pg";
import { config } from "dotenv";
import { CODE_LISTS, type CodeList, type CodeListName } from "../lib/codes/systems";
import { toBundleTsv, type ParsedCodeFile, type ParsedConcept } from "../lib/codes/parse";
import { bundledPath, loadConcepts, readCodeFile, type LoadMode } from "../lib/codes/load";
import {
  LOINC_NOTICE,
  LOINC_SUBSET,
  lookupLoincCodes,
  parseLoincCsv,
  type FetchLike,
} from "../lib/codes/loinc";
import { RXNORM_NOTICE, RXNORM_TERM_TYPES, type RxnormParsed } from "../lib/codes/rxnorm";

const rootEnv = path.resolve(process.cwd(), "../..", ".env");
if (fs.existsSync(rootEnv)) config({ path: rootEnv, quiet: true });

const USAGE = `Usage:
  bun scripts/load-codes.ts <list> [file]
  bun scripts/load-codes.ts --startup
  bun scripts/load-codes.ts <list> <file> --write-bundle <out.tsv.gz> [--source-url <url>]
  bun scripts/load-codes.ts loinc --lookup <fhir base url> --write-bundle <out.tsv.gz>
Lists: ${Object.keys(CODE_LISTS).join(", ")}`;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}

function newPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return new Pool({ connectionString: url, max: 2 });
}

function checkParsed(file: string, parsed: ParsedCodeFile) {
  if (parsed.badLines.length > 0) {
    throw new Error(
      `${path.basename(file)}: unreadable lines (first: ${parsed.badLines.join(", ")}); nothing loaded`,
    );
  }
  if (parsed.concepts.length === 0) throw new Error(`${path.basename(file)}: no codes found`);
}

async function load(pool: Pool, list: CodeList, file: string, mode: LoadMode) {
  const started = Date.now();
  const parsed = readCodeFile(file, list.name);
  checkParsed(file, parsed);
  const result = await loadConcepts(pool, list.system, parsed.concepts, mode);
  console.log(
    `[load-codes] ${list.name} from ${path.basename(file)} (${parsed.format}, ${mode}): ` +
      `${result.total} codes, ${result.inserted} added, ${result.updated} updated, ` +
      `${result.unchanged} unchanged` +
      (parsed.skippedHeaders ? `, ${parsed.skippedHeaders} headers skipped` : "") +
      ` in ${Date.now() - started} ms`,
  );
}

function sha256(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Wraps text at 96 columns for the `#` header lines. */
function wrap(text: string, width = 96): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function icd10Header(list: CodeList, file: string, sourceUrl?: string): string[] {
  return [
    `ICD-10-CM FY${list.edition} code titles: the codes valid for coding, with their long titles`,
    "unchanged (the rows of icd10cm-codes-" + list.edition + ".txt). Columns: code (dotted) TAB title.",
    "Source: National Center for Health Statistics (NCHS), CDC, and CMS, US Department of Health",
    "and Human Services. Available at no charge from https://www.cdc.gov/nchs/icd/icd-10-cm/files.html",
    ...(sourceUrl ? [`Downloaded from ${sourceUrl}`] : []),
    `Built from ${path.basename(file)} (sha256 ${sha256(file)}).`,
    "Use of this material does not imply endorsement by CDC, NCHS, CMS, HHS or the US Government of",
    "Firstline EMR or any product, service or organization using it.",
  ];
}

function loincHeader(list: CodeList, from: string[]): string[] {
  return [
    `LOINC ${list.edition}: a subset of ${LOINC_SUBSET.length} terms (vital signs and common laboratory`,
    "tests), each with its LOINC long common name (LONG_COMMON_NAME) unchanged. Columns: LOINC code",
    "TAB long common name. All terms ACTIVE, none with third-party copyright content.",
    ...from,
    ...wrap(LOINC_NOTICE),
    "Full licence: https://loinc.org/license (see data/codes/README.md).",
  ];
}

function rxnormHeader(list: CodeList, file: string, parsed: RxnormParsed, sourceUrl?: string) {
  const counts = Object.entries(parsed.byTermType)
    .map(([tty, n]) => `${tty} ${n}`)
    .join(", ");
  return [
    `RxNorm ${list.edition} Current Prescribable Content: RxNorm's own names (SAB=RXNORM), one per`,
    `RxCUI, of term types ${RXNORM_TERM_TYPES.join(", ")} (${counts}), unchanged.`,
    "Columns: RxCUI TAB name. Public domain; this subset needs no UMLS licence.",
    ...(sourceUrl ? [`Downloaded from ${sourceUrl}`] : []),
    `Built from ${path.basename(file)} (sha256 ${sha256(file)}).`,
    ...wrap(RXNORM_NOTICE),
    "This copy is the release named above and may not reflect the most current data from NLM.",
  ];
}

function writeGz(out: string, concepts: ParsedConcept[], header: string[], what: string) {
  const gz = gzipSync(Buffer.from(toBundleTsv(concepts, header), "utf8"), { level: 9 });
  fs.writeFileSync(out, gz);
  console.log(`[load-codes] wrote ${out}: ${concepts.length} codes (${what}), ${gz.length} bytes`);
}

function writeBundle(list: CodeList, file: string, out: string, sourceUrl?: string) {
  if (list.name === "loinc") {
    const buf = fs.readFileSync(file);
    const text = (/\.gz$/i.test(file) ? gunzipSync(buf) : buf).toString("utf8");
    const parsed = parseLoincCsv(text, { codes: LOINC_SUBSET.map((c) => c.code) });
    const from = [
      `Built from ${path.basename(file)} (sha256 ${sha256(file)}).`,
      ...(sourceUrl ? [`Downloaded from ${sourceUrl}`] : []),
    ];
    writeGz(out, parsed.concepts, loincHeader(list, from), "loinc-csv subset");
    return;
  }
  const parsed = readCodeFile(file, list.name);
  checkParsed(file, parsed);
  const header =
    list.name === "rxnorm"
      ? rxnormHeader(list, file, parsed as RxnormParsed, sourceUrl)
      : icd10Header(list, file, sourceUrl);
  writeGz(out, parsed.concepts, header, `${parsed.format}, ${parsed.skippedHeaders} headers skipped`);
}

async function writeLoincFromLookup(list: CodeList, baseUrl: string, out: string) {
  const started = Date.now();
  const { concepts, versions } = await lookupLoincCodes(
    baseUrl,
    LOINC_SUBSET.map((c) => c.code),
    fetch as unknown as FetchLike,
  );
  if (versions.length !== 1 || versions[0] !== list.edition) {
    throw new Error(
      `${baseUrl} answered LOINC version ${versions.join(", ")}, expected ${list.edition}; ` +
        "update `edition` in lib/codes/systems.ts first",
    );
  }
  const from = [
    `Names looked up with CodeSystem/$lookup on ${baseUrl}`,
    `(LOINC ${versions[0]}, ${new Date().toISOString().slice(0, 10)}).`,
  ];
  writeGz(out, concepts, loincHeader(list, from), `FHIR lookup in ${Date.now() - started} ms`);
}

async function main() {
  const args = process.argv.slice(2);
  const out = flag(args, "--write-bundle");
  const sourceUrl = flag(args, "--source-url");
  const lookup = flag(args, "--lookup");
  const startup = args.includes("--startup");

  if (startup) {
    let pool: Pool | null = null;
    let failed = 0;
    try {
      pool = newPool();
      for (const list of Object.values(CODE_LISTS)) {
        try {
          await load(pool, list, bundledPath(list), "missing-only");
        } catch (err) {
          // One list failing doesn't stop the others; an admin can rerun this by hand.
          failed++;
          console.error(
            `[load-codes] ${list.name}: start-up load failed, continuing: ` +
              `${err instanceof Error ? err.message : err}`,
          );
        }
      }
    } catch (err) {
      // Search still works with whatever rows exist.
      console.error(
        `[load-codes] start-up load failed, continuing: ${err instanceof Error ? err.message : err}`,
      );
    } finally {
      await pool?.end();
    }
    if (failed > 0) console.error(`[load-codes] ${failed} list(s) not loaded; search uses what exists`);
    return;
  }

  const [name, file] = args;
  const list = name ? CODE_LISTS[name as CodeListName] : undefined;
  if (!list) {
    console.error(USAGE);
    process.exit(2);
  }

  if (out) {
    if (lookup && list.name === "loinc") {
      await writeLoincFromLookup(list, lookup, out);
      return;
    }
    if (!file || lookup) {
      console.error(USAGE);
      process.exit(2);
    }
    writeBundle(list, file, out, sourceUrl);
    return;
  }

  const pool = newPool();
  try {
    await load(pool, list, file ?? bundledPath(list), "upsert");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[load-codes] ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});

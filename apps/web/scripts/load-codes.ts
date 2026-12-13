// scripts/load-codes.ts
//
// Loads a code list into code_concepts (OpenEMR plan, D16). Never deletes a code.
//
//   bun scripts/load-codes.ts icd10cm                 load the bundled copy (data/codes/), updating
//                                                      changed titles and adding new codes
//   bun scripts/load-codes.ts icd10cm <file>          load a CMS/CDC file: icd10cm-order-<year>.txt
//                                                      (what OpenEMR loads), icd10cm-codes-<year>.txt,
//                                                      or a .tsv / .gz copy. Unzip the download first.
//   bun scripts/load-codes.ts --startup               every bundled list, adding only codes that are
//                                                      missing; run by the migrate service after the
//                                                      migration gate. A failure is printed but exits
//                                                      0: a code list must not block a deploy.
//   bun scripts/load-codes.ts icd10cm <file> --write-bundle <out.tsv.gz> [--source-url <url>]
//                                                      rebuild the bundled copy (no database)
//
// Reads DATABASE_URL from the environment, or the monorepo-root .env like check-migrations.ts.
// Relative imports only: the migrate image has no tsconfig paths.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { Pool } from "pg";
import { config } from "dotenv";
import { CODE_LISTS, type CodeList } from "../lib/codes/systems";
import { toBundleTsv } from "../lib/codes/parse";
import { bundledPath, loadConcepts, readCodeFile, type LoadMode } from "../lib/codes/load";

const rootEnv = path.resolve(process.cwd(), "../..", ".env");
if (fs.existsSync(rootEnv)) config({ path: rootEnv, quiet: true });

const USAGE = `Usage:
  bun scripts/load-codes.ts <list> [file]
  bun scripts/load-codes.ts --startup
  bun scripts/load-codes.ts <list> <file> --write-bundle <out.tsv.gz> [--source-url <url>]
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

async function load(pool: Pool, list: CodeList, file: string, mode: LoadMode) {
  const started = Date.now();
  const parsed = readCodeFile(file);
  if (parsed.badLines.length > 0) {
    throw new Error(
      `${path.basename(file)}: unreadable lines (first: ${parsed.badLines.join(", ")}); nothing loaded`,
    );
  }
  if (parsed.concepts.length === 0) throw new Error(`${path.basename(file)}: no codes found`);
  const result = await loadConcepts(pool, list.system, parsed.concepts, mode);
  console.log(
    `[load-codes] ${list.name} from ${path.basename(file)} (${parsed.format}, ${mode}): ` +
      `${result.total} codes, ${result.inserted} added, ${result.updated} updated, ` +
      `${result.unchanged} unchanged` +
      (parsed.skippedHeaders ? `, ${parsed.skippedHeaders} headers skipped` : "") +
      ` in ${Date.now() - started} ms`,
  );
}

function writeBundle(list: CodeList, file: string, out: string, sourceUrl?: string) {
  const parsed = readCodeFile(file);
  if (parsed.badLines.length > 0) {
    throw new Error(`${path.basename(file)}: unreadable lines (first: ${parsed.badLines.join(", ")})`);
  }
  const sha = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  const header = [
    `ICD-10-CM FY${list.edition} code titles: the codes valid for coding, with their long titles`,
    "unchanged (the rows of icd10cm-codes-" + list.edition + ".txt). Columns: code (dotted) TAB title.",
    "Source: National Center for Health Statistics (NCHS), CDC, and CMS, US Department of Health",
    "and Human Services. Available at no charge from https://www.cdc.gov/nchs/icd/icd-10-cm/files.html",
    ...(sourceUrl ? [`Downloaded from ${sourceUrl}`] : []),
    `Built from ${path.basename(file)} (sha256 ${sha}).`,
    "Use of this material does not imply endorsement by CDC, NCHS, CMS, HHS or the US Government of",
    "Firstline EMR or any product, service or organization using it.",
  ];
  const gz = gzipSync(Buffer.from(toBundleTsv(parsed.concepts, header), "utf8"), { level: 9 });
  fs.writeFileSync(out, gz);
  console.log(
    `[load-codes] wrote ${out}: ${parsed.concepts.length} codes (${parsed.format}, ` +
      `${parsed.skippedHeaders} headers skipped), ${gz.length} bytes`,
  );
}

async function main() {
  const args = process.argv.slice(2);
  const out = flag(args, "--write-bundle");
  const sourceUrl = flag(args, "--source-url");
  const startup = args.includes("--startup");

  if (startup) {
    let pool: Pool | null = null;
    try {
      pool = newPool();
      for (const list of Object.values(CODE_LISTS)) {
        await load(pool, list, bundledPath(list), "missing-only");
      }
    } catch (err) {
      // Search still works with whatever rows exist; an admin can rerun this by hand.
      console.error(
        `[load-codes] start-up load failed, continuing: ${err instanceof Error ? err.message : err}`,
      );
    } finally {
      await pool?.end();
    }
    return;
  }

  const [name, file] = args;
  const list = name ? CODE_LISTS[name] : undefined;
  if (!list) {
    console.error(USAGE);
    process.exit(2);
  }

  if (out) {
    if (!file) {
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

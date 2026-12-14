// lib/codes/load.ts
//
// Loads a parsed code list into `code_concepts`. Never deletes: a code a note or problem uses
// keeps its row even after the government retires it.
//
//   mode "upsert"        adds new codes and updates changed displays (a by-hand load)
//   mode "missing-only"  adds new codes and leaves existing rows alone (the start-up load of the
//                        bundled copy, so it can't undo a newer edition loaded by hand)
//
// Relative imports only (see systems.ts): the migrate image runs this without tsconfig paths.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { looksLikeBundle, parseBundleTsv } from "./bundle";
import { looksLikeLoincCsv, normalizeLoincCode, parseLoincCsv } from "./loinc";
import { parseCodeFile, type ParsedCodeFile, type ParsedConcept } from "./parse";
import { looksLikeRxnconso, normalizeRxcui, parseRxnconso } from "./rxnorm";
import type { CodeList, CodeListName } from "./systems";

export interface PoolLike {
  connect: () => Promise<ClientLike>;
}

export interface ClientLike {
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number | null }>;
  release: () => void;
}

export type LoadMode = "upsert" | "missing-only";

export interface LoadResult {
  total: number;
  inserted: number;
  updated: number;
  unchanged: number;
}

const BATCH = 5000;

/**
 * Reads a code file of one list, gunzipping when it ends in .gz. Zip archives must be unpacked
 * first. ICD-10-CM (the default, as before): CMS/CDC text files or a bundle. LOINC: Loinc.csv,
 * LoincTableCore.csv or a bundle. RxNorm: RXNCONSO.RRF or a bundle.
 */
export function readCodeFile(file: string, list: CodeListName = "icd10cm"): ParsedCodeFile {
  if (/\.zip$/i.test(file)) {
    throw new Error("Unzip the download first and pass the file inside");
  }
  const buf = fs.readFileSync(file);
  const text = (/\.gz$/i.test(file) ? gunzipSync(buf) : buf).toString("utf8");
  return parseCodeText(text, list);
}

export function parseCodeText(text: string, list: CodeListName): ParsedCodeFile {
  switch (list) {
    case "icd10cm":
      return parseCodeFile(text);
    case "loinc":
      if (looksLikeLoincCsv(text)) return parseLoincCsv(text);
      if (looksLikeBundle(text)) return parseBundleTsv(text, normalizeLoincCode);
      throw new Error("Not a LOINC file: pass Loinc.csv, LoincTableCore.csv or a bundled .tsv(.gz)");
    case "rxnorm":
      if (looksLikeRxnconso(text)) return parseRxnconso(text);
      if (looksLikeBundle(text)) return parseBundleTsv(text, normalizeRxcui);
      throw new Error("Not an RxNorm file: pass rrf/RXNCONSO.RRF or a bundled .tsv(.gz)");
  }
}

/** apps/web/data/codes/<file>, found from this file's location (works in the migrate image). */
export function bundledPath(list: CodeList): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "data", "codes", list.bundledFile);
}

export async function loadConcepts(
  pool: PoolLike,
  system: string,
  concepts: ParsedConcept[],
  mode: LoadMode,
): Promise<LoadResult> {
  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  try {
    await client.query("BEGIN");
    for (let i = 0; i < concepts.length; i += BATCH) {
      const batch = concepts.slice(i, i + BATCH);
      const conflict =
        mode === "upsert"
          ? `DO UPDATE SET display = EXCLUDED.display, updated_at = now()
               WHERE code_concepts.display IS DISTINCT FROM EXCLUDED.display`
          : "DO NOTHING";
      const { rows } = await client.query(
        `INSERT INTO code_concepts (system, code, display)
           SELECT $1, c.code, c.display
             FROM unnest($2::text[], $3::text[]) AS c(code, display)
         ON CONFLICT (system, code) ${conflict}
         RETURNING (xmax = 0) AS inserted`,
        [system, batch.map((c) => c.code), batch.map((c) => c.display)],
      );
      for (const row of rows as Array<{ inserted: boolean }>) {
        if (row.inserted) inserted++;
        else updated++;
      }
    }
    await client.query("COMMIT");
    // Fresh planner statistics: right after a big first load the planner would otherwise guess
    // (searches went from ~1 ms to seconds on a fresh database until autovacuum caught up).
    if (inserted > 0) await client.query("ANALYZE code_concepts");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return {
    total: concepts.length,
    inserted,
    updated,
    unchanged: concepts.length - inserted - updated,
  };
}

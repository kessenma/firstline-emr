// apps/web/lib/demo/poolTable.ts
//
// Copies the demo's patient pool (lib/demo/pool/telehealth.json, surgical.json) into the
// demo_patient_pool table (db/schema/demoPatientPool.ts), which "Add demo patients" draws from
// (lib/demo/addPatients.ts). Idempotent: it writes only when the table does not hold exactly the
// files' cases at the files' `version`, so a deploy that changes a file is picked up at the next
// reset or the next tap, whichever comes first. Called only on a demo (the reset, the add route):
// an organization's server never gets a row.
//
// What a person types goes to `text` (one key per language), the test labels to `labels`, and
// everything else of the case to `facts`. Nothing here, or in anything that reads the table for a
// visitor, sends `labels` anywhere (addPatients.ts selects the other columns only).

import { sql } from "drizzle-orm";
import { SURGICAL_POOL, TELEHEALTH_POOL, type PoolFile, type PoolKind } from "./pool/pool";

export interface PoolTableRow {
  caseKey: string;
  kind: PoolKind;
  text: Record<string, unknown>;
  facts: Record<string, unknown>;
  labels: Record<string, unknown>;
  dataVersion: number;
}

export const POOL_FILES: Readonly<Record<PoolKind, PoolFile>> = { telehealth: TELEHEALTH_POOL, surgical: SURGICAL_POOL };

/** The rows the table should hold for one file. */
export function poolTableRows(doc: PoolFile): PoolTableRow[] {
  return doc.patients.map((p) => {
    const { id, text, labels, ...facts } = p as unknown as Record<string, unknown> & { id: string };
    return {
      caseKey: id,
      kind: doc.pool,
      text: text as Record<string, unknown>,
      facts,
      labels: labels as Record<string, unknown>,
      dataVersion: doc.version,
    };
  });
}

/** What the table holds per kind, as read by `poolState`. */
export interface PoolKindState {
  kind: string;
  rows: number;
  minVersion: number;
  maxVersion: number;
}

/** True when the table already holds exactly this file's cases at its version. */
export function poolIsCurrent(doc: PoolFile, state: readonly PoolKindState[]): boolean {
  const s = state.find((x) => x.kind === doc.pool);
  return !!s && s.rows === doc.patients.length && s.minVersion === doc.version && s.maxVersion === doc.version;
}

type Exec = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/**
 * Make the table hold the files' cases. Answers which kinds were (re)written; an empty list when
 * everything was current already (one small query, no write).
 */
export async function syncDemoPatientPool(db: Exec, files: Readonly<Record<PoolKind, PoolFile>> = POOL_FILES): Promise<PoolKind[]> {
  const state = rowsOf<PoolKindState>(
    await db.execute(sql`
      select kind, count(*)::int as "rows", min(data_version)::int as "minVersion", max(data_version)::int as "maxVersion"
        from demo_patient_pool group by kind`),
  );
  const written: PoolKind[] = [];
  for (const doc of Object.values(files)) {
    if (poolIsCurrent(doc, state)) continue;
    const rows = poolTableRows(doc);
    // One statement for the whole file: the case text as JSON, unpacked by Postgres.
    const payload = JSON.stringify(rows);
    await db.execute(sql`
      insert into demo_patient_pool (case_key, kind, text, facts, labels, data_version, updated_at)
      select r."caseKey", r.kind, r.text, r.facts, r.labels, r."dataVersion", now()
        from jsonb_to_recordset(${payload}::jsonb)
             as r("caseKey" varchar, kind varchar, text jsonb, facts jsonb, labels jsonb, "dataVersion" int)
      on conflict (case_key) do update
         set kind = excluded.kind, text = excluded.text, facts = excluded.facts,
             labels = excluded.labels, data_version = excluded.data_version, updated_at = now()`);
    // A case the file no longer has leaves the pool (draws of it stay: they only say "taken").
    const keys = JSON.stringify(rows.map((r) => r.caseKey));
    await db.execute(sql`
      delete from demo_patient_pool
       where kind = ${doc.pool}
         and case_key not in (select jsonb_array_elements_text(${keys}::jsonb))`);
    written.push(doc.pool);
  }
  return written;
}

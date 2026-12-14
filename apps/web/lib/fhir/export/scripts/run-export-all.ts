// lib/fhir/export/scripts/run-export-all.ts
//
// Drives the export-all step in a loop until it is done, the way the job runner does, then
// checks every file against the database: one file per resource type with lines, line counts
// equal to what the database holds, NDJSON that parses, nothing Telegram-related.
//
//   cd apps/web && bun lib/fhir/export/scripts/run-export-all.ts [--small] [--out <dir>]
//
// Needs DATABASE_URL and OBJECT_STORAGE_* (a scratch database and bucket only). `--small` reads
// 5 rows per batch with a zero budget, so every batch is its own step and the cursor, parts and
// joining are exercised. Exits non-zero on any mismatch.

import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { FhirJob } from "@/db/schema/dataExchange";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { DEFAULT_STEP_BUDGET_MS, type StepFunction } from "../../jobs/types";
import { readNdjson } from "../../bundle";
import { createExportAllStep, exportAllStep, storageServiceAdapter } from "../exportAll";
import { databaseSources } from "../sources";

const EXPECTED_SQL = sql`
  select
    1 as "Organization",
    (select count(*) from missions)::int as "Location",
    (select count(*) from users where authorized = true)::int as "Practitioner",
    (select count(*) from patients)::int as "Patient",
    ((select count(*) from patient_list_items where kind = 'problem')
      + (select count(*) from patients where coalesce(trim(diagnosis), '') <> ''
           or coalesce(trim(regexp_replace(icd10, '[,;\\n]', '', 'g')), '') <> '')
      + (select count(*) from patients where coalesce(trim(chief_complaint), '') <> ''))::int as "Condition",
    (select count(*) from patient_list_items where kind = 'allergy')::int as "AllergyIntolerance",
    ((select count(*) from patient_list_items where kind = 'medication')
      + (select coalesce(sum(json_array_length(medications)), 0) from med_orders)
      -- an order's item rows; an order without rows yet exports its JSON lines (load.ts)
      + (select coalesce(sum(case when exists (select 1 from rx_order_items i where i.rx_order_id = r.id)
           then (select count(*) from rx_order_items i where i.rx_order_id = r.id)
           else json_array_length(r.prescriptions) end), 0) from rx_orders r))::int as "MedicationRequest",
    (select count(*) from patient_list_items where kind = 'surgery')::int as "Procedure",
    (select count(*) from patient_list_items where kind = 'family_history')::int as "FamilyMemberHistory",
    (select count(*) from patient_encounters)::int as "Encounter",
    ((select coalesce(sum((coalesce(trim(smoke_count), '') <> '')::int + (coalesce(trim(drink_count), '') <> '')::int
      + (coalesce(trim(other_drugs), '') <> '')::int), 0) from patients)
      + (select count(*) from patient_observations)
      -- one BMI per visit (not removed) with a height and a weight it can convert (as bmiForVisit
      -- does with the latest of each; equal unless a later one has an unknown unit)
      + (select count(*) from patient_encounters e where e.status <> 'entered_in_error'
           and exists (select 1 from patient_observations o where o.encounter_id = e.id
             and o.code = '8302-2' and o.status <> 'entered_in_error' and o.value_num > 0
             and o.unit in ('cm', 'm', '[in_i]'))
           and exists (select 1 from patient_observations o where o.encounter_id = e.id
             and o.code = '29463-7' and o.status <> 'entered_in_error' and o.value_num > 0
             and o.unit in ('kg', 'g', '[lb_av]'))))::int as "Observation",
    (select count(*) from notes where draft = false)::int as "DocumentReference",
    (select count(distinct patient_id) from patient_care_team where removed_at is null)::int as "CareTeam"
`;

async function main() {
  const small = process.argv.includes("--small");
  const storage = await storageServiceAdapter();
  const step: StepFunction = small
    ? (createExportAllStep({ sources: databaseSources(), storage, batchSize: 5 }) as StepFunction)
    : exportAllStep;
  const budgetMs = small ? 0 : DEFAULT_STEP_BUDGET_MS;

  const job = { id: randomUUID(), kind: "export_all", status: "running", cursor: null } as unknown as FhirJob;
  let steps = 0;
  let result;
  const started = Date.now();
  do {
    result = await step(job, { budgetMs, now: () => new Date(), serverUrl: getServerBaseUrl() });
    job.cursor = result.cursor;
    steps++;
    if (steps > 10_000) throw new Error("too many steps");
  } while (!result.done);
  console.log(`export-all (${small ? "small batches, zero budget" : `budget ${budgetMs} ms`}): ${steps} step(s), ${Date.now() - started} ms`);

  const expectedRow = (await db.execute(EXPECTED_SQL)).rows[0] as Record<string, number>;
  const expected = Object.fromEntries(Object.entries(expectedRow).filter(([, n]) => Number(n) > 0));
  const telegram = (
    await db.execute(sql`select telegram_chat_id as v from patients where telegram_chat_id is not null
      union select telegram_access_hash from patients where telegram_access_hash is not null`)
  ).rows.map((r) => String((r as { v: string }).v));

  const files = result.report?.files ?? [];
  let failures = 0;
  const seen = new Set<string>();
  console.log("type".padEnd(22), "file lines", "db rows", "ok");
  for (const f of files) {
    seen.add(f.resourceType);
    const text = await storage.get(f.key);
    const parsed = readNdjson(text ?? "");
    const lines = (text ?? "").split("\n").filter(Boolean).length;
    const ids = new Set(parsed.resources.map((r) => r.id));
    const leak = telegram.some((v) => text?.includes(v)) || /telegram/i.test(text ?? "");
    const ok =
      lines === f.lines &&
      parsed.issues.length === 0 &&
      parsed.resources.length === lines &&
      ids.size === lines &&
      parsed.resources.every((r) => r.resourceType === f.resourceType) &&
      Number(expected[f.resourceType] ?? 0) === lines &&
      !leak;
    if (!ok) failures++;
    console.log(f.resourceType.padEnd(22), String(lines).padStart(10), String(expected[f.resourceType] ?? 0).padStart(7), ok ? "yes" : `NO${leak ? " (telegram)" : ""}`);
  }
  for (const type of Object.keys(expected)) {
    if (!seen.has(type)) {
      failures++;
      console.log(type.padEnd(22), "   no file", String(expected[type]).padStart(7), "NO");
    }
  }
  console.log(`files: ${files.length}; mismatches: ${failures}; notes: ${JSON.stringify(result.report?.notes)}`);
  const outAt = process.argv.indexOf("--out");
  if (outAt > 0 && process.argv[outAt + 1]) {
    const dir = resolve(process.argv[outAt + 1]);
    mkdirSync(dir, { recursive: true });
    for (const f of files) writeFileSync(join(dir, `${f.resourceType}.ndjson`), (await storage.get(f.key)) ?? "");
    console.log(`copies written to ${dir}`);
  }
  for (const f of files) await storage.remove(f.key);
  if (failures) throw new Error(`${failures} mismatch(es)`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);

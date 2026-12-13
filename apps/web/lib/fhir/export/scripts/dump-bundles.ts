// lib/fhir/export/scripts/dump-bundles.ts
//
// Writes FHIR Bundles for an external validator (scripts/fhir-validate/validate.sh):
//
//   cd apps/web && bun lib/fhir/export/scripts/dump-bundles.ts <output dir> [patient id …]
//
// With no ids: one Bundle per patient in the database (DATABASE_URL; scratch databases only),
// plus `fixture-chart.json` from the made-up test chart. Never run against a real server's data
// and never commit the output.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { loadPatientExportData } from "../load";
import { buildPatientBundle, countBundle } from "../patientBundle";
import { FIXTURE_CTX, chartFixture } from "../__fixtures__/chart";

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error("Usage: bun lib/fhir/export/scripts/dump-bundles.ts <output dir> [patient id …]");
  const dir = resolve(outDir);
  mkdirSync(dir, { recursive: true });
  const ctx = { serverUrl: getServerBaseUrl(), now: () => new Date() };

  writeFileSync(
    join(dir, "fixture-chart.json"),
    JSON.stringify(buildPatientBundle(chartFixture, FIXTURE_CTX), null, 2) + "\n",
  );

  let ids = process.argv.slice(3);
  if (ids.length === 0) {
    ids = (await db.select({ id: patients.id }).from(patients).orderBy(asc(patients.mrn))).map((r) => r.id);
  }
  for (const id of ids) {
    const data = await loadPatientExportData(id);
    if (!data) {
      console.log(`${id}: not found`);
      continue;
    }
    const bundle = buildPatientBundle(data, ctx);
    const mrn = String(data.patient.mrn ?? id).padStart(6, "0");
    writeFileSync(join(dir, `patient-${mrn}.json`), JSON.stringify(bundle, null, 2) + "\n");
    console.log(`patient-${mrn}.json`, JSON.stringify(countBundle(bundle)));
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);

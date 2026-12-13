// lib/fhir/scripts/dump-fixtures.ts
//
// Writes the mappers' output for the made-up fixtures as FHIR JSON files, for an external
// validator (P0-D):
//
//   cd apps/web && bun lib/fhir/scripts/dump-fixtures.ts <output dir>
//
// Files: Patient.json, Patient-empty.json, Organization.json, Location.json, Practitioner.json,
// Bundle.json (a collection of all of them).

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildFixtureOutputs } from "./fixtureOutputs";

const outDir = process.argv[2];
if (!outDir) {
  console.error("Usage: bun lib/fhir/scripts/dump-fixtures.ts <output dir>");
  process.exit(1);
}

const dir = resolve(outDir);
mkdirSync(dir, { recursive: true });
const out = buildFixtureOutputs();
const files: Record<string, unknown> = {
  "Patient.json": out.patient,
  "Patient-empty.json": out.patientEmpty,
  "Organization.json": out.organization,
  "Location.json": out.location,
  "Practitioner.json": out.practitioner,
  "Bundle.json": out.bundle,
};
for (const [name, resource] of Object.entries(files)) {
  writeFileSync(join(dir, name), JSON.stringify(resource, null, 2) + "\n");
  console.log(join(dir, name));
}

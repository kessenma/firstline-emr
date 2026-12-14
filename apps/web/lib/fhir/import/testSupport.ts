// lib/fhir/import/testSupport.ts
//
// Helpers for the import tests only (never imported by app code): a tiny zip writer, the
// fixture folders as text, and a made-up one-patient Bundle.

import { deflateRawSync } from "node:zlib";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip of the given files (deflate unless `store`), enough for the parser's tests. */
export function makeZip(
  files: Array<{ name: string; data: string | Buffer; store?: boolean }>,
): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const raw =
      typeof f.data === "string" ? Buffer.from(f.data, "utf8") : f.data;
    const method = f.store ? 0 : 8;
    const body = method === 8 ? deflateRawSync(raw) : raw;
    const name = Buffer.from(f.name, "utf8");
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

export const FIXTURE_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "__fixtures__",
);
export const FIXTURE_FOLDERS = ["openemr-8.6.0", "openemr-7.0.x"] as const;
export type FixtureFolder = (typeof FIXTURE_FOLDERS)[number];

/** The fixture folder's files (NDJSON and manifest.json), name → text. */
export function fixtureFiles(
  folder: FixtureFolder,
): Array<{ name: string; data: string }> {
  const dir = join(FIXTURE_ROOT, folder);
  return readdirSync(dir)
    .filter((n) => n.endsWith(".ndjson") || n === "manifest.json")
    .sort()
    .map((name) => ({ name, data: readFileSync(join(dir, name), "utf8") }));
}

/** All NDJSON lines of a fixture folder as one NDJSON text. */
export function fixtureNdjson(folder: FixtureFolder): string {
  return fixtureFiles(folder)
    .filter((f) => f.name.endsWith(".ndjson"))
    .map((f) => (f.data.endsWith("\n") ? f.data : f.data + "\n"))
    .join("");
}

/** Expected counts per fixture folder (fixture README + manifest). */
export const FIXTURE_EXPECT: Record<
  FixtureFolder,
  {
    patients: number;
    items: number;
    byType: Record<string, number>;
    /** Visits (Encounter) and vitals (Observation, one per measured value), Phase 4. */
    visits: number;
    observations: number;
    /** Observation lines skipped, by reason (no value, panel, BMI/average BP, BP parts). */
    observationsSkipped: Record<string, number>;
    notTaken: Record<string, number>;
  }
> = {
  "openemr-8.6.0": {
    patients: 10,
    items: 33,
    byType: { Condition: 20, AllergyIntolerance: 11, Procedure: 2 },
    // 2 readings × (pulse, temperature, height, weight, blood pressure as one reading).
    visits: 2,
    observations: 10,
    observationsSkipped: { no_value: 16, panel: 2, computed: 4 },
    notTaken: { Organization: 1 },
  },
  "openemr-7.0.x": {
    patients: 10,
    // 9 of its 20 problems carry no code and no text at all (V8): skipped as "no name or code".
    items: 44,
    byType: {
      Condition: 11,
      AllergyIntolerance: 11,
      MedicationRequest: 20,
      Procedure: 2,
    },
    // Its vitals name no visit; systolic and diastolic also come alone (skipped as bp_part).
    visits: 2,
    observations: 10,
    observationsSkipped: { no_value: 20, panel: 2, computed: 2, bp_part: 4 },
    notTaken: { Organization: 1 },
  },
};

/** Names in the fixtures, to prove no report string carries patient content. */
export const FIXTURE_PATIENT_WORDS = [
  "Haddad",
  "Rahimi",
  "Kovalenko",
  "Okafor",
  "Nasser",
  "Shevchuk",
  "Idris",
  "Sayed",
  "Petrenko",
  "Aziz",
  "Amira",
  "Penicillin",
  "hypertension",
  "Amlodipine",
  "FLT-0001",
  "Testville",
];

/** A made-up one-patient Bundle with codes from systems Firstline doesn't load. */
export function unknownCodesBundle(patientId = "p-unknown-1") {
  return {
    resourceType: "Bundle",
    type: "collection",
    entry: [
      {
        resource: {
          resourceType: "Patient",
          id: patientId,
          name: [{ use: "official", family: "Testperson", given: ["Una"] }],
          gender: "unknown",
          birthDate: "1971",
          extension: [
            {
              url: "http://hl7.org/fhir/us/core/StructureDefinition/us-core-sex",
              valueCoding: {
                system: "DataAbsentReason",
                code: "unknown",
                display: "Unknown",
              },
            },
          ],
        },
      },
      {
        resource: {
          resourceType: "Condition",
          id: "c-unknown-1",
          subject: { reference: `Patient/${patientId}` },
          code: {
            coding: [
              {
                system: "http://example.org/fhir/CodeSystem/local-problems",
                code: "LP-77",
                display: "Local problem seventy-seven",
              },
            ],
          },
          recorder: { reference: "Practitioner/dr-1", display: "Dr. Made Up" },
        },
      },
      {
        resource: {
          resourceType: "Condition",
          id: "c-unknown-2",
          subject: { reference: `Patient/${patientId}` },
          code: {
            coding: [
              {
                system: "http://snomed.info/sct",
                code: "38341003",
                display: "Hypertensive disorder",
              },
            ],
          },
        },
      },
      {
        resource: {
          resourceType: "AllergyIntolerance",
          id: "a-unknown-1",
          patient: { reference: `Patient/${patientId}` },
          code: {
            coding: [
              {
                system: "urn:oid:1.2.3.4.5",
                code: "X1",
                display: "Made-up allergen",
              },
            ],
          },
          reaction: [{ manifestation: [{ text: "Rash" }], severity: "mild" }],
        },
      },
      {
        resource: {
          resourceType: "MedicationStatement",
          id: "m-unknown-1",
          status: "active",
          subject: { reference: `Patient/${patientId}` },
          medicationCodeableConcept: {
            coding: [
              {
                system: "http://example.org/drugs",
                code: "D-9",
                display: "Made-up drug 9 mg",
              },
            ],
          },
          dosage: [{ text: "once daily" }],
        },
      },
      {
        resource: {
          resourceType: "FamilyMemberHistory",
          id: "f-unknown-1",
          status: "completed",
          patient: { reference: `Patient/${patientId}` },
          relationship: { text: "mother" },
          condition: [
            {
              code: {
                coding: [
                  {
                    system: "http://example.org/fh",
                    code: "F1",
                    display: "Made-up family condition",
                  },
                ],
              },
            },
          ],
        },
      },
      {
        resource: {
          resourceType: "Practitioner",
          id: "dr-1",
          name: [
            { use: "official", family: "Up", given: ["Made"], prefix: ["Dr."] },
          ],
        },
      },
      {
        resource: {
          resourceType: "Immunization",
          id: "i-1",
          patient: { reference: `Patient/${patientId}` },
        },
      },
    ],
  };
}

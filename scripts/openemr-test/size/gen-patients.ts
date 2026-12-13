// Writes a made-up FHIR NDJSON zip (one file per resource type) of N patients with lists, the
// shape an OpenEMR bulk export has, for import size tests. Names come from short made-up lists;
// a fixed seed gives the same file every time.
//
//   bun scripts/openemr-test/size/gen-patients.ts <count> <out.zip> [--seed n]
//
// Per patient on average: 2 problems (half ICD-10 coded), 1.4 allergies (a quarter "no known
// allergies"), 2 medicines, 0.5 surgeries, 0.5 family history rows: about 6.4 list items.

import { writeFileSync } from "node:fs";
import { makeZip } from "../zip";

const count = Number(process.argv[2]);
const outPath = process.argv[3];
if (!Number.isInteger(count) || count < 1 || !outPath) {
  console.error("usage: gen-patients.ts <count> <out.zip> [--seed n]");
  process.exit(2);
}
const seedAt = process.argv.indexOf("--seed");
let state = seedAt > 0 ? Number(process.argv[seedAt + 1]) : 20261213;

/** mulberry32: small deterministic PRNG. */
function rand(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
const pad = (n: number, w: number) => String(n).padStart(w, "0");

const GIVEN_F = ["Amal", "Dana", "Hala", "Iman", "Lena", "Maya", "Nadia", "Rima", "Salma", "Tala", "Yara", "Zina"];
const GIVEN_M = ["Adam", "Bilal", "Fadi", "Hadi", "Karim", "Laith", "Majd", "Nabil", "Omar", "Rami", "Sami", "Tarek"];
const FAMILY = ["Testfeld", "Mockwood", "Samplov", "Fakhoury", "Dummett", "Placeholt", "Trialson", "Examplar", "Notreal", "Madeup"];
const CITIES = ["Testville", "Sampleton", "Mocksburg", "Fakeham"];
const PROBLEMS: Array<[string, string | null]> = [
  ["Essential hypertension", "I10"],
  ["Type 2 diabetes mellitus without complications", "E11.9"],
  ["Asthma, unspecified", "J45.909"],
  ["Low back pain", "M54.50"],
  ["Knee pain for two years", null],
  ["Recurring headaches", null],
  ["Anaemia", null],
  ["Gastro-oesophageal reflux", null],
];
const ALLERGIES = ["Penicillin", "Sulfa drugs", "Peanuts", "Latex", "Ibuprofen", "Shellfish"];
const MEDICINES = ["Amlodipine 5 mg daily", "Metformin 500 mg twice daily", "Salbutamol inhaler as needed",
  "Omeprazole 20 mg daily", "Paracetamol 1 g as needed", "Atorvastatin 20 mg nightly", "Ferrous sulfate 200 mg daily"];
const SURGERIES = ["Appendectomy", "Cholecystectomy", "Right knee arthroscopy", "Caesarean section", "Hernia repair"];
const RELATIONS = ["Mother", "Father", "Sister", "Brother"];

const ORG_ID = "6f3d1c3e-0000-4000-8000-000000000001";
const lines: Record<string, string[]> = {
  Organization: [], Patient: [], Condition: [], AllergyIntolerance: [], MedicationRequest: [], Procedure: [], FamilyMemberHistory: [],
};
const push = (r: { resourceType: string; [field: string]: unknown }) => lines[r.resourceType].push(JSON.stringify(r));

push({ resourceType: "Organization", id: ORG_ID, name: "Size Test Clinic (made-up)", active: true });

const uuid = (kind: number, i: number, j = 0) => `${pad(kind, 8)}-${pad(Math.floor(i / 10000), 4)}-4${pad(i % 1000, 3)}-8${pad(j, 3)}-${pad(i, 12)}`;
const day = (y0: number, y1: number) =>
  `${y0 + Math.floor(rand() * (y1 - y0))}-${pad(1 + Math.floor(rand() * 12), 2)}-${pad(1 + Math.floor(rand() * 28), 2)}`;

let items = 0;
for (let i = 0; i < count; i++) {
  const female = rand() < 0.5;
  const pid = uuid(1, i);
  const ref = { reference: `Patient/${pid}` };
  push({
    resourceType: "Patient",
    id: pid,
    identifier: [{ use: "official", type: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "PT" }] },
      system: "http://terminology.hl7.org/CodeSystem/v2-0203", value: `SZ-${pad(i + 1, 6)}` }],
    name: [{ use: "official", family: pick(FAMILY), given: [female ? pick(GIVEN_F) : pick(GIVEN_M)] }],
    gender: female ? "female" : "male",
    birthDate: day(1940, 2020),
    telecom: [{ system: "phone", value: `+1 555 01${pad(i % 100, 2)}`, use: "home" }],
    address: [{ city: pick(CITIES), postalCode: pad(Math.floor(rand() * 99999), 5) }],
    managingOrganization: { reference: `Organization/${ORG_ID}` },
  });
  let j = 0;
  for (let k = 0; k < 2; k++) {
    const [text, code] = pick(PROBLEMS);
    push({
      resourceType: "Condition",
      id: uuid(2, i, j++),
      subject: ref,
      category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "problem-list-item" }] }],
      clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: rand() < 0.8 ? "active" : "resolved" }] },
      code: code ? { coding: [{ system: "http://hl7.org/fhir/sid/icd-10-cm", code, display: text }], text } : { text },
      onsetDateTime: day(2000, 2026),
    });
    items++;
  }
  if (rand() < 0.25) {
    push({
      resourceType: "AllergyIntolerance",
      id: uuid(3, i, j++),
      patient: ref,
      code: { coding: [{ system: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips", code: "no-known-allergies" }], text: "No known allergies" },
    });
    items++;
  } else {
    const n = rand() < 0.6 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      push({
        resourceType: "AllergyIntolerance",
        id: uuid(3, i, j++),
        patient: ref,
        clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical", code: "active" }] },
        code: { text: pick(ALLERGIES) },
        reaction: [{ manifestation: [{ text: "Rash" }], severity: "mild" }],
      });
      items++;
    }
  }
  for (let k = 0; k < 2; k++) {
    push({
      resourceType: "MedicationRequest",
      id: uuid(4, i, j++),
      subject: ref,
      status: rand() < 0.8 ? "active" : "stopped",
      intent: "plan",
      reportedBoolean: true,
      medicationCodeableConcept: { text: pick(MEDICINES) },
    });
    items++;
  }
  if (rand() < 0.5) {
    push({
      resourceType: "Procedure",
      id: uuid(5, i, j++),
      subject: ref,
      status: "completed",
      code: { text: pick(SURGERIES) },
      performedDateTime: day(1990, 2026),
    });
    items++;
  }
  if (rand() < 0.5) {
    push({
      resourceType: "FamilyMemberHistory",
      id: uuid(6, i, j++),
      patient: ref,
      status: "completed",
      relationship: { text: pick(RELATIONS) },
      condition: [{ code: { text: pick(PROBLEMS)[0] } }],
    });
    items++;
  }
}

const files = Object.entries(lines)
  .filter(([, l]) => l.length)
  .map(([type, l]) => ({ name: `${type}.ndjson`, data: l.join("\n") + "\n" }));
const raw = files.reduce((n, f) => n + Buffer.byteLength(f.data), 0);
const zip = makeZip(files);
writeFileSync(outPath, zip);
console.log(JSON.stringify({
  patients: count,
  items,
  perType: Object.fromEntries(Object.entries(lines).map(([t, l]) => [t, l.length])),
  ndjsonBytes: raw,
  zipBytes: zip.length,
}));

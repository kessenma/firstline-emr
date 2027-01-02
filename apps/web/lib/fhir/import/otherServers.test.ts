// Records shaped like Oracle Health's and OpenMRS's (synthetic, __fixtures__/synthetic-*),
// through the import mapper: record numbers whose standard type isn't the first coding, blood
// pressure parts listed after a vendor code, and OpenMRS vitals filed under `exam` with CIEL codes.
// docs/features/ehr-exchange/research/04-sample-mapping.md
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FhirResource, Observation } from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import { identifierTypeCode } from "../patient";
import { mapResource } from "./mapResource";

const FIXTURES = join(import.meta.dir, "..", "__fixtures__");
const CTX: ImportContext = {
  serverUrl: "https://firstline.example.org",
  now: () => new Date("2026-12-29T12:00:00Z"),
  sourceSystem: "https://ehr.example.org/fhir",
};

function read(folder: string, type: string): FhirResource[] {
  return readFileSync(join(FIXTURES, folder, `${type}.ndjson`), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as FhirResource);
}

function byId(resources: FhirResource[], id: string): FhirResource {
  const hit = resources.find((r) => r.id === id);
  if (!hit) throw new Error(`no ${id}`);
  return hit;
}

describe("identifier type", () => {
  test("the HL7 v2-0203 coding wins over a vendor coding listed first", () => {
    expect(
      identifierTypeCode([
        { system: "https://fhir.cerner.com/x/codeSet/4", code: "10" },
        { system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "MR" },
      ]),
    ).toBe("MR");
  });

  test("without a v2-0203 coding, the first coding's code as before", () => {
    expect(identifierTypeCode([{ code: "PT" }, { code: "MR" }])).toBe("PT");
    expect(identifierTypeCode(undefined)).toBeNull();
    expect(identifierTypeCode([])).toBeNull();
  });
});

describe("Oracle Health shape", () => {
  const patients = read("synthetic-oracle-health", "Patient");
  const observations = read("synthetic-oracle-health", "Observation");

  test("every patient keeps its record number for matching", () => {
    for (const p of patients) {
      const m = mapResource(p, CTX);
      expect(m.kind).toBe("patient");
      if (m.kind !== "patient") continue;
      expect(m.identifiers?.map((i) => i.value)).toEqual([
        (p as { identifier: Array<{ value: string }> }).identifier[0].value,
      ]);
    }
  });

  test("an identifier with only a vendor type is still left out", () => {
    const m = mapResource(byId(patients, "9000001"), CTX);
    if (m.kind !== "patient") throw new Error(m.kind);
    expect(m.identifiers).toHaveLength(1);
  });

  test("blood pressure components keep their LOINC codes, so the chart reads them", () => {
    const m = mapResource(byId(observations, "V-9000101"), CTX);
    if (m.kind !== "observation") throw new Error(m.kind);
    expect(m.observation.code).toBe("85354-9");
    expect(m.observation.components).toEqual([
      { code: "8480-6", value: 122, unit: "mm[Hg]" },
      { code: "8462-4", value: 78, unit: "mm[Hg]" },
    ]);
  });

  test("temperature as before", () => {
    const m = mapResource(byId(observations, "V-9000102"), CTX);
    if (m.kind !== "observation") throw new Error(m.kind);
    expect(m.observation).toMatchObject({ category: "vital_signs", code: "8310-5", valueNum: 37.1, unit: "Cel" });
  });
});

describe("OpenMRS shape", () => {
  const observations = read("synthetic-openmrs", "Observation") as Observation[];
  const id = (n: number) => `a1b2c3d4-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const mapped = (n: number) => mapResource(byId(observations, id(n)), CTX);

  test.each([
    [101, "8310-5", 36.8, "Cel"],
    [102, "8867-4", 84, "/min"],
    [103, "9279-1", 16, "/min"],
    [104, "59408-5", 97, "%"],
    [105, "8302-2", 168, "cm"],
    [106, "29463-7", 64.5, "kg"],
  ] as const)("exam reading %i becomes vital %s", (n, code, value, unit) => {
    const m = mapped(n);
    if (m.kind !== "observation") throw new Error(m.kind);
    expect(m.observation).toMatchObject({
      category: "vital_signs",
      codeSystem: "http://loinc.org",
      code,
      valueNum: value,
      unit,
    });
    expect(m.encounterExternalId).toBe("a1b2c3d4-0000-4000-8000-0000000000e1");
  });

  test("systolic and diastolic alone are skipped like any blood pressure part", () => {
    expect(mapped(107)).toMatchObject({ kind: "skip", reason: "bp_part" });
    expect(mapped(108)).toMatchObject({ kind: "skip", reason: "bp_part" });
  });

  test("an exam finding that isn't a vital isn't taken", () => {
    expect(mapped(109)).toMatchObject({ kind: "not_taken", resourceType: "Observation" });
  });

  test("a lab result as before", () => {
    const m = mapped(110);
    if (m.kind !== "observation") throw new Error(m.kind);
    expect(m.observation).toMatchObject({ category: "laboratory", code: "718-7", valueNum: 12.9 });
  });

  test("word units become UCUM only for the vital they belong to", () => {
    const odd: Observation = {
      ...(byId(observations, id(110)) as Observation),
      id: "odd-unit",
      valueQuantity: { value: 3, unit: "c" },
    };
    const m = mapResource(odd, CTX);
    if (m.kind !== "observation") throw new Error(m.kind);
    expect(m.observation.unit).toBe("c");
  });

  test("the patient and the visit as before", () => {
    expect(mapResource(read("synthetic-openmrs", "Patient")[0], CTX).kind).toBe("patient");
    expect(mapResource(read("synthetic-openmrs", "Encounter")[0], CTX).kind).toBe("encounter");
  });
});

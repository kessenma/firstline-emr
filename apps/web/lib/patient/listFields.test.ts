// apps/web/lib/patient/listFields.test.ts
//
// Every patient list carries the shared list fields and nothing else.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PATIENT_LIST_KEYS } from "@firstline/shared/patient-dashboard";
import { patientListSelect, patientListSelectWithCoordinator } from "./listFields";

const webRoot = join(import.meta.dir, "..", "..");

/** Columns that open only with the chart: never on a list. */
const CHART_ONLY_COLUMNS = [
  "email",
  "phone",
  "dob",
  "telegramAccessHash",
  "diagnosis",
  "diagnosisCat",
  "icd10",
  "pmhx",
  "pshx",
  "famhx",
  "allergies",
  "currentMeds",
  "prevMeds",
  "smokeCount",
  "drinkCount",
  "otherDrugs",
  "occupation",
  "gender",
  "bmi",
  "mrn",
];

const LIST_SOURCES = [
  "app/api/patient/route.ts",
  "app/api/patient/archived/route.ts",
  "app/api/patient/unassigned-specialty/route.ts",
  "app/api/patients/search/route.ts",
  "lib/server/patients.ts",
  "lib/patient/listPage.ts",
];

describe("patient list fields", () => {
  test("the drizzle select is exactly the shared list set", () => {
    expect(Object.keys(patientListSelect).sort()).toEqual([...PATIENT_LIST_KEYS].sort());
  });

  test("the coordinator variant adds only the coordinator", () => {
    const keys = Object.keys(patientListSelectWithCoordinator).filter((k) => k !== "coordinator");
    expect(keys.sort()).toEqual([...PATIENT_LIST_KEYS].sort());
    expect(Object.keys(patientListSelectWithCoordinator)).toContain("coordinator");
  });

  test("no chart-only column is on the list", () => {
    for (const column of CHART_ONLY_COLUMNS) {
      expect(`${column}: ${column in patientListSelect}`).toBe(`${column}: false`);
    }
    expect("telegramChatId" in patientListSelect).toBe(false);
  });

  test("every list source selects through the shared set and names no chart column", () => {
    for (const file of LIST_SOURCES) {
      const source = readFileSync(join(webRoot, file), "utf8");
      const usesShared =
        source.includes("patientListSelect") || source.includes("patientListResponse");
      expect(`${file}: ${usesShared}`).toBe(`${file}: true`);
      expect(`${file} fullFields: ${source.includes("fullFields")}`).toBe(
        `${file} fullFields: false`,
      );
      for (const column of CHART_ONLY_COLUMNS) {
        const named = new RegExp(`patients\\.${column}\\b`).test(source);
        expect(`${file} patients.${column}: ${named}`).toBe(`${file} patients.${column}: false`);
      }
    }
  });

  test("the GET handlers ignore ?fields= (no full field set to ask for)", () => {
    for (const file of LIST_SOURCES.slice(0, 4)) {
      const source = readFileSync(join(webRoot, file), "utf8");
      expect(`${file}: ${source.includes('get("fields")')}`).toBe(`${file}: false`);
    }
  });
});

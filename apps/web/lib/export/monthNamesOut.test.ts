// The patient's month names (patients.month_names, PR-Q25) are a display choice, not clinical
// data: the printable chart and the FHIR export leave them out, in Full and Anonymous alike.
// (Backups keep them: lib/backup/columnMaps.ts, checked in lib/patients/monthNames.db.test.ts.)
import { describe, expect, test } from "bun:test";
import { buildExportPayload } from "./chartPdf";
import { patientToFhir } from "@/lib/fhir/patient";

// "كانون" never appears in a patient row by chance; the set id is searched as written.
const patient = {
  id: "1a000000-0000-4000-8000-000000000009",
  firstName: "Testa",
  lastName: "Example",
  language: "Arabic",
  country: "Jordan",
  monthNames: "ar-levant",
  createdAt: new Date("2026-11-01T10:00:00Z"),
  updatedAt: new Date("2026-11-02T10:00:00Z"),
};

describe("the patient's month names stay out of exports", () => {
  for (const mode of ["full", "anon"] as const) {
    test(`printable chart (${mode})`, () => {
      const payload = buildExportPayload(
        { patient, medOrders: [], rxOrders: [], notes: [], telegramThread: null },
        mode,
      );
      const text = JSON.stringify(payload);
      expect(text).toContain("Jordan");
      expect(text).not.toContain("ar-levant");
      expect(text).not.toContain("monthNames");
    });
  }

  test("FHIR Patient", () => {
    const text = JSON.stringify(patientToFhir(patient as never, { serverUrl: "https://emr.example.test" }));
    expect(text).toContain(patient.id);
    expect(text).not.toContain("ar-levant");
    expect(text).not.toContain("monthNames");
  });
});

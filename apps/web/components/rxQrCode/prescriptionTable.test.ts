// The patient Rx page and the pharmacy page list every drug with its own diagnosis (they used to
// show only the first drug's diagnosis above the table).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Table } from "@/components/ui/Table/Table";
import { prescriptionColumns } from "./prescriptionTable";
import { Languages } from "@firstline/shared/constants";
import { getPatientRxTranslator, PATIENT_RX_KEYS_TO_REVIEW } from "@firstline/shared/medications";

const lines = [
  { diagnosis: "Knee osteoarthritis", medication: "Paracetamol", dosage: "1 g", frequency: "Every 8 hours" },
  { diagnosis: "Gastric protection", medication: "Omeprazole", dosage: "20 mg", frequency: "Once daily" },
  { diagnosis: "Type 2 diabetes", medication: "Metformin", dosage: "500 mg", frequency: "Twice daily" },
];

describe("prescription table", () => {
  test("each row shows its own diagnosis", () => {
    const html = renderToStaticMarkup(
      React.createElement(Table, { data: lines, columns: prescriptionColumns() }),
    );
    for (const l of lines) {
      expect(html).toContain(l.diagnosis);
      expect(html).toContain(l.medication);
    }
    expect(html).toContain("Diagnosis");
  });

  test("diagnosis is the last column", () => {
    expect(prescriptionColumns().map((c) => c.key)).toEqual([
      "medication",
      "dosage",
      "frequency",
      "diagnosis",
    ]);
  });

  test("the patient page's headers are translated in every language", () => {
    for (const language of Object.values(Languages)) {
      const t = getPatientRxTranslator(language);
      const cols = prescriptionColumns({
        medication: t("medication"),
        dosage: t("dosage"),
        frequency: t("frequency"),
        diagnosis: t("diagnosis"),
      });
      for (const c of cols) expect(c.header).toBeTruthy();
      if (language !== Languages.ENGLISH) {
        expect(cols.map((c) => c.header)).not.toEqual(["Medication", "Dosage", "Frequency", "Diagnosis"]);
      }
    }
    const ar = getPatientRxTranslator(Languages.ARABIC);
    expect(ar("diagnosis")).toBe("التشخيص");
    expect(PATIENT_RX_KEYS_TO_REVIEW).toEqual(["medication", "dosage", "frequency"]);
  });
});

// The patient Rx page and the pharmacy page list every drug with its own diagnosis (they used to
// show only the first drug's diagnosis above the table).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Table } from "@/components/ui/Table/Table";
import { prescriptionColumns } from "./prescriptionTable";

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

  test("the patient page passes its translated header", () => {
    const cols = prescriptionColumns("التشخيص");
    expect(cols.map((c) => c.key)).toEqual(["medication", "dosage", "frequency", "diagnosis"]);
    expect(cols[3].header).toBe("التشخيص");
  });
});

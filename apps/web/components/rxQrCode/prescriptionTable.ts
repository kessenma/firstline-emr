// Columns for the prescription table on the patient Rx page and the pharmacy page.
// Each drug carries its own diagnosis, so it gets its own column (both pages used to show only
// the first drug's diagnosis above the table).
import type { Prescription } from "@firstline/shared/medications";
import type { TableColumn } from "@/components/ui/Table/types";

export function prescriptionColumns(diagnosisHeader = "Diagnosis"): TableColumn<Prescription>[] {
  return [
    { key: "medication", header: "Medication" },
    { key: "dosage", header: "Dosage" },
    { key: "frequency", header: "Frequency" },
    { key: "diagnosis", header: diagnosisHeader },
  ];
}

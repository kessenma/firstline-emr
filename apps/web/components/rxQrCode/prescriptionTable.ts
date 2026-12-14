// Columns for the prescription table on the patient Rx page and the pharmacy page.
// Each drug carries its own diagnosis, so it gets its own column (both pages used to show only
// the first drug's diagnosis above the table). Diagnosis comes last.
import type { Prescription } from "@firstline/shared/medications";
import type { TableColumn } from "@/components/ui/Table/types";

export interface PrescriptionHeaders {
  medication: string;
  dosage: string;
  frequency: string;
  diagnosis: string;
}

const ENGLISH_HEADERS: PrescriptionHeaders = {
  medication: "Medication",
  dosage: "Dosage",
  frequency: "Frequency",
  diagnosis: "Diagnosis",
};

/** The patient page passes its translated headers; the pharmacy page uses English. */
export function prescriptionColumns(
  headers: PrescriptionHeaders = ENGLISH_HEADERS,
): TableColumn<Prescription>[] {
  return [
    { key: "medication", header: headers.medication },
    { key: "dosage", header: headers.dosage },
    { key: "frequency", header: headers.frequency },
    { key: "diagnosis", header: headers.diagnosis },
  ];
}

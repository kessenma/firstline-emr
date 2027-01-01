// Columns for the prescription table on the patient Rx page and the pharmacy page.
// Each drug carries its own diagnosis, so it gets its own column (both pages used to show only
// the first drug's diagnosis above the table). Diagnosis comes last.
//
// A drug name and a dose read left to right in every language (`<Clinical>`): on a
// right-to-left page "40 mg" must not show as "mg 40". How often and the diagnosis are text a
// clinician typed, in any language, so each takes the direction of its own first letter.
import { createElement, type ReactNode } from "react";
import type { Prescription } from "@firstline/shared/medications";
import { Clinical } from "@firstline/shared/i18n/react";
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

const text = (value: unknown): string => String(value || "");

/** A drug or a dose: one left-to-right run. */
const clinical = (value: unknown): ReactNode => (value ? createElement(Clinical, null, text(value)) : "");

/** Typed text: the direction of its first letter, apart from what stands around it. */
const typed = (value: unknown): ReactNode => (value ? createElement("bdi", null, text(value)) : "");

/** The patient page passes its translated headers; the pharmacy page uses English. */
export function prescriptionColumns(
  headers: PrescriptionHeaders = ENGLISH_HEADERS,
): TableColumn<Prescription>[] {
  return [
    { key: "medication", header: headers.medication, render: clinical },
    { key: "dosage", header: headers.dosage, render: clinical },
    { key: "frequency", header: headers.frequency, render: typed },
    { key: "diagnosis", header: headers.diagnosis, render: typed },
  ];
}

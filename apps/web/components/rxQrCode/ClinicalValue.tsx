// A value a clinician typed, shown on the patient prescription page: a dose with its unit, a
// drug name with a strength, a count, a frequency, a date written in digits.
//
// The page reads right to left in Arabic, Farsi, Urdu and Pashto. In a right-to-left line the
// browser moves a leading number behind what follows it, so "40 mg" showed as "mg 40" and
// "3 times daily" as "times daily 3". <bdi dir="ltr"> keeps the value one left-to-right run,
// whatever the direction of the page around it.
//
// Local to this page on purpose. The languages work brings an app-wide <Clinical>
// (@firstline/shared/i18n/react, same element); when it is on main, use it here and delete
// this file.
import React from "react";
import type { Prescription } from "@firstline/shared/medications";
import type { TableColumn } from "@/components/ui/Table/types";
import { prescriptionColumns, type PrescriptionHeaders } from "./prescriptionTable";

export function ClinicalValue({ children }: { children: React.ReactNode }) {
  return <bdi dir="ltr">{children}</bdi>;
}

/** The prescription table's columns for the patient page: every cell one left-to-right run. */
export function patientPrescriptionColumns(headers: PrescriptionHeaders): TableColumn<Prescription>[] {
  return prescriptionColumns(headers).map((column) => ({
    ...column,
    // An empty cell stays empty, as it is without a render function.
    render: (value: unknown) => (value ? <ClinicalValue>{String(value)}</ClinicalValue> : ""),
  }));
}

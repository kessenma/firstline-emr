// apps/web/lib/intakeFormView.ts
//
// What the patient intake form page is sent about its patient. The form
// routes are opened with a link and no sign-in, so they return only what the
// form shows: the patient's ID (shown so it can be copied), the name (the
// "already sent" screen), whether the form has been sent, and the month names
// the patient picked before (PR-Q25: the date field starts with them; a
// display choice, not clinical data).
//
// A field the page starts showing is added here first.

import { patientMonthNamesOr, type MonthNameSet } from "@firstline/shared/patient-utils";

export interface IntakeFormPatientView {
  id: string;
  firstName: string | null;
  lastName: string | null;
  hasSubmittedInfo: boolean;
  /** The patient's month names (patients.month_names); null = the form's admin default. */
  monthNames: MonthNameSet | null;
}

interface PatientLike {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  hasSubmittedInfo?: boolean | null;
  monthNames?: string | null;
}

/**
 * Has this form been sent already? The page shows its "already sent" screen
 * instead of the form when the link has been used or the patient's details
 * are in (TelegramPatientFormContainer); saving follows the same rule.
 */
export function intakeFormAlreadySent(facts: {
  tokenSubmitted?: boolean | null;
  hasSubmittedInfo?: boolean | null;
}): boolean {
  return facts.tokenSubmitted === true || facts.hasSubmittedInfo === true;
}

/** Only the fields the form shows, whatever else the record holds. */
export function intakeFormPatientView(patient: PatientLike): IntakeFormPatientView {
  return {
    id: patient.id,
    firstName: patient.firstName ?? null,
    lastName: patient.lastName ?? null,
    hasSubmittedInfo: patient.hasSubmittedInfo === true,
    monthNames: patientMonthNamesOr(patient.monthNames),
  };
}

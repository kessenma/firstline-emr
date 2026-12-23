// apps/web/lib/intakeFormView.ts
//
// What the patient intake form page is sent about its patient. The form
// routes are opened with a link and no sign-in, so they return only what the
// form shows: the patient's ID (shown so it can be copied), the name (the
// "already sent" screen) and whether the form has been sent.
//
// A field the page starts showing is added here first.

export interface IntakeFormPatientView {
  id: string;
  firstName: string | null;
  lastName: string | null;
  hasSubmittedInfo: boolean;
}

interface PatientLike {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  hasSubmittedInfo?: boolean | null;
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
  };
}

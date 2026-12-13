// lib/fhir/send/readiness.ts
// Can a patient be sent to OpenEMR? (fhir-mapping.md → Readiness check before sending a patient.)
// Pure. Reasons are plain words an admin can act on, never patient content.
//
// OpenEMR refuses a Patient without a first name, with a last name under 2 characters, without a
// gender or without a full date of birth (O3, V1, V9). Item-level rules (a title under 2
// characters, a missing start date, entered-in-error rows never sent) don't block the patient:
// plan.ts applies them per item and the report lists what was skipped.

import { clean, codePointLength } from "../text";
import { dobToFhirDate } from "../dates";
import type { Timestamp } from "../types";

/** OpenEMR's title length rule for list entries (O4, ConditionValidator, ListService). */
export const MIN_TITLE = 2;
export const MAX_TITLE = 255;
/** OpenEMR's last name rule (V9). */
export const MIN_LAST_NAME = 2;

export const READINESS_REASONS = {
  noFirstName: "No first name",
  noLastName: "No last name",
  shortLastName: `Last name is shorter than ${MIN_LAST_NAME} characters (OpenEMR needs at least ${MIN_LAST_NAME})`,
  noGender: "No gender",
  noDob: "No date of birth",
  longName: `First or last name is longer than ${MAX_TITLE} characters`,
} as const;

export interface ReadinessInput {
  firstName?: string | null;
  lastName?: string | null;
  gender?: string | null;
  dob?: Timestamp | null;
}

export interface Readiness {
  ready: boolean;
  /** Empty when ready. */
  reasons: string[];
}

export function patientReadiness(p: ReadinessInput): Readiness {
  const reasons: string[] = [];
  const first = clean(p.firstName);
  const last = clean(p.lastName);
  if (!first) reasons.push(READINESS_REASONS.noFirstName);
  if (!last) reasons.push(READINESS_REASONS.noLastName);
  else if (codePointLength(last) < MIN_LAST_NAME) reasons.push(READINESS_REASONS.shortLastName);
  if ((first && codePointLength(first) > MAX_TITLE) || (last && codePointLength(last) > MAX_TITLE)) {
    reasons.push(READINESS_REASONS.longName);
  }
  if (!clean(p.gender)) reasons.push(READINESS_REASONS.noGender);
  if (!dobToFhirDate(p.dob ?? null)) reasons.push(READINESS_REASONS.noDob);
  return { ready: reasons.length === 0, reasons };
}

/** True when `text` is long enough to be an OpenEMR title (after trimming). */
export function titleLongEnough(text: string | null | undefined): boolean {
  const t = clean(text);
  return !!t && codePointLength(t) >= MIN_TITLE;
}

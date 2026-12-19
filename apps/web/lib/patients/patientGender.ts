// Patient gender and gender preference are separate fields: `gender` is the patients.gender
// enum (the shared GENDER_VALUES, or empty), `genderPreference` is free text such as "No preference" (the
// clinician gender the patient prefers). Sending a preference value as `gender` made Postgres
// reject the whole chart save.

import { GENDER_VALUES, type Gender } from "@firstline/shared/patient";

export const PATIENT_GENDERS = GENDER_VALUES;
export type PatientGender = Gender;

export function isPatientGender(value: unknown): value is PatientGender {
  return typeof value === "string" && (PATIENT_GENDERS as readonly string[]).includes(value);
}

/**
 * Check a PATCH body's `gender`. Returns the value to store (a gender, or null to clear it),
 * `undefined` when the body has no gender, or an error message for anything else.
 */
export function parseGenderUpdate(
  value: unknown,
): { ok: true; value: PatientGender | null | undefined } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null || value === "") return { ok: true, value: null };
  if (isPatientGender(value)) return { ok: true, value };
  return {
    ok: false,
    error: `gender must be one of ${PATIENT_GENDERS.join(", ")} (gender preference goes in genderPreference)`,
  };
}

/**
 * The chart's "Save Information" body: the form values with the date of birth as a calendar
 * date and the patient's gender only when it is a real gender (never a preference or a
 * placeholder such as "Not specified").
 */
export function chartSaveBody<T extends { gender?: unknown; city?: string | null; country?: string | null }>(
  data: T,
  dob: string | undefined,
): Omit<T, "gender"> & { gender?: PatientGender | null; dob?: string; city: string; country: string } {
  const { gender, ...rest } = data;
  const body: Omit<T, "gender"> & { gender?: PatientGender | null; dob?: string; city: string; country: string } = {
    ...rest,
    dob,
    city: data.city || "",
    country: data.country || "",
  };
  if (isPatientGender(gender)) body.gender = gender;
  return body;
}

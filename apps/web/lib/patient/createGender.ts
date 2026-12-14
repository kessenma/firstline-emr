// lib/patient/createGender.ts
// Gender on a new patient (Q90: required on the web create form). Pure, so the rule is tested
// once and both create routes (POST /api/patient, POST /api/patient/drafts/publish) use it.
//
// Only a request that says it collects gender (`requireGender: true`, sent by the web form and
// the web CSV upload) is refused without one. Phone builds and the phone's CSV upload send no
// such flag, so they keep creating patients without gender as before.

import { GENDER_VALUES, isValidGender, type Gender } from "@firstline/shared/patient";

export const GENDER_REQUIRED_MESSAGE = `Gender is required: choose ${GENDER_VALUES.slice(0, -1).join(", ")} or ${
  GENDER_VALUES[GENDER_VALUES.length - 1]
}.`;
export const GENDER_INVALID_MESSAGE = `Gender must be one of: ${GENDER_VALUES.join(", ")}.`;

export type CreateGenderResult =
  /** `gender` undefined = leave the column out; null = store no gender. */
  | { ok: true; gender: Gender | null | undefined }
  | { ok: false; error: string };

/** True when the request asked for gender to be required (the web form and web CSV). */
export function requiresGender(payload: unknown): boolean {
  return !!payload && typeof payload === "object" && (payload as { requireGender?: unknown }).requireGender === true;
}

/**
 * Checks the gender a create request carries. Empty text or null counts as no gender (the enum
 * column can't hold empty text); anything else must be one of the `patient_gender` values.
 */
export function checkCreateGender(gender: unknown, required: boolean): CreateGenderResult {
  const missing = gender === undefined || gender === null || (typeof gender === "string" && gender.trim() === "");
  if (missing) {
    if (required) return { ok: false, error: GENDER_REQUIRED_MESSAGE };
    return { ok: true, gender: gender === undefined ? undefined : null };
  }
  if (typeof gender === "string" && isValidGender(gender.trim())) return { ok: true, gender: gender.trim() as Gender };
  return { ok: false, error: GENDER_INVALID_MESSAGE };
}

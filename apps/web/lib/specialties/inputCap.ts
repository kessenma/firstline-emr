// apps/web/lib/specialties/inputCap.ts
//
// A ceiling on the specialty names a sign-up or an admin-made account may send. The two routes
// store the names as they come, and each new name also becomes a row of the specialty tables
// (specialties.sql), so a request must not be able to send an unbounded list. This is only a
// ceiling: which names are real specialties is checked where the lists are (profile changes
// today, every route once specialties are assigned through one module; plan
// docs/features/specialties-and-demo-entry, phase G5).

/** More than any form offers (sign-up allows two). */
export const SPECIALTY_INPUT_MAX_NAMES = 10;
/** Longer than any specialty name. */
export const SPECIALTY_INPUT_MAX_LENGTH = 80;

export const SPECIALTY_INPUT_REFUSED = "The list of specialties is not one this server takes";

/**
 * True when `value` is absent, or a short list of short pieces of text. Anything empty counts
 * as absent (the routes ignore it): a form for an account without specialties may send "".
 */
export function specialtyInputWithinCap(value: unknown): boolean {
  if (value === undefined || value === null || value === "" || value === false) return true;
  if (!Array.isArray(value)) return false;
  if (value.length > SPECIALTY_INPUT_MAX_NAMES) return false;
  return value.every((name) => typeof name === "string" && name.length <= SPECIALTY_INPUT_MAX_LENGTH);
}

// packages/shared/src/medications/validity.ts
//
// A prescription's valid-till date (Q17): saving needs one, and once it has passed the
// prescription is expired. The server refuses to save without a date and refuses to let a
// pharmacy mark an expired prescription dispensed; the patient's and the pharmacy's pages say
// so. One rule here, so the server and both pages agree.

import { toDate } from './utils';

const DAY_MS = 24 * 60 * 60 * 1000;

export const VALID_TILL_REQUIRED_MESSAGE =
  'A prescription needs a valid-till date: choose the last day it may be dispensed, then save again.';

/** For the pharmacist, on the pharmacy page and in the server's refusal. Always English. */
export const PRESCRIPTION_EXPIRED_MESSAGE =
  'This prescription has expired. Do not dispense it: the patient needs a new prescription from their clinician.';

/**
 * The valid-till date a save request carries: a Date or a date string the forms send (ISO).
 * Anything else (missing, empty, not a date) is null, which the server refuses.
 */
export function readValidTill(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Whether the prescription's valid-till date has passed.
 *
 * The day it names counts in full: a date picked on the web is stored as the prescriber's
 * local midnight, so it expires 24 hours after the stored moment, the start of the next day
 * where it was written. A prescription without a readable date is not called expired.
 */
export function isPrescriptionExpired(
  rxOrder: { validTill?: Date | string | null } | null | undefined,
  now: Date,
): boolean {
  const validTill = toDate(rxOrder?.validTill ?? null);
  if (!validTill) return false;
  return now.getTime() >= validTill.getTime() + DAY_MS;
}

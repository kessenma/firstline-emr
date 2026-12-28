// packages/shared/src/medications/validity.ts
//
// A prescription's valid-till date (Q17): saving needs one, and once it has passed the
// prescription is expired. The server refuses to save without a date or with one already over
// (by the same rule, PR-Q3) and refuses to let a pharmacy mark an expired prescription dispensed; the patient's and the pharmacy's pages say
// so. One rule here, so the server and both pages agree.

import { toDate } from './utils';

const DAY_MS = 24 * 60 * 60 * 1000;

export const VALID_TILL_REQUIRED_MESSAGE =
  'A prescription needs a valid-till date: choose the last day it may be dispensed, then save again.';

/** For the pharmacist, on the pharmacy page and in the server's refusal. Always English. */
export const PRESCRIPTION_EXPIRED_MESSAGE =
  'This prescription has expired. Do not dispense it: the patient needs a new prescription from their clinician.';

/** The refusal when the valid-till date is already over (PR-Q3). */
export const VALID_TILL_PAST_MESSAGE =
  'The valid-till date has already passed: choose today or a later day, then save again.';

// An ISO date (2027-01-10) or date-time (2027-01-10T05:00, :00, .000, then Z or +04:30). Both
// forms send `Date.toISOString()`. Anything looser was read by `new Date` before: "1" became
// 1 January 2001 and "2027-02-30" became 2 March.
const ISO_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/;

function isRealIsoDate(text: string): boolean {
  const parts = ISO_DATE_TIME.exec(text);
  if (!parts) return false;
  const [, y, mo, d, h = '0', mi = '0', s = '0', oh = '0', om = '0'] = parts;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (
    month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth &&
    Number(h) <= 23 && Number(mi) <= 59 && Number(s) <= 59 &&
    Number(oh) <= 23 && Number(om) <= 59
  );
}

/**
 * The valid-till date a save request carries: a Date, or an ISO date or date-time string (what
 * the forms send). Anything else (missing, empty, not a real ISO date) is null, which the
 * server refuses.
 */
export function readValidTill(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!isRealIsoDate(text)) return null;
  const date = new Date(text);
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

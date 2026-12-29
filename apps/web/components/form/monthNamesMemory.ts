// apps/web/components/form/monthNamesMemory.ts
//
// The month names a person switched to on the patient intake form, kept in this browser
// (open-prs board, PR-Q25: "Both: browser on intake, record once they're a patient"). One entry
// per field language, so a choice made on the Arabic form never shows up on the Farsi one; a
// reload or coming back to the form starts with it. When the form is sent the choice goes onto
// the patient's record and every entry is removed here, so on a clinic's shared tablet the next
// person starts from the admin's default. Nothing else is kept: no name, no link, no date.

import { isMonthNameSet, type MonthNameSet } from "@firstline/shared/patient-utils";

/** The part of the Web Storage API used here (a stand-in in tests). */
export type MonthNamesStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIX = "firstline.monthNames.";

/** The key of one field language's entry ("firstline.monthNames.ar"). */
export function monthNamesKey(locale: string): string {
  return `${PREFIX}${locale}`;
}

/** This browser's storage, or null where there is none (server render, storage switched off). */
export function browserStorage(): MonthNamesStorage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    // Safari's private mode and blocked storage throw on access.
    return null;
  }
}

/** The set remembered for a field language; null when none (or junk) is kept. */
export function readRememberedMonthNames(
  storage: MonthNamesStorage | null,
  locale: string,
): MonthNameSet | null {
  try {
    const value = storage?.getItem(monthNamesKey(locale));
    return isMonthNameSet(value) ? value : null;
  } catch {
    return null;
  }
}

/** Keep the set the person switched to, for this field language. */
export function rememberMonthNames(
  storage: MonthNamesStorage | null,
  locale: string,
  set: MonthNameSet,
): void {
  try {
    storage?.setItem(monthNamesKey(locale), set);
  } catch {
    // Storage full or blocked: the switch still holds while the page is open.
  }
}

/** Remove every language's entry (the form was sent): the next person starts from the default. */
export function forgetRememberedMonthNames(storage: MonthNamesStorage | null): void {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Nothing more to do.
  }
}

/**
 * What the intake form sends about month names: the set remembered for the form's language,
 * when the person switched (`{}` when they didn't, so the record keeps what it had).
 */
export function intakeMonthNamesPayload(
  storage: MonthNamesStorage | null,
  locale: string,
): { monthNames?: MonthNameSet } {
  const set = readRememberedMonthNames(storage, locale);
  return set ? { monthNames: set } : {};
}

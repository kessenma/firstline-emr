// packages/shared/src/i18n/shown.ts
//
// THE display helper for a clinical number (README D21): `clinicalNumber`'s text in the
// person's number format. Stored values, edit fields, typed-number messages and counts in
// sentences keep `clinicalNumber` (Latin digits, a point); only what is shown as a clinical
// value comes through here.
import { currentI18n, type I18n } from "./core";
import { shownNumber } from "./formats";
import { clinicalNumber } from "./numbers";

/** "1.5", "1,5" or "١٫٥" for 1.5, by the person's number format. Not a number gives "". */
export function displayNumber(n: number, maxDecimals?: number, i18n: I18n = currentI18n()): string {
  return shownNumber(clinicalNumber(n, maxDecimals), i18n.formats.number);
}

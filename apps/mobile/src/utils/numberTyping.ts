// apps/mobile/src/utils/numberTyping.ts
// What number fields keep while a person types. Pure.
//
// Arabic-Indic and Persian digits are shown as 0-9 at once (an Arabic keyboard types them),
// and nothing typed is moved or dropped silently: a comma stays a comma and a second point
// stays, so the strict reader (`readTypedNumber` in @firstline/shared/visits) sees what was
// typed when the form is saved, and refuses 2,500 or 2.5.1 instead of storing 2.5 or 2.51.
import { latinDigits } from '@firstline/shared/visits';

/** A decimal field: digits shown as 0-9, the Arabic decimal mark as a point, points and commas kept. */
export function numberTyping(input: string, max = 8): string {
  return latinDigits(input)
    .replace(/\u066b/g, '.')
    .replace(/[^0-9.,]/g, '')
    .slice(0, max);
}

/** A digit-only field (codes, dates, phone numbers): every digit kept, shown as 0-9. */
export function digitsOnly(input: string): string {
  return latinDigits(input).match(/[0-9]/g)?.join('') ?? '';
}

// Date of birth on phone screens: the calendar date as stored, the same day in every time zone.
import { format } from 'date-fns';
import { clinicalDateOr } from '@firstline/shared/i18n';
import { dobToLocalDate } from '@firstline/shared/patient-utils';

/**
 * "January 10th, 1992" (date-fns PPP) in English; "10 Jan 1992" with the month from the
 * catalog in Arabic and German; `fallback` when there is no valid date.
 */
export function dobDisplay(value: unknown, fallback = 'N/A'): string {
  const d = dobToLocalDate(value);
  return d ? clinicalDateOr(format(d, 'PPP'), d) : fallback;
}

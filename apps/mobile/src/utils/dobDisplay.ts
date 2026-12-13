// Date of birth on phone screens: the calendar date as stored, the same day in every time zone.
import { format } from 'date-fns';
import { dobToLocalDate } from '@firstline/shared/patient-utils';

/** "January 10th, 1992" (date-fns PPP), or `fallback` when there is no valid date. */
export function dobDisplay(value: unknown, fallback = 'N/A'): string {
  const d = dobToLocalDate(value);
  return d ? format(d, 'PPP') : fallback;
}

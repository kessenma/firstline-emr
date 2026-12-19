// Date of birth on web screens: the calendar date as stored, the same day in every time zone.
// Never format a stored date of birth with new Date(dob) in local time: west of UTC that is the
// day before.
import { format } from "date-fns";
import { dobToDateOnly, dobToLocalDate } from "@firstline/shared/patient-utils";

/** date-fns `pattern` of the stored date of birth ("January 10th, 1992" for PPP), or `fallback`. */
export function dobDisplay(value: unknown, fallback = "N/A", pattern = "PPP"): string {
  const d = dobToLocalDate(value);
  return d ? format(d, pattern) : fallback;
}

/** "YYYY-MM-DD" for an API write of a date of birth (form value, Date or stored timestamp). */
export function dobForApi(value: unknown): string | null {
  return dobToDateOnly(value);
}

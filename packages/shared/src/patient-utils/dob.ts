/**
 * Dates of birth are calendar dates, but the database keeps them as timestamps and clients have
 * written them in different ways: `1985-03-14` (UTC midnight), a browser's local midnight
 * (`1985-03-14T05:00:00.000Z` from New York, `1985-03-13T22:00:00.000Z` from Amman) or Postgres
 * text from sync (`1985-03-14 00:00:00+00`). Formatting such a value with `new Date(...)` in the
 * viewer's time zone shows the day before west of UTC (and, for east-of-UTC writes, the day before
 * everywhere when read as UTC). These helpers recover the calendar date and format it without any
 * time-zone shift.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function toMillis(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (!text) return null;
  // Postgres text: "1985-03-14 00:00:00+00" / "... 00:00:00.000Z" (Hermes can't parse the space).
  text = text.replace(/^(\d{4}-\d{2}-\d{2}) (\d)/, '$1T$2').replace(/([+-]\d{2})$/, '$1:00');
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * The calendar date of a stored date of birth as `YYYY-MM-DD`, or null.
 * Timestamps are rounded to the nearest UTC midnight, which recovers the day a client meant for
 * any local-midnight write between UTC-11 and UTC+11 (all the regions this app serves).
 */
export function dobToDateOnly(value: unknown): string | null {
  if (typeof value === 'string') {
    const m = DATE_ONLY.exec(value.trim());
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const ms = toMillis(value);
  if (ms === null) return null;
  const day = Math.floor((ms + DAY_MS / 2) / DAY_MS) * DAY_MS;
  return new Date(day).toISOString().slice(0, 10);
}

/** A Date at LOCAL midnight of the date of birth, for date pickers and age maths. */
export function dobToLocalDate(value: unknown): Date | null {
  const d = dobToDateOnly(value);
  if (!d) return null;
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day);
}

/** `YYYY-MM-DD` for a date the user picked (a Date in local time), for saving a date of birth. */
export function localDateToDateOnly(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Format a date of birth for display, the same day in every time zone.
 * Default: "January 10, 1992" (en-US, long month). Returns '' when there is no valid date.
 */
export function formatDob(
  value: unknown,
  locale: string = 'en-US',
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' },
): string {
  const d = dobToDateOnly(value);
  if (!d) return '';
  return new Date(`${d}T00:00:00.000Z`).toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
}

/** Age in whole years on `today` (local calendar), or null when there is no valid date. */
export function ageFromDob(value: unknown, today: Date = new Date()): number | null {
  const d = dobToDateOnly(value);
  if (!d) return null;
  const [y, m, day] = d.split('-').map(Number);
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) age--;
  return age;
}

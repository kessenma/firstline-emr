// Article dates are written "YYYY-MM" (published) or "YYYY-MM-DD" (updated), as in the
// articles' `meta`. Formatted in UTC so the build machine's time zone never shifts a day.

function parse(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

/** "December 2026" for "2026-12"; "December 31, 2026" for "2026-12-31". */
export function formatDate(date: string): string {
  const day = date.split('-').length === 3;
  return parse(date).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    ...(day ? { day: 'numeric' } : {}),
  });
}

/** ISO date for <time datetime>, sitemaps and feeds. */
export function isoDate(date: string): string {
  return parse(date).toISOString().slice(0, 10);
}

/** RFC 822 date for RSS. */
export function rssDate(date: string): string {
  return parse(date).toUTCString();
}

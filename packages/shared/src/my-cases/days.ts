// packages/shared/src/my-cases/days.ts
// Mission days and times (D9). A day is a calendar date in the mission's time zone, written
// YYYY-MM-DD; "today", "tomorrow", the reminder time and the printed list use it wherever the
// device is. A mission without a time zone uses UTC until an admin sets one.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDay(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DAY.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value === '' || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The zone to compute with: the mission's, or UTC when none (or an unknown one) is set. */
export function zoneOrUtc(timeZone: string | null | undefined): string {
  return timeZone && isValidTimeZone(timeZone) ? timeZone : 'UTC';
}

function parts(date: Date, timeZone: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

/** The day `date` falls on in `timeZone`. */
export function dayInZone(date: Date, timeZone: string | null | undefined): string {
  const p = parts(date, zoneOrUtc(timeZone));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Minutes since midnight of `date` in `timeZone` (0 to 1439). */
export function minutesOfDayIn(date: Date, timeZone: string | null | undefined): number {
  const p = parts(date, zoneOrUtc(timeZone));
  return (Number(p.hour) % 24) * 60 + Number(p.minute);
}

/** `day` moved by `n` days (n may be negative). */
export function addDays(day: string, n: number): string {
  const m = DAY.exec(day);
  if (!m) throw new Error(`Not a day: ${day}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.toISOString().slice(0, 10);
}

export function todayIn(timeZone: string | null | undefined, now: Date = new Date()): string {
  return dayInZone(now, timeZone);
}

export function tomorrowIn(timeZone: string | null | undefined, now: Date = new Date()): string {
  return addDays(todayIn(timeZone, now), 1);
}

/** Days from `from` to `to`, both included. Empty when `to` is before `from`. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Minutes of an HH:MM reminder time (17:00 → 1020). */
export function minutesOfClock(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** "Mon 29 Dec" for a day, the same on every device. */
export function dayLabel(day: string): string {
  const m = DAY.exec(day);
  if (!m) return day;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    d.getUTCMonth()
  ];
  return `${wd} ${d.getUTCDate()} ${mo}`;
}

// packages/shared/src/anesthesia/clock.ts
// Times for the anesthesia prototype. Entries store ISO strings this code writes itself
// (`toISOString()`), and they are read back through `syncTimestamp`, the helper the app uses
// for stored timestamps, so a space-separated SQLite or Postgres form parses on Hermes too.
import { syncTimestamp } from '../clinical';
import { clinicalDate, clinicalDateOr, type I18n } from '../i18n';
import { RECORD_ENGLISH, i18nFor } from './reader';

export const MINUTE_MS = 60_000;

/** Milliseconds for a stored timestamp, or null when it can't be read. */
export function toMs(iso: string | null | undefined): number | null {
  const s = syncTimestamp(iso);
  if (!s) return null;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

export function isoAt(ms: number): string {
  return new Date(ms).toISOString();
}

const two = (n: number) => String(n).padStart(2, '0');

/** Wall-clock time on this phone, 24-hour: "14:05". */
export function formatClock(iso: string | null | undefined): string {
  const ms = toMs(iso);
  if (ms === null) return '--:--';
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * "3 Mar 2026" on this phone's calendar. With no reader named the screen's language decides
 * (the phone). With a reader named the reader decides: the month is theirs, and the record's
 * own English stays English whatever the screen reads in (the printed sheet).
 */
export function formatDay(iso: string | null | undefined, i18n?: I18n): string {
  const ms = toMs(iso);
  if (ms === null) return '';
  const d = new Date(ms);
  if (i18n && i18n.lang !== 'en') return clinicalDate(d, 'date', i18n);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const english = `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  return i18n ? english : clinicalDateOr(english, d);
}

/** A running timer: "0:42" under an hour is minutes:seconds, then "1:05:09". Never negative. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/**
 * A length of time in words: "17 min", "1 h 05 min". The record's own English when no reader
 * is named; a named reader gets the same length in their words, numbers unchanged.
 */
export function formatMinutes(ms: number, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const min = Math.max(0, Math.round(ms / MINUTE_MS));
  if (min < 60) return t('{minutes} min', { minutes: min });
  return t('{hours} h {minutes} min', { hours: Math.floor(min / 60), minutes: two(min % 60) });
}

/**
 * "Earlier…": `minutesAgo` before `nowMs`, never in the future and never before `notBeforeMs`
 * (the start of the case), whichever the person's taps would reach.
 */
export function backTimed(nowMs: number, minutesAgo: number, notBeforeMs?: number | null): number {
  const wanted = nowMs - Math.max(0, minutesAgo) * MINUTE_MS;
  const floor = notBeforeMs ?? Number.NEGATIVE_INFINITY;
  return Math.min(nowMs, Math.max(wanted, floor));
}

/** An entry typed this long after it happened shows both times (plan, Late and missing entries). */
export const LATE_AFTER_MS = 2 * MINUTE_MS;

export function isLateEntry(happenedAt: string, enteredAt: string): boolean {
  const h = toMs(happenedAt);
  const e = toMs(enteredAt);
  return h !== null && e !== null && e - h >= LATE_AFTER_MS;
}

/** "14:05", or "14:05, typed 14:31" for an entry made later than it happened. */
export function entryTimeLabel(happenedAt: string, enteredAt: string, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const at = formatClock(happenedAt);
  return isLateEntry(happenedAt, enteredAt) ? t('{at}, typed {typed}', { at, typed: formatClock(enteredAt) }) : at;
}

/** "today", "yesterday", "2 days ago", from two instants on this phone's calendar. */
export function daysAgoLabel(thenMs: number, nowMs: number): string {
  const startOfDay = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const days = Math.round((startOfDay(nowMs) - startOfDay(thenMs)) / (24 * 60 * MINUTE_MS));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

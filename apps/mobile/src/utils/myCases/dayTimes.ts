// apps/mobile/src/utils/myCases/dayTimes.ts
// "About" times for the Day view (docs/features/my-cases/next.md §2, Q33), the phone's copy of
// the web's components/my-cases/dayTimes.ts. A mission's day starts at a set time (its Cases
// settings, 08:00 when unset); each room's cases follow one another by their planned minutes,
// so a case starts "about" when the cases before it end. The order stays the source of truth.
//
// How a time shows is the person's choice (user settings, Q33): 12 or 24 hour or the phone's
// habit, in the mission's time zone, this phone's, or a home zone. Only `Intl` is used
// (DateTimeFormat and its formatToParts are in the app's Hermes; shared days.ts uses them too).
// Pure: no React Native imports.

import {
  DEFAULT_TIME_DISPLAY,
  displayTimeZone,
  isValidTimeZone,
  timeFormatOf,
  timeZoneModeOf,
  type TimeDisplaySettings,
  type TimeFormat,
  type TimeZoneMode,
} from '@firstline/shared/my-cases';

export const DEFAULT_DAY_START = '08:00';
/** Minutes a case takes when it has no planned minutes and nothing better is known. */
export const FALLBACK_MINUTES = 60;
/** "About" times are rounded to this many minutes. */
export const ABOUT_STEP = 5;

export type TimePrefs = TimeDisplaySettings;
export type { TimeFormat, TimeZoneMode };

export const DEFAULT_TIME_PREFS: TimePrefs = { ...DEFAULT_TIME_DISPLAY };

export const CLOCK_WORDS: Record<TimeFormat, string> = { auto: 'Automatic', '12h': '12-hour', '24h': '24-hour' };
export const ZONE_WORDS: Record<TimeZoneMode, string> = { mission: 'Mission time', device: 'This phone', home: 'Home time' };

/** The zone as said in a sentence ("24-hour clock, this phone's time"). */
const ZONE_PHRASE: Record<TimeZoneMode, string> = { mission: 'mission time', device: "this phone's time", home: 'home time' };

/** Where people change their default, said in the save question and the toast. */
export const TIME_SETTINGS_PLACE = 'Settings, Time display';

export const samePrefs = (a: TimePrefs, b: TimePrefs): boolean =>
  a.timeFormat === b.timeFormat &&
  a.timeZoneMode === b.timeZoneMode &&
  (a.timeZoneMode !== 'home' || (a.homeTimeZone ?? null) === (b.homeTimeZone ?? null));

/** The saved default from a synced user_settings row (unknown values: the defaults). */
export function prefsFromRow(row: { time_format?: unknown; time_zone_mode?: unknown; home_time_zone?: unknown } | null | undefined): TimePrefs {
  const home = row?.home_time_zone;
  return {
    timeFormat: timeFormatOf(row?.time_format),
    timeZoneMode: timeZoneModeOf(row?.time_zone_mode),
    homeTimeZone: typeof home === 'string' && home && isValidTimeZone(home) ? home : null,
  };
}

/** The PATCH /api/user-settings body's `settings` for a choice. */
export const settingsFromPrefs = (p: TimePrefs): Record<string, unknown> => ({
  timeFormat: p.timeFormat,
  timeZoneMode: p.timeZoneMode,
  homeTimeZone: p.homeTimeZone,
});

// ─── Clock strings ─────────────────────────────────────────────────────────────────────────

/** "08:30" → 510; anything else → null. */
export function clockToMinutes(value: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 510 → "08:30" (wraps past midnight). */
export function minutesToClock(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export const roundAbout = (minutes: number, step = ABOUT_STEP): number => Math.round(minutes / step) * step;

// ─── A room's day ──────────────────────────────────────────────────────────────────────────

export interface Slot {
  /** Minutes after midnight, mission time, unrounded. */
  start: number;
  end: number;
  minutes: number;
  /** The case had no planned minutes, so `minutes` is a fallback. */
  guessed: boolean;
}

type Timed = { id: string; plannedMinutes: number | null };

/**
 * Start and end of each case in one room's order, from the day's start. `fallback` gives the
 * minutes for a case without planned minutes, else 60.
 */
export function roomSlots<T extends Timed>(
  ordered: readonly T[],
  dayStart: string | null | undefined,
  fallback?: (c: T) => number | null | undefined,
): Map<string, Slot> {
  const out = new Map<string, Slot>();
  let at = clockToMinutes(dayStart) ?? clockToMinutes(DEFAULT_DAY_START)!;
  for (const c of ordered) {
    const planned = c.plannedMinutes != null && c.plannedMinutes > 0 ? c.plannedMinutes : null;
    const minutes = planned ?? (fallback?.(c) || FALLBACK_MINUTES);
    out.set(c.id, { start: at, end: at + minutes, minutes, guessed: planned == null });
    at += minutes;
  }
  return out;
}

// ─── Zones ─────────────────────────────────────────────────────────────────────────────────

export function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Offset of `zone` from UTC at `instant`, in minutes (east positive). */
function offsetAt(instant: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
  return Math.round((asUtc - Math.floor(instant / 60000) * 60000) / 60000);
}

/** The instant of a wall time (`minutes` after midnight of `day`) in `zone`. */
export function wallToInstant(day: string, minutes: number, zone: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, 0, 0) + Math.round(minutes) * 60000;
  let instant = guess - offsetAt(guess, zone) * 60000;
  instant = guess - offsetAt(instant, zone) * 60000; // once more, for a day the clocks change
  return new Date(instant);
}

/** Day and minutes after midnight of `instant` in `zone`. */
export function instantToWall(instant: Date, zone: string): { day: string; minutes: number } {
  const local = new Date(instant.getTime() + offsetAt(instant.getTime(), zone) * 60000);
  return { day: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

// ─── Writing a time ────────────────────────────────────────────────────────────────────────

/**
 * A clock time in the person's style. 24-hour and 12-hour are written by hand (Hermes'
 * hourCycle support differs between engines); Automatic asks Intl for the phone's habit.
 */
export function formatClock(instant: Date, zone: string, clock: TimeFormat, locale?: string): string {
  if (clock === 'auto') {
    try {
      return new Intl.DateTimeFormat(locale, { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(instant);
    } catch {
      // fall through to 24-hour
    }
  }
  const { minutes } = instantToWall(instant, zone);
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, '0');
  if (clock === '12h') return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
  return `${String(h).padStart(2, '0')}:${m}`;
}

/** The zone's short name at `instant` ("GMT+3", "EST"). */
export function zoneShort(instant: Date, zone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(instant);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? zone;
  } catch {
    return zone;
  }
}

export interface ShownTime {
  /** "09:30" / "9:30 AM", rounded to five minutes. */
  text: string;
  /** The shown time falls on another day than the case's: "+1 day", "−1 day". */
  dayShift: string | null;
  /** The zone's short name when times show in another zone than the mission's. */
  zoneLabel: string | null;
}

/** A mission wall time (`minutes` after midnight of `day`, mission zone) as the person wants it. */
export function showTime(
  day: string,
  minutes: number,
  o: { missionZone: string | null | undefined; prefs: TimePrefs; device?: string; locale?: string },
): ShownTime {
  const device = o.device ?? deviceZone();
  const mission = o.missionZone && isValidTimeZone(o.missionZone) ? o.missionZone : device;
  const target = displayTimeZone(o.prefs, mission, device);
  const instant = wallToInstant(day, roundAbout(minutes), mission);
  const there = instantToWall(instant, target);
  const shift = there.day === day ? 0 : there.day > day ? 1 : -1;
  return {
    text: formatClock(instant, target, o.prefs.timeFormat, o.locale),
    dayShift: shift === 0 ? null : shift > 0 ? '+1 day' : '−1 day',
    zoneLabel: target === mission ? null : zoneShort(instant, target),
  };
}

/** "about 9:30 AM (EST, +1 day)". */
export function aboutLine(t: ShownTime): string {
  const extra = [t.zoneLabel, t.dayShift].filter(Boolean).join(', ');
  return `about ${t.text}${extra ? ` (${extra})` : ''}`;
}

/** About how wide one character of the monospace face is, in ems (SF Mono and Menlo on iOS are
 * 0.60-0.61; Android's Roboto Mono 0.60). A little over, so a label never clips. */
export const MONO_CHAR_EM = 0.62;

/**
 * Width of the Day view's hour column: room for its longest label, so "10:00 AM" fits on iOS
 * (a fixed 52 cut it to "0:00 A"), and 24-hour labels keep the narrow column.
 */
export function hourColumnWidth(labels: readonly string[], fontSize: number, min = 44): number {
  const longest = labels.reduce((n, l) => Math.max(n, [...l].length), 0);
  return Math.max(min, Math.ceil(longest * fontSize * MONO_CHAR_EM) + 12);
}

/**
 * "24-hour clock, mission time" (the setting and the view say what is picked), for the middle
 * of a sentence: the clock word is lower case, a home zone keeps its own ("Europe/Berlin").
 */
export function prefsWords(prefs: TimePrefs): string {
  const zone =
    prefs.timeZoneMode === 'home' && prefs.homeTimeZone
      ? `home time (${prefs.homeTimeZone})`
      : ZONE_PHRASE[prefs.timeZoneMode];
  return `${CLOCK_WORDS[prefs.timeFormat].toLowerCase()} clock, ${zone}`;
}

/**
 * "about" lines for every case of one day, room by room (each room's cases in list order,
 * standby and cancelled left out as they have no place in the day's run).
 */
export function aboutTimes(
  rooms: ReadonlyArray<ReadonlyArray<Timed & { standby: boolean; cancelledAt: string | null }>>,
  day: string,
  o: { dayStart: string | null | undefined; missionZone: string | null | undefined; prefs: TimePrefs; device?: string },
): Map<string, string> {
  const out = new Map<string, string>();
  for (const room of rooms) {
    const slots = roomSlots(room.filter((c) => !c.standby && !c.cancelledAt), o.dayStart);
    for (const [id, s] of slots) out.set(id, aboutLine(showTime(day, s.start, { missionZone: o.missionZone, prefs: o.prefs, device: o.device })));
  }
  return out;
}

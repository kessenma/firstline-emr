// apps/web/components/my-cases/dayTimes.ts
//
// "About" times for the Day view (docs/features/my-cases/next.md §2, Q33). A mission's day
// starts at a set time (its Cases settings, 08:00 when unset); each room's cases follow one
// another by their planned minutes, so a case starts "about" when the cases before it end.
// Nothing here is a promise: the order stays the source of truth.
//
// How a time shows is the viewer's choice (user settings, Q33): 12 or 24 hour or the browser's
// own habit, in the mission's time zone, this device's, or a home zone they set. Only `Intl`
// is used (no date library): a wall time in one zone becomes an instant, which is then written
// in another.

export const DEFAULT_DAY_START = "08:00";
export const DEFAULT_DAY_END = "16:00";
/** Minutes a case takes when it has no planned minutes and nothing better is known. */
export const FALLBACK_MINUTES = 60;
/** "About" times are rounded to this many minutes. */
export const ABOUT_STEP = 5;

export type ClockStyle = "auto" | "12" | "24";
export type ZoneChoice = "mission" | "device" | "home";

export interface TimePrefs {
  clock: ClockStyle;
  zone: ZoneChoice;
  /** The home time zone (IANA name) when `zone` is "home". */
  homeZone: string | null;
}

export const DEFAULT_TIME_PREFS: TimePrefs = { clock: "auto", zone: "mission", homeZone: null };

export const CLOCK_WORDS: Record<ClockStyle, string> = { auto: "Automatic", "12": "12-hour", "24": "24-hour" };
export const ZONE_WORDS: Record<ZoneChoice, string> = { mission: "Mission time", device: "This device", home: "Home time" };

export const samePrefs = (a: TimePrefs, b: TimePrefs): boolean =>
  a.clock === b.clock && a.zone === b.zone && (a.zone !== "home" || (a.homeZone ?? null) === (b.homeZone ?? null));

// ─── Clock strings ─────────────────────────────────────────────────────────────────────────

/** "08:30" → 510; anything else → null. */
export function clockToMinutes(value: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 510 → "08:30" (wraps past midnight). */
export function minutesToClock(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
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
 * minutes for a case without planned minutes (a learned duration, a specialty default), else 60.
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

/**
 * Where a case goes in its room when someone says it should start at `minutes` (mission
 * time): the place among the room's other cases, laid out without it, of the first one that
 * starts at or after that time.
 */
export function indexForStart<T extends Timed>(ordered: readonly T[], caseId: string, minutes: number, dayStart: string | null | undefined, fallback?: (c: T) => number | null | undefined): number {
  const others = ordered.filter((c) => c.id !== caseId);
  const slots = roomSlots(others, dayStart, fallback);
  const i = others.findIndex((c) => (slots.get(c.id)?.start ?? 0) >= minutes);
  return i === -1 ? others.length : i;
}

// ─── Zones ─────────────────────────────────────────────────────────────────────────────────

/** This browser's time zone (IANA). */
export function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Is `zone` a time zone this browser knows? */
export function isZone(zone: string | null | undefined): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The zone times show in: the mission's, this device's, or the home zone (mission when unknown). */
export function displayZone(prefs: TimePrefs, missionZone: string | null | undefined, device = deviceZone()): string {
  const mission = isZone(missionZone) ? missionZone : device;
  if (prefs.zone === "device") return device;
  if (prefs.zone === "home" && isZone(prefs.homeZone)) return prefs.homeZone;
  return mission;
}

/** Offset of `zone` from UTC at `instant`, in minutes (east positive). */
function offsetAt(instant: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return Math.round((asUtc - Math.floor(instant / 60000) * 60000) / 60000);
}

/** The instant of a wall time (`minutes` after midnight of `day`) in `zone`. */
export function wallToInstant(day: string, minutes: number, zone: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, 0, 0) + Math.round(minutes) * 60000;
  let instant = guess - offsetAt(guess, zone) * 60000;
  // Once more, for a day the clocks change.
  instant = guess - offsetAt(instant, zone) * 60000;
  return new Date(instant);
}

/** Day ("2026-12-28") and minutes after midnight of `instant` in `zone`. */
export function instantToWall(instant: Date, zone: string): { day: string; minutes: number } {
  const local = new Date(instant.getTime() + offsetAt(instant.getTime(), zone) * 60000);
  return { day: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

// ─── Writing a time ────────────────────────────────────────────────────────────────────────

/** A clock time in the viewer's style: "09:30", "9:30 AM", or the browser's habit. */
export function formatClock(instant: Date, zone: string, clock: ClockStyle, locale?: string): string {
  const opts: Intl.DateTimeFormatOptions = { timeZone: zone, hour: clock === "24" ? "2-digit" : "numeric", minute: "2-digit" };
  if (clock === "24") opts.hourCycle = "h23";
  if (clock === "12") opts.hour12 = true;
  return new Intl.DateTimeFormat(locale, opts).format(instant);
}

/** The zone's short name at `instant` ("GMT+3", "EST"). */
export function zoneShort(instant: Date, zone: string, locale?: string): string {
  try {
    const parts = new Intl.DateTimeFormat(locale ?? "en-US", { timeZone: zone, timeZoneName: "short" }).formatToParts(instant);
    return parts.find((p) => p.type === "timeZoneName")?.value ?? zone;
  } catch {
    return zone;
  }
}

export interface ShownTime {
  /** "09:30" / "9:30 AM", rounded to five minutes. */
  text: string;
  /** The shown time falls on another day than the case's (a far-away zone): "+1 day", "−1 day". */
  dayShift: string | null;
  /** The zone's short name when times show in another zone than the mission's. */
  zoneLabel: string | null;
}

/**
 * A mission wall time (`minutes` after midnight of `day`, mission zone) as the viewer wants to
 * see it.
 */
export function showTime(
  day: string,
  minutes: number,
  o: { missionZone: string | null | undefined; prefs: TimePrefs; device?: string; locale?: string },
): ShownTime {
  const device = o.device ?? deviceZone();
  const mission = isZone(o.missionZone) ? o.missionZone : device;
  const target = displayZone(o.prefs, mission, device);
  const instant = wallToInstant(day, roundAbout(minutes), mission);
  const there = instantToWall(instant, target);
  const shift = there.day === day ? 0 : there.day > day ? 1 : -1;
  return {
    text: formatClock(instant, target, o.prefs.clock, o.locale),
    dayShift: shift === 0 ? null : shift > 0 ? "+1 day" : "−1 day",
    zoneLabel: target === mission ? null : zoneShort(instant, target, o.locale),
  };
}

/** A time typed in the shown zone ("HH:MM" from a time input) as mission minutes of `day`. */
export function typedToMission(day: string, typed: string, o: { missionZone: string | null | undefined; prefs: TimePrefs; device?: string }): number | null {
  const minutes = clockToMinutes(typed);
  if (minutes == null) return null;
  const device = o.device ?? deviceZone();
  const mission = isZone(o.missionZone) ? o.missionZone : device;
  const target = displayZone(o.prefs, mission, device);
  if (target === mission) return minutes;
  const instant = wallToInstant(day, minutes, target);
  const back = instantToWall(instant, mission);
  // A typed time that lands on the day before or after counts from this day's midnight.
  return back.minutes + (back.day === day ? 0 : back.day > day ? 1440 : -1440);
}

/** The mission minutes of `day` as "HH:MM" in the shown zone (for a time input's value). */
export function missionToInput(day: string, minutes: number, o: { missionZone: string | null | undefined; prefs: TimePrefs; device?: string }): string {
  const device = o.device ?? deviceZone();
  const mission = isZone(o.missionZone) ? o.missionZone : device;
  const target = displayZone(o.prefs, mission, device);
  if (target === mission) return minutesToClock(minutes);
  return minutesToClock(instantToWall(wallToInstant(day, minutes, mission), target).minutes);
}

/** "24-hour, mission time" (the popup and settings say what is picked). */
export function prefsWords(prefs: TimePrefs): string {
  const zone = prefs.zone === "home" && prefs.homeZone ? `home time (${prefs.homeZone})` : ZONE_WORDS[prefs.zone].toLowerCase();
  return `${CLOCK_WORDS[prefs.clock]} clock, ${zone}`;
}

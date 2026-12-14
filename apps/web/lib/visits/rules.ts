// lib/visits/rules.ts
// Pure rules the visits service uses: which open visit is "the day's visit" (Q73) and how
// request bodies from the phone are read before validation.
//
// "The day" is the client's local date (`localDate`, YYYY-MM-DD): there is no organization time
// zone. The client's UTC offset pins the day exactly: `utcOffsetMinutes` sent with the request
// (minutes east of UTC, `-new Date().getTimezoneOffset()`), or an offset in the measurement's
// timestamp (`…-05:00`). Without either (a `…Z` timestamp), a visit counts as that day's when one
// real UTC offset (−12 h … +14 h) puts both the visit's start and the measurement time on
// `localDate`; that can't tell apart a visit just before midnight from one just after.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIN_OFFSET = -12 * HOUR;
// Half-open upper bound: +14:00 itself is a real offset.
const MAX_OFFSET_EXCL = 14 * HOUR + 1;

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const OFFSET = /([+-])(\d{2}):?(\d{2})$/;

/** The offset an ISO timestamp names (`+05:30` → 5.5 h in ms), or null for `Z` / none. */
export function explicitOffsetMs(iso: string): number | null {
  if (/z$/i.test(iso)) return null;
  // Only look past the time part, so a date's own dashes don't read as an offset.
  const t = iso.indexOf("T");
  if (t < 0) return null;
  const m = OFFSET.exec(iso.slice(t + 1));
  if (!m) return null;
  const ms = (Number(m[2]) * 60 + Number(m[3])) * 60_000;
  return m[1] === "-" ? -ms : ms;
}

/** Midnight UTC of a YYYY-MM-DD date, or null when it isn't one. */
export function localDateStartMs(localDate: string): number | null {
  const m = LOCAL_DATE.exec(localDate);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? null : ms;
}

/** The local date (YYYY-MM-DD) of an ISO timestamp in its own offset (UTC when it has none). */
export function localDateOf(iso: string): string {
  const off = explicitOffsetMs(iso) ?? 0;
  return new Date(Date.parse(iso) + off).toISOString().slice(0, 10);
}

/** A real UTC offset in minutes (−12:00 … +14:00) as ms, else null. */
export function offsetMinutesToMs(minutes: unknown): number | null {
  if (typeof minutes !== "number" || !Number.isInteger(minutes)) return null;
  if (minutes < -12 * 60 || minutes > 14 * 60) return null;
  return minutes * 60_000;
}

/**
 * True when a visit that started at `start` falls on `localDate` for the client that measured
 * at `refIso`. `utcOffsetMinutes` (or an offset inside `refIso`) makes it exact. Without
 * `localDate`, the day is the reference time's own date in that offset (UTC when none).
 */
export function fallsOnLocalDate(
  start: Date,
  refIso: string,
  localDate?: string | null,
  utcOffsetMinutes?: number | null,
): boolean {
  const startMs = start.getTime();
  const off = offsetMinutesToMs(utcOffsetMinutes) ?? explicitOffsetMs(refIso);
  const day =
    localDate ?? new Date(Date.parse(refIso) + (off ?? 0)).toISOString().slice(0, 10);
  const d0 = localDateStartMs(day);
  if (d0 === null || Number.isNaN(startMs)) return false;

  if (off !== null || !localDate) {
    const t = startMs + (off ?? 0);
    return t >= d0 && t < d0 + DAY;
  }

  // Offsets under which the measurement time falls on the day. A measurement that can't fall on
  // it under any real offset (a client clock or date that disagree) narrows nothing.
  let lo = MIN_OFFSET;
  let hi = MAX_OFFSET_EXCL;
  const refMs = Date.parse(refIso);
  if (!Number.isNaN(refMs)) {
    const rlo = d0 - refMs;
    const rhi = d0 + DAY - refMs;
    if (Math.max(lo, rlo) < Math.min(hi, rhi)) {
      lo = Math.max(lo, rlo);
      hi = Math.min(hi, rhi);
    }
  }
  // …and the same offset must put the visit's start on the day too.
  return Math.max(lo, d0 - startMs) < Math.min(hi, d0 + DAY - startMs);
}

export interface DayVisitCandidate {
  id: string;
  startAt: Date;
  status: string;
}

/** Visit statuses that can take new measurements without the clinician choosing a visit. */
export const OPEN_ENCOUNTER_STATUSES = ["planned", "in_progress"] as const;

/**
 * The day's open visit for a measurement taken at `refIso` (Q73): among planned or in-progress
 * visits on that day, the latest one started at or before the measurement, else the earliest
 * one after it. Null when there is none (the caller makes a new in-person visit).
 */
export function pickDayVisit<T extends DayVisitCandidate>(
  candidates: readonly T[],
  refIso: string,
  localDate?: string | null,
  utcOffsetMinutes?: number | null,
): T | null {
  const refMs = Date.parse(refIso);
  const onDay = candidates.filter(
    (c) =>
      (OPEN_ENCOUNTER_STATUSES as readonly string[]).includes(c.status) &&
      fallsOnLocalDate(c.startAt, refIso, localDate, utcOffsetMinutes),
  );
  if (onDay.length === 0) return null;
  const before = onDay
    .filter((c) => c.startAt.getTime() <= refMs)
    .sort((a, b) => b.startAt.getTime() - a.startAt.getTime() || a.id.localeCompare(b.id));
  if (before.length) return before[0];
  const after = [...onDay].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id.localeCompare(b.id),
  );
  return after[0];
}

// ---------------------------------------------------------------------------------------------
// Reading bodies from the phone
// ---------------------------------------------------------------------------------------------

const NUMERIC = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/**
 * A number sent as text becomes a number ("36.9" → 36.9, "" → null). PowerSync keeps numeric
 * columns as text on the phone, so its uploads send them that way. Anything else is returned
 * unchanged for the validator to judge.
 */
export function coerceNumber(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (t === "") return null;
  if (!NUMERIC.test(t)) return v;
  const n = Number(t);
  return Number.isFinite(n) ? n : v;
}

type Obj = Record<string, unknown>;

/**
 * One observation's fields as the validators expect them: `valueNum` and component values as
 * numbers, `components` parsed when it arrives as JSON text (the phone stores it as text).
 */
export function normalizeObservationFields<T>(raw: T): T {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const obj: Obj = { ...(raw as Obj) };
  if ("valueNum" in obj) obj.valueNum = coerceNumber(obj.valueNum);
  if (typeof obj.components === "string") {
    const t = obj.components.trim();
    if (t === "" || t === "null") obj.components = null;
    else {
      try {
        obj.components = JSON.parse(t);
      } catch {
        // Left as text: the validator refuses it with a clear message.
      }
    }
  }
  if (Array.isArray(obj.components)) {
    obj.components = obj.components.map((c) =>
      c && typeof c === "object" && !Array.isArray(c) && "value" in (c as Obj)
        ? { ...(c as Obj), value: coerceNumber((c as Obj).value) }
        : c,
    );
  }
  return obj as T;
}

/** A create body (`{ items, localDate }`) with every item normalized. */
export function normalizeCreateObservationsBody<T>(body: T): T {
  if (!body || typeof body !== "object" || !Array.isArray((body as Obj).items)) return body;
  const obj = body as Obj;
  return { ...obj, items: (obj.items as unknown[]).map((i) => normalizeObservationFields(i)) } as T;
}

/**
 * The optional `utcOffsetMinutes` of a create body (minutes east of UTC; numbers as text
 * accepted). Undefined when missing; null when present but not a real offset.
 */
export function readUtcOffsetMinutes(body: unknown): number | null | undefined {
  if (!body || typeof body !== "object") return undefined;
  const raw = (body as Obj).utcOffsetMinutes;
  if (raw === undefined || raw === null) return undefined;
  const v = coerceNumber(raw);
  return offsetMinutesToMs(v) === null ? null : (v as number);
}

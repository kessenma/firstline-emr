// lib/fhir/dates.ts
//
// Dates between Firstline's stored timestamps and FHIR `date` / `dateTime` / `instant` values.
// Pure: never reads the process time zone (tests pin TZ to prove it) and never reads the clock.

import type { Timestamp } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/** A stored timestamp (Date or ISO string) as a Date, or null when missing or unreadable. */
export function parseTimestamp(value: Timestamp | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The UTC calendar date of a timestamp as a FHIR `date` (`YYYY-MM-DD`). */
export function toFhirDate(value: Timestamp): string;
export function toFhirDate(value: Timestamp | null | undefined): string | undefined;
export function toFhirDate(value: Timestamp | null | undefined): string | undefined {
  const d = parseTimestamp(value);
  if (!d) return undefined;
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** A timestamp as a FHIR `instant` / `dateTime` in UTC (`2026-12-13T08:30:00.000Z`). */
export function toFhirInstant(value: Timestamp): string;
export function toFhirInstant(value: Timestamp | null | undefined): string | undefined;
export function toFhirInstant(value: Timestamp | null | undefined): string | undefined {
  return parseTimestamp(value)?.toISOString();
}

/**
 * `patients.dob` as a FHIR `birthDate`.
 *
 * Firstline stores a date of birth as a timestamp, and its writers produce two kinds of value:
 * `new Date("YYYY-MM-DD")`, which is UTC midnight of the date, and a date picker's local
 * midnight sent as an ISO instant (`1990-05-14T22:00:00.000Z` for 15 May picked at UTC+2). Both
 * are a calendar date at some midnight. Rounding to the nearest UTC midnight recovers the
 * intended date for both, for every offset from UTC-11 to UTC+12 (an exact noon rounds up). A
 * plain UTC date would move every birthday picked east of Greenwich back a day.
 */
export function dobToFhirDate(value: Timestamp | null | undefined): string | undefined {
  const d = parseTimestamp(value);
  if (!d) return undefined;
  const rounded = Math.floor((d.getTime() + DAY_MS / 2) / DAY_MS) * DAY_MS;
  return toFhirDate(new Date(rounded));
}

export type FhirDatePrecision = "year" | "month" | "day";

export interface ParsedFhirDate {
  year: number;
  month: number | null;
  day: number | null;
  precision: FhirDatePrecision;
}

const FHIR_DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const FHIR_DATETIME =
  /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Reads a FHIR `date` (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`) or the date part of a `dateTime` as it
 * is written (no time zone conversion: a birth date written with an offset is still that date).
 * Returns null for anything that isn't a real calendar date.
 */
export function parseFhirDate(value: string | null | undefined): ParsedFhirDate | null {
  if (!value) return null;
  const trimmed = value.trim();
  const m = FHIR_DATE.exec(trimmed) ?? FHIR_DATETIME.exec(trimmed);
  if (!m) return null;
  const year = Number(m[1]);
  if (year < 1) return null;
  if (m[2] === undefined) return { year, month: null, day: null, precision: "year" };
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  if (m[3] === undefined) return { year, month, day: null, precision: "month" };
  const day = Number(m[3]);
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day, precision: "day" };
}

/**
 * A FHIR `birthDate` as the value to store in `patients.dob`: UTC midnight of that date, the
 * same value `new Date("YYYY-MM-DD")` writes. Partial dates (year, or year and month) are not
 * stored: `date` is null and `precision` says why.
 */
export function fhirDateToStoredDob(value: string | null | undefined): {
  date: Date | null;
  precision: FhirDatePrecision | null;
} {
  const parsed = parseFhirDate(value);
  if (!parsed) return { date: null, precision: null };
  if (parsed.precision !== "day") return { date: null, precision: parsed.precision };
  return {
    date: new Date(Date.UTC(parsed.year, (parsed.month as number) - 1, parsed.day as number)),
    precision: "day",
  };
}

/**
 * A FHIR `dateTime` / `instant` as a Date. A value without a time is read as UTC midnight of
 * its first day (`2020` → 2020-01-01T00:00Z); a time without an offset is read as UTC.
 */
export function fromFhirDateTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = FHIR_DATETIME.exec(value.trim());
  if (!m || !parseFhirDate(value)) return null;
  const [, y, mo, d, h, mi, s, zone] = m;
  if (h === undefined) {
    return new Date(Date.UTC(Number(y), mo ? Number(mo) - 1 : 0, d ? Number(d) : 1));
  }
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s ?? "00"}${zone ?? "Z"}`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // Keep fractional seconds when present.
  const frac = /\.(\d+)/.exec(value);
  if (frac) date.setUTCMilliseconds(Number(frac[1].slice(0, 3).padEnd(3, "0")));
  return date;
}

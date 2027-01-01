// packages/shared/src/i18n/dates.ts
//
// One way to print a clinical date and time, in every language (plan D8; Kyle's answers to
// Q12 and Q21): Gregorian, in the person's date format and clock, with the digits of their
// number format. By default: the month as a word and a 24-hour clock, "4 Mar 2026, 14:05", in
// English too. Nothing here asks the device's formatter, so a phone set to Saudi Arabia cannot
// print a Hijri date.
import { FSI, LRI, PDI, currentI18n, msg, stripIsolates, type I18n } from "./core";
import { arabicIndicDigits, arabicMonthName, isDefaultFormats } from "./formats";

export type ClinicalDateStyle = "date" | "dateTime" | "time";

/** Short month names. Translated through the catalog like any other text (context "month"). */
export const MONTHS = [
  msg("Jan", { context: "month" }),
  msg("Feb", { context: "month" }),
  msg("Mar", { context: "month" }),
  msg("Apr", { context: "month" }),
  msg("May", { context: "month" }),
  msg("Jun", { context: "month" }),
  msg("Jul", { context: "month" }),
  msg("Aug", { context: "month" }),
  msg("Sep", { context: "month" }),
  msg("Oct", { context: "month" }),
  msg("Nov", { context: "month" }),
  msg("Dec", { context: "month" }),
] as const;

/** The two halves of a 12-hour clock (context "clock"). */
export const CLOCK_HALVES = [msg("AM", { context: "clock" }), msg("PM", { context: "clock" })] as const;

interface Fields {
  year: number;
  month: number; // 1 to 12
  day: number;
  /** Absent for a calendar date that has no time ("2026-03-04"). */
  time?: { hour: number; minute: number };
}

const two = (n: number) => (n < 10 ? "0" : "") + String(n);

function realDay(year: number, month: number, day: number): boolean {
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
}

function fieldsOf(d: Date | string | null | undefined): Fields | null {
  if (typeof d === "string") {
    const s = d.trim();
    // A calendar date (a date of birth, a surgery date) is not a moment: no time zone applies.
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (day) {
      const [year, month, dayOfMonth] = [Number(day[1]), Number(day[2]), Number(day[3])];
      if (!realDay(year, month, dayOfMonth)) return null;
      return { year, month, day: dayOfMonth };
    }
    // Synced rows carry "2026-12-13 11:46:22.995Z"; the phone's engine needs the "T".
    d = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:/.test(s) ? s.replace(" ", "T") : s);
  }
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    time: { hour: d.getHours(), minute: d.getMinutes() },
  };
}

/** A month's name as this translator shows it, and whether it is in the reader's language. */
function monthName(month: number, i18n: I18n): { name: string; own: boolean } {
  if (i18n.lang === "ar") return { name: arabicMonthName(month, i18n.formats.arabicMonths), own: true };
  const m = MONTHS[month - 1];
  if (i18n.lang === "en") return { name: m.message, own: true };
  return i18n.has(m) ? { name: i18n.t(m), own: true } : { name: m.message, own: false };
}

/** The half of a 12-hour clock as shown; `own` when it is in the reader's language. */
function halfName(pm: boolean, i18n: I18n): { name: string; own: boolean } {
  const m = CLOCK_HALVES[pm ? 1 : 0];
  if (i18n.lang === "en") return { name: m.message, own: true };
  return i18n.has(m) ? { name: i18n.t(m), own: true } : { name: m.message, own: false };
}

function dayText(f: Fields, i18n: I18n): { text: string; words: "own" | "english" | "none" } {
  switch (i18n.formats.date) {
    case "dmy":
      return { text: `${two(f.day)}.${two(f.month)}.${f.year}`, words: "none" };
    case "mdy":
      return { text: `${two(f.month)}/${two(f.day)}/${f.year}`, words: "none" };
    case "iso":
      return { text: `${f.year}-${two(f.month)}-${two(f.day)}`, words: "none" };
    default: {
      const m = monthName(f.month, i18n);
      return { text: `${f.day} ${m.name} ${f.year}`, words: m.own ? "own" : "english" };
    }
  }
}

function clockText(time: { hour: number; minute: number }, i18n: I18n): { text: string; words: "own" | "english" | "none" } {
  if (i18n.formats.time === "12h") {
    const h = time.hour % 12 === 0 ? 12 : time.hour % 12;
    const half = halfName(time.hour >= 12, i18n);
    return { text: `${h}:${two(time.minute)} ${half.name}`, words: half.own ? "own" : "english" };
  }
  return { text: `${two(time.hour)}:${two(time.minute)}`, words: "none" };
}

/**
 * A date as text in the person's formats (`i18n.formats`): "4 Mar 2026" by default. Month
 * names: English as written, German from the catalog, Arabic from the organization's set. A
 * `Date` or a timestamp is shown in the device's time zone; a plain calendar date
 * ("2026-03-04") is shown as written and has no time. Not a date gives "".
 *
 * `i18n` is for server code, which passes the request's translator; screens leave it out.
 */
export function clinicalDate(
  d: Date | string | null | undefined,
  style: ClinicalDateStyle = "date",
  i18n: I18n = currentI18n(),
): string {
  const f = fieldsOf(d);
  if (!f) return "";
  const rtl = i18n.dir === "rtl";
  const digits = (s: string) => (i18n.formats.number === "arabic" ? arabicIndicDigits(s) : s);
  const clock = f.time ? clockText(f.time, i18n) : null;
  // In a right-to-left line a value is held as one run: text in the reader's own words takes
  // their direction (FSI), digits and English words read left to right (LRI).
  const hold = (text: string, own: boolean) => (rtl ? (own ? FSI : LRI) + text + PDI : text);
  if (style === "time") return clock ? hold(digits(clock.text), clock.words === "own") : "";

  const day = dayText(f, i18n);
  let text = day.text;
  let own = day.words === "own";
  if (style === "dateTime" && clock) {
    text += `, ${clock.text}`;
    if (day.words === "none") own = clock.words === "own";
  }
  return hold(digits(text), own);
}

/**
 * For screens that printed a date themselves before the languages work. Every language now
 * gets `clinicalDate` in the person's formats (Q12: English screens changed too, listed in
 * docs/features/languages/english-dates.md). The first argument is shown only when there is
 * no date to show in English, as before (an invalid value printed its own text).
 *
 *   clinicalDateOr(date.toLocaleDateString(), date)
 *
 * On `main` until the display formats land (staff-side-to-main.md, PR 8): English with the
 * default formats keeps the text each screen printed before, so the PRs that mark screens
 * change no English date. PR 8 sets ENGLISH_DATES_BY_FORMATS to true.
 */
const ENGLISH_DATES_BY_FORMATS = false;

export function clinicalDateOr(
  englishBefore: string,
  d: Date | string | null | undefined,
  style: ClinicalDateStyle = "date",
  i18n: I18n = currentI18n(),
): string {
  if (!ENGLISH_DATES_BY_FORMATS && i18n.lang === "en" && isDefaultFormats(i18n.formats)) return englishBefore;
  const shown = clinicalDate(d, style, i18n);
  if (shown !== "" || i18n.lang !== "en") return shown;
  return englishBefore;
}

export interface ShownDate {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
}

/**
 * Reads back a date as `clinicalDate` showed it with this translator's formats: the day, and
 * the time when one was shown. For checks and tests (the round trip of every format); people
 * never type dates in this form. Anything else gives null.
 */
export function readShownDate(shown: string, i18n: I18n = currentI18n()): ShownDate | null {
  let s = stripIsolates(shown ?? "").trim().replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  if (s === "") return null;

  let time: { hour: number; minute: number } | undefined;
  const comma = s.lastIndexOf(", ");
  const timePart = comma >= 0 ? s.slice(comma + 2) : null;
  if (timePart !== null && /\d:\d\d/.test(timePart)) {
    s = s.slice(0, comma);
    if (i18n.formats.time === "12h") {
      const m = /^(\d{1,2}):(\d{2}) (.+)$/.exec(timePart);
      if (!m) return null;
      const h = Number(m[1]);
      const am = halfName(false, i18n).name;
      const pm = halfName(true, i18n).name;
      if (h < 1 || h > 12 || (m[3] !== am && m[3] !== pm)) return null;
      time = { hour: (h % 12) + (m[3] === pm ? 12 : 0), minute: Number(m[2]) };
    } else {
      const m = /^(\d{2}):(\d{2})$/.exec(timePart);
      if (!m) return null;
      time = { hour: Number(m[1]), minute: Number(m[2]) };
    }
    if (time.hour > 23 || time.minute > 59) return null;
  }

  let year: number, month: number, day: number;
  const format = i18n.formats.date;
  const digitsOnly = {
    dmy: /^(\d{2})\.(\d{2})\.(\d{4})$/,
    mdy: /^(\d{2})\/(\d{2})\/(\d{4})$/,
    iso: /^(\d{4})-(\d{2})-(\d{2})$/,
  } as const;
  if (format === "month") {
    const m = /^(\d{1,2}) (.+) (\d{4})$/.exec(s);
    if (!m) return null;
    const index = Array.from({ length: 12 }, (_, i) => monthName(i + 1, i18n).name).indexOf(m[2]);
    if (index < 0) return null;
    [year, month, day] = [Number(m[3]), index + 1, Number(m[1])];
  } else {
    const m = digitsOnly[format].exec(s);
    if (!m) return null;
    if (format === "dmy") [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
    else if (format === "mdy") [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
    else [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  if (!realDay(year, month, day)) return null;
  return time ? { year, month, day, hour: time.hour, minute: time.minute } : { year, month, day };
}

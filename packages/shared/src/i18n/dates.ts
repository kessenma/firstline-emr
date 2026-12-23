// packages/shared/src/i18n/dates.ts
//
// One way to print a clinical date and time in every language (plan D8, Q12): Gregorian,
// Latin digits, the month as a word, a 24-hour clock: "4 Mar 2026", "4 Mar 2026, 14:05",
// "14:05". Nothing here asks the device's formatter, so a phone set to Saudi Arabia cannot
// print a Hijri date or Arabic digits.
import { FSI, LRI, PDI, currentI18n, msg, type I18n } from "./core";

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

interface Fields {
  year: number;
  month: number; // 1 to 12
  day: number;
  /** Absent for a calendar date that has no time ("2026-03-04"). */
  time?: { hour: number; minute: number };
}

const two = (n: number) => (n < 10 ? "0" : "") + String(n);

function fieldsOf(d: Date | string | null | undefined): Fields | null {
  if (typeof d === "string") {
    const s = d.trim();
    // A calendar date (a date of birth, a surgery date) is not a moment: no time zone applies.
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (day) {
      const [year, month, dayOfMonth] = [Number(day[1]), Number(day[2]), Number(day[3])];
      const check = new Date(Date.UTC(year, month - 1, dayOfMonth));
      if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== dayOfMonth) return null;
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

/**
 * A date as text, the same shape in every language: "4 Mar 2026". The month name comes from
 * the catalog; digits are Latin. A `Date` or a timestamp is shown in the device's time zone;
 * a plain calendar date ("2026-03-04") is shown as written. Not a date gives "".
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
  const clock = f.time ? `${two(f.time.hour)}:${two(f.time.minute)}` : "";
  if (style === "time") return clock && rtl ? LRI + clock + PDI : clock;

  const month = MONTHS[f.month - 1];
  // In Arabic an untranslated month is English text and comes back already held left to right.
  const translated = i18n.has(month);
  const name = translated ? i18n.t(month) : month.message;
  let text = `${f.day} ${name} ${f.year}`;
  if (style === "dateTime" && clock) text += `, ${clock}`;
  if (!rtl) return text;
  return (translated ? FSI : LRI) + text + PDI;
}

/**
 * For screens that already print a date: English keeps the text it shows today (Q12), the
 * other languages get `clinicalDate`.
 *
 *   clinicalDateOr(date.toLocaleDateString(), date)
 */
export function clinicalDateOr(
  englishToday: string,
  d: Date | string | null | undefined,
  style: ClinicalDateStyle = "date",
  i18n: I18n = currentI18n(),
): string {
  return i18n.lang === "en" ? englishToday : clinicalDate(d, style, i18n);
}

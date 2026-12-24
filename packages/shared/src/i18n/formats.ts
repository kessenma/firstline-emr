// packages/shared/src/i18n/formats.ts
//
// Each person's display formats (docs/features/languages, README D21 and D22; Kyle's answers to
// Q2, Q12 and Q21). They change how a clinical number or date is SHOWN, never what is stored or
// how typing is read: the strict reader (numbers.ts) does not look at them.
//
//   number   "point" 1.5 (default) | "comma" 1,5 | "arabic" ١٫٥ (Arabic-Indic digits)
//   date     "month" 4 Mar 2026 (default) | "dmy" 04.03.2026 | "mdy" 03/04/2026 | "iso" 2026-03-04
//   time     "24h" 14:05 (default) | "12h" 2:05 PM
//   arabicMonths (one per organization, set by an admin)
//            "gulf" يناير (default) | "levant" كانون الثاني | "both" كانون الثاني / يناير
//
// No imports and only erasable TypeScript, like numbers.ts.

export type NumberFormat = "point" | "comma" | "arabic";
export type DateFormat = "month" | "dmy" | "mdy" | "iso";
export type TimeFormat = "24h" | "12h";
export type ArabicMonthNames = "gulf" | "levant" | "both";

export interface DisplayFormats {
  readonly number: NumberFormat;
  readonly date: DateFormat;
  readonly time: TimeFormat;
  readonly arabicMonths: ArabicMonthNames;
}

export const NUMBER_FORMATS: readonly NumberFormat[] = ["point", "comma", "arabic"];
export const DATE_FORMATS: readonly DateFormat[] = ["month", "dmy", "mdy", "iso"];
export const TIME_FORMATS: readonly TimeFormat[] = ["24h", "12h"];
export const ARABIC_MONTH_NAME_SETS: readonly ArabicMonthNames[] = ["gulf", "levant", "both"];

export const DEFAULT_FORMATS: DisplayFormats = Object.freeze({
  number: "point",
  date: "month",
  time: "24h",
  arabicMonths: "gulf",
});

export function isNumberFormat(value: unknown): value is NumberFormat {
  return typeof value === "string" && (NUMBER_FORMATS as readonly string[]).includes(value);
}
export function isDateFormat(value: unknown): value is DateFormat {
  return typeof value === "string" && (DATE_FORMATS as readonly string[]).includes(value);
}
export function isTimeFormat(value: unknown): value is TimeFormat {
  return typeof value === "string" && (TIME_FORMATS as readonly string[]).includes(value);
}
export function isArabicMonthNames(value: unknown): value is ArabicMonthNames {
  return typeof value === "string" && (ARABIC_MONTH_NAME_SETS as readonly string[]).includes(value);
}

/** Formats from anything (a settings row, a cookie, a profile): each unknown value is its default. */
export function formatsOr(value: unknown): DisplayFormats {
  const o = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    number: isNumberFormat(o.number) ? o.number : DEFAULT_FORMATS.number,
    date: isDateFormat(o.date) ? o.date : DEFAULT_FORMATS.date,
    time: isTimeFormat(o.time) ? o.time : DEFAULT_FORMATS.time,
    arabicMonths: isArabicMonthNames(o.arabicMonths) ? o.arabicMonths : DEFAULT_FORMATS.arabicMonths,
  };
}

/** True when every value is the default. */
export function isDefaultFormats(f: DisplayFormats): boolean {
  return (
    f.number === DEFAULT_FORMATS.number &&
    f.date === DEFAULT_FORMATS.date &&
    f.time === DEFAULT_FORMATS.time &&
    f.arabicMonths === DEFAULT_FORMATS.arabicMonths
  );
}

/** Latin digits as Arabic-Indic digits (U+0660 to U+0669). Nothing else changes. */
export function arabicIndicDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + d.charCodeAt(0) - 48));
}

const ONE_NUMBER = /^-?\d+(?:\.\d+)?$/;
const NUMBERS_IN_TEXT = /-?\d+(?:\.\d+)?/g;

/**
 * Every number in a short text whose other parts hold no digits ("81.5 kg", "5 ft 7.5 in",
 * "36.8 °C") in the given format. Only for texts built by the measure helpers: a unit with a
 * digit in it ("cmH2O") would be changed too.
 */
export function shownNumbersIn(text: string, format: NumberFormat): string {
  if (format === "point") return text;
  return text.replace(NUMBERS_IN_TEXT, (n) => shownNumber(n, format));
}

/**
 * One number written as `clinicalNumber` writes it ("1.5", "-0.25", "1500") in the given
 * format. Text that is not exactly one such number is returned as it is.
 */
export function shownNumber(latin: string, format: NumberFormat): string {
  if (format === "point" || !ONE_NUMBER.test(latin)) return latin;
  if (format === "comma") return latin.replace(".", ",");
  return arabicIndicDigits(latin).replace(".", "\u066b");
}

/**
 * Arabic month names, January first, from CLDR 48 as Node 26.12.1 (ICU 78.3) gives them with
 * `new Intl.DateTimeFormat(locale, { month: "long" })`: "gulf" from ar-EG (also ar-SA, ar-AE,
 * ar), "levant" from ar-SY (also ar-IQ, ar-LB, ar-JO, ar-PS). Written out here because the
 * phone's engine does not carry this data (README F5). formats.test.ts compares the table with
 * Intl wherever the tests run.
 */
export const ARABIC_MONTH_NAMES: Readonly<Record<"gulf" | "levant", readonly string[]>> = Object.freeze({
  gulf: Object.freeze([
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
  ]),
  levant: Object.freeze([
    "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
    "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول",
  ]),
});

/** The Arabic name of a month (1 to 12) in the organization's set; "both" is "Levant / Gulf". */
export function arabicMonthName(month: number, set: ArabicMonthNames): string {
  const i = month - 1;
  if (set === "levant") return ARABIC_MONTH_NAMES.levant[i];
  if (set === "both") return `${ARABIC_MONTH_NAMES.levant[i]} / ${ARABIC_MONTH_NAMES.gulf[i]}`;
  return ARABIC_MONTH_NAMES.gulf[i];
}

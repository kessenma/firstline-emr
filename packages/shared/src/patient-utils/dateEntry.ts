// packages/shared/src/patient-utils/dateEntry.ts
//
// Entering a date as a day box, the month chosen by name and a year box (Q19). The shared
// date field used to read typed digits month first, so 10.01.1992 typed day first was stored
// as 1 October 1992, and Arabic digits were dropped. With the month named, the entry can only
// be read one way. What a form stores is unchanged.

/** The languages the patient intake form offers, as locales. */
export const DATE_ENTRY_LOCALES = ['en', 'ar', 'fa', 'ps', 'tr', 'ur', 'es', 'fr'] as const;
export type DateEntryLocale = (typeof DATE_ENTRY_LOCALES)[number];

/** The intake form's language names (patient-form-translations.ts) to locales. */
export const DATE_ENTRY_LOCALE_BY_LANGUAGE: Readonly<Record<string, DateEntryLocale>> = {
  English: 'en',
  Arabic: 'ar',
  Farsi: 'fa',
  Pashto: 'ps',
  Turkish: 'tr',
  Urdu: 'ur',
  Spanish: 'es',
  French: 'fr',
};

export interface DateEntryWords {
  /** January to December. */
  months: readonly string[];
  day: string;
  month: string;
  year: string;
}

/**
 * Month names (Gregorian calendar, "long" form) and the names of the three date fields, as
 * CLDR 48 has them: written out from Intl.DateTimeFormat(`${locale}-u-ca-gregory`) and
 * Intl.DisplayNames(type "dateTimeField") under Node 26.12.1 (ICU 78.3); Bun 1.4.5 (ICU 78.1)
 * gives the same text, and dateEntry.test.ts compares the table with the runtime's Intl.
 * A table rather than the browser's Intl, because a phone browser may carry less locale data
 * (Pashto) and would fall back to English names. No name here was written by hand.
 */
const WORDS: Record<DateEntryLocale, DateEntryWords> = {
  en: {
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    day: "day",
    month: "month",
    year: "year",
  },
  ar: {
    months: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
    day: "يوم",
    month: "الشهر",
    year: "السنة",
  },
  fa: {
    months: ["ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن", "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر"],
    day: "روز",
    month: "ماه",
    year: "سال",
  },
  ps: {
    months: ["جنوري", "فېبروري", "مارچ", "اپریل", "مۍ", "جون", "جولای", "اګست", "سپتمبر", "اکتوبر", "نومبر", "دسمبر"],
    day: "ورځ",
    month: "مياشت",
    year: "کال",
  },
  tr: {
    months: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
    day: "gün",
    month: "ay",
    year: "yıl",
  },
  ur: {
    months: ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"],
    day: "دن",
    month: "مہینہ",
    year: "سال",
  },
  es: {
    months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    day: "día",
    month: "mes",
    year: "año",
  },
  fr: {
    months: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    day: "jour",
    month: "mois",
    year: "année",
  },
};

/** The words for a locale; English for anything else. */
export function dateEntryWords(locale: string | null | undefined): DateEntryWords {
  return (locale && (WORDS as Record<string, DateEntryWords>)[locale]) || WORDS.en;
}

/**
 * The problems the field names when all three parts are filled in. English until a named
 * person confirms a translation (docs/features/specialties-and-demo-entry, D34).
 */
export const DATE_ENTRY_MESSAGES = {
  'no-such-date': 'This date does not exist. Check the day and the month.',
  'in-the-future': 'This date is in the future.',
} as const;

export type DateEntryProblem = 'incomplete' | keyof typeof DATE_ENTRY_MESSAGES;

/** Arabic-Indic (U+0660-0669) and Persian (U+06F0-06F9) digits as 0-9. */
export function asciiDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
}

/** What the day box keeps of what was typed: up to two digits. */
export function readDayPart(text: string): string {
  return asciiDigits(text).replace(/[^0-9]/g, '').slice(0, 2);
}

/** What the year box keeps of what was typed: up to four digits. */
export function readYearPart(text: string): string {
  return asciiDigits(text).replace(/[^0-9]/g, '').slice(0, 4);
}

export interface DateParts {
  day: string;
  /** 0 for January; null while no month is chosen. */
  month: number | null;
  year: string;
}

/**
 * The date the three parts name, at local midnight, or why there is none. A field for past
 * dates (birth dates) refuses a day after `today`; today itself is allowed.
 */
export function readDateParts(
  parts: DateParts,
  options: { type?: 'past' | 'future'; today: Date },
): { date: Date } | { problem: DateEntryProblem } {
  const day = Number(parts.day);
  const year = Number(parts.year);
  if (!parts.day || !day || parts.month === null || parts.year.length !== 4) {
    return { problem: 'incomplete' };
  }
  const date = new Date(year, parts.month, day);
  if (date.getFullYear() !== year || date.getMonth() !== parts.month || date.getDate() !== day) {
    return { problem: 'no-such-date' };
  }
  if (options.type === 'past') {
    const t = options.today;
    if (date.getTime() > new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) {
      return { problem: 'in-the-future' };
    }
  }
  return { date };
}

/** A date (local) as the three parts the field shows. */
export function datePartsFromDate(date: Date): DateParts {
  return {
    day: String(date.getDate()),
    month: date.getMonth(),
    year: String(date.getFullYear()).padStart(4, '0'),
  };
}

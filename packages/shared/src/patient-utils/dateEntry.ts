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
 * The month choices: the month's number, then its name, in every language ("1 · January",
 * "1 · يناير", "1 · ژانویه"), so a patient who knows the months by number finds theirs too
 * (open-prs board, PR-Q11 and PR-Q12).
 */
export function dateEntryMonthLabels(locale: string | null | undefined): string[] {
  return dateEntryWords(locale).months.map((name, index) => `${index + 1} · ${name}`);
}

/** The earliest year the field takes (PR-Q13): 1899 and before are refused. */
export const DATE_ENTRY_FIRST_YEAR = 1900;

export type DateEntryMessageKey =
  | 'no-such-date'
  | 'in-the-future'
  | 'before-1900'
  | 'short-year'
  | 'before-min-date';

/**
 * What the field says under the boxes, in each intake language. The English is the text; every
 * other language is a machine translation that no reader of the language has confirmed yet
 * (DATE_ENTRY_MESSAGE_KEYS_TO_CONFIRM, and docs/features/date-entry/translations-to-confirm.md,
 * which a reader marks "confirmed by <name>"; dateEntry.test.ts holds the two together).
 * Years are written in ASCII digits, as the year box shows them. `{date}` is the field's first
 * allowed day (minDate), written as day, month name and year (dateEntryDateText).
 */
export const DATE_ENTRY_MESSAGES: Readonly<Record<DateEntryLocale, Readonly<Record<DateEntryMessageKey, string>>>> = {
  en: {
    'no-such-date': 'This date does not exist. Check the day and the month.',
    'in-the-future': 'This date is in the future.',
    'before-1900': 'The year must be 1900 or later.',
    'short-year': 'Type the full year, like 1992.',
    'before-min-date': 'Choose {date} or a later day.',
  },
  ar: {
    'no-such-date': 'هذا التاريخ غير موجود. تحقق من اليوم والشهر.',
    'in-the-future': 'هذا التاريخ في المستقبل.',
    'before-1900': 'يجب أن تكون السنة 1900 أو بعدها.',
    'short-year': 'اكتب السنة كاملة، مثل 1992.',
    'before-min-date': 'اختر {date} أو يومًا بعده.',
  },
  fa: {
    'no-such-date': 'این تاریخ وجود ندارد. روز و ماه را بررسی کنید.',
    'in-the-future': 'این تاریخ در آینده است.',
    'before-1900': 'سال باید 1900 یا بعد از آن باشد.',
    'short-year': 'سال را کامل بنویسید، مثل 1992.',
    'before-min-date': '{date} یا روزی بعد از آن را انتخاب کنید.',
  },
  ps: {
    'no-such-date': 'دا نېټه شتون نه لري. ورځ او میاشت وګورئ.',
    'in-the-future': 'دا نېټه په راتلونکي کې ده.',
    'before-1900': 'کال باید 1900 یا له هغه وروسته وي.',
    'short-year': 'بشپړ کال ولیکئ، لکه 1992.',
    'before-min-date': '{date} یا له هغه وروسته یوه ورځ وټاکئ.',
  },
  tr: {
    'no-such-date': 'Bu tarih mevcut değil. Günü ve ayı kontrol edin.',
    'in-the-future': 'Bu tarih gelecekte.',
    'before-1900': 'Yıl 1900 veya sonrası olmalıdır.',
    'short-year': 'Yılı tam yazın, örneğin 1992.',
    'before-min-date': '{date} veya daha sonraki bir günü seçin.',
  },
  ur: {
    'no-such-date': 'یہ تاریخ موجود نہیں ہے۔ دن اور مہینہ چیک کریں۔',
    'in-the-future': 'یہ تاریخ مستقبل میں ہے۔',
    'before-1900': 'سال 1900 یا اس کے بعد کا ہونا چاہیے۔',
    'short-year': 'پورا سال لکھیں، جیسے 1992۔',
    'before-min-date': '{date} یا اس کے بعد کا کوئی دن منتخب کریں۔',
  },
  es: {
    'no-such-date': 'Esta fecha no existe. Revise el día y el mes.',
    'in-the-future': 'Esta fecha está en el futuro.',
    'before-1900': 'El año debe ser 1900 o posterior.',
    'short-year': 'Escriba el año completo, por ejemplo 1992.',
    'before-min-date': 'Elija el {date} o un día posterior.',
  },
  fr: {
    'no-such-date': "Cette date n'existe pas. Vérifiez le jour et le mois.",
    'in-the-future': 'Cette date est dans le futur.',
    'before-1900': "L'année doit être 1900 ou postérieure.",
    'short-year': "Écrivez l'année complète, par exemple 1992.",
    'before-min-date': 'Choisissez le {date} ou un jour suivant.',
  },
};

/**
 * Messages whose non-English texts are machine translations not yet confirmed by a reader of
 * the language. Remove a key once every language's line in translations-to-confirm.md says
 * "confirmed by <name>".
 */
export const DATE_ENTRY_MESSAGE_KEYS_TO_CONFIRM: readonly DateEntryMessageKey[] = [
  'no-such-date',
  'in-the-future',
  'before-1900',
  'short-year',
  'before-min-date',
];

/**
 * A date as the field's words write it: day, month name and year ("28 December 2026",
 * "28 ديسمبر 2026"), so it reads one way only, like the field itself.
 */
export function dateEntryDateText(date: Date, locale: string | null | undefined): string {
  return `${date.getDate()} ${dateEntryWords(locale).months[date.getMonth()]} ${date.getFullYear()}`;
}

/**
 * A message in the field's language; English for anything else. `values.date` fills `{date}`
 * (the first allowed day, for 'before-min-date').
 */
export function dateEntryMessage(
  problem: DateEntryMessageKey,
  locale: string | null | undefined,
  values: { date?: Date } = {},
): string {
  const messages = (locale && (DATE_ENTRY_MESSAGES as Record<string, Record<DateEntryMessageKey, string>>)[locale]) || DATE_ENTRY_MESSAGES.en;
  const text = messages[problem];
  return values.date ? text.replace('{date}', dateEntryDateText(values.date, locale)) : text;
}

export type DateEntryProblem = 'incomplete' | DateEntryMessageKey;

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
 * The date the three parts name, at local midnight, or why there is none. A year of one to
 * three digits ("92") is "short-year", whatever the other parts hold, so the field can ask for
 * the full year; a year before 1900 is refused (PR-Q13). A field for past dates (birth dates)
 * refuses a day after `today`; today itself is allowed. With `minDate` (a prescription's
 * valid-till date starts at today, PR-Q3) a day before it is refused; minDate's own day, at any
 * hour, is taken.
 */
export function readDateParts(
  parts: DateParts,
  options: { type?: 'past' | 'future'; today: Date; minDate?: Date },
): { date: Date } | { problem: DateEntryProblem } {
  const day = Number(parts.day);
  const year = Number(parts.year);
  if (parts.year.length > 0 && parts.year.length < 4) return { problem: 'short-year' };
  if (!parts.day || !day || parts.month === null || parts.year.length !== 4) {
    return { problem: 'incomplete' };
  }
  // Before the Date is built: new Date(50, 0, 1) would be 1950.
  if (year < DATE_ENTRY_FIRST_YEAR) return { problem: 'before-1900' };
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
  const m = options.minDate;
  if (m && date.getTime() < new Date(m.getFullYear(), m.getMonth(), m.getDate()).getTime()) {
    return { problem: 'before-min-date' };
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

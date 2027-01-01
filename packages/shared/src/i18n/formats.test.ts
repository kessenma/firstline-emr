// packages/shared/src/i18n/formats.test.ts
//
// Kyle on Q2: "I just want to setup some tests to make sure this works and doesn't break."
// Every number format and every date format, in every language: what is shown, and that what
// is shown reads back as the same value (or, for a number, is refused: never another number).
// docs/features/languages, contract.md → Display formats.
import { afterEach, describe, expect, test } from "bun:test";
import {
  ARABIC_MONTH_NAMES,
  ARABIC_MONTH_NAME_SETS,
  DATE_FORMATS,
  DEFAULT_FORMATS,
  NUMBER_FORMATS,
  TIME_FORMATS,
  clinicalDate,
  clinicalDateOr,
  createI18n,
  currentI18n,
  displayNumber,
  formatsOr,
  readShownDate,
  setActiveFormats,
  setActiveI18n,
  shownNumber,
  stripIsolates,
  type DisplayFormats,
  type UiLanguage,
} from "./index";
import { readTypedNumber } from "../visits/typedNumber";

const MONTHS_DE: Record<string, string> = {
  "Jan\u241fmonth": "Jan", "Feb\u241fmonth": "Feb", "Mar\u241fmonth": "Mär", "Apr\u241fmonth": "Apr",
  "May\u241fmonth": "Mai", "Jun\u241fmonth": "Jun", "Jul\u241fmonth": "Jul", "Aug\u241fmonth": "Aug",
  "Sep\u241fmonth": "Sep", "Oct\u241fmonth": "Okt", "Nov\u241fmonth": "Nov", "Dec\u241fmonth": "Dez",
};
const CLOCK_AR: Record<string, string> = { "AM\u241fclock": "ص", "PM\u241fclock": "م" };
const CATALOG: Record<UiLanguage, Record<string, string> | null> = { en: null, de: MONTHS_DE, ar: CLOCK_AR };
const LANGS: UiLanguage[] = ["en", "de", "ar"];

const i18nFor = (lang: UiLanguage, formats: Partial<DisplayFormats> = {}) => createI18n(lang, CATALOG[lang], formats);

afterEach(() => setActiveI18n(null));

describe("the formats themselves", () => {
  test("defaults: decimal point, month by name, 24-hour, Egypt and Gulf month names", () => {
    expect(DEFAULT_FORMATS).toEqual({ number: "point", date: "month", time: "24h", arabicMonths: "gulf" });
    expect(NUMBER_FORMATS).toEqual(["point", "comma", "arabic"]);
    expect(DATE_FORMATS).toEqual(["month", "dmy", "mdy", "iso"]);
    expect(TIME_FORMATS).toEqual(["24h", "12h"]);
    expect(ARABIC_MONTH_NAME_SETS).toEqual(["gulf", "levant", "both"]);
  });

  test("an unknown or missing value falls back to its default, one by one", () => {
    expect(formatsOr(undefined)).toEqual(DEFAULT_FORMATS);
    expect(formatsOr({ number: "comma", date: "weird", time: 12 })).toEqual({ ...DEFAULT_FORMATS, number: "comma" });
    expect(formatsOr({ date: "iso", arabicMonths: "levant" })).toEqual({ ...DEFAULT_FORMATS, date: "iso", arabicMonths: "levant" });
  });

  test("the translator carries them; a translator made without them has the defaults", () => {
    expect(createI18n("en").formats).toEqual(DEFAULT_FORMATS);
    expect(createI18n("de", MONTHS_DE, { date: "dmy" }).formats).toEqual({ ...DEFAULT_FORMATS, date: "dmy" });
    expect(currentI18n().formats).toEqual(DEFAULT_FORMATS);
  });

  test("setActiveFormats keeps the language and its catalog", () => {
    setActiveI18n(createI18n("de", MONTHS_DE));
    setActiveFormats({ ...DEFAULT_FORMATS, number: "comma" });
    expect(currentI18n().lang).toBe("de");
    expect(currentI18n().formats.number).toBe("comma");
    expect(clinicalDate("2026-03-04")).toBe("4 Mär 2026");
    expect(displayNumber(1.5)).toBe("1,5");
  });
});

// ── Numbers ──────────────────────────────────────────────────────────────────────────────

/** value, then how each format shows it */
const NUMBERS: [number, string, string, string][] = [
  [0, "0", "0", "٠"],
  [1.5, "1.5", "1,5", "١٫٥"],
  [-0.25, "-0.25", "-0,25", "-٠٫٢٥"],
  [36.8, "36.8", "36,8", "٣٦٫٨"],
  [120, "120", "120", "١٢٠"],
  [0.05, "0.05", "0,05", "٠٫٠٥"],
  [1500, "1500", "1500", "١٥٠٠"],
  [12.5, "12.5", "12,5", "١٢٫٥"],
  [2.125, "2.125", "2,125", "٢٫١٢٥"],
  [1234.5678, "1234.5678", "1234,5678", "١٢٣٤٫٥٦٧٨"],
];
const COLUMN = { point: 1, comma: 2, arabic: 3 } as const;

describe("a clinical number in every format and language", () => {
  for (const lang of LANGS) {
    for (const format of NUMBER_FORMATS) {
      test(`${lang}, ${format}: shown as the format writes it`, () => {
        const i18n = i18nFor(lang, { number: format });
        for (const row of NUMBERS) {
          expect(displayNumber(row[0], undefined, i18n)).toBe(row[COLUMN[format]]);
        }
      });

      test(`${lang}, ${format}: what is shown reads back as the same number, or is refused`, () => {
        const i18n = i18nFor(lang, { number: format });
        for (const [value] of NUMBERS) {
          const shown = displayNumber(value, undefined, i18n);
          const read = readTypedNumber(shown);
          if (read.ok) {
            expect(read.value).toBe(value);
          } else {
            // Never another number: only a value that could be read two ways is refused, as
            // unclear (the reader asks for a plain number then).
            expect(read.unclear).toBe(true);
          }
        }
      });
    }
  }

  test("the refusals are exactly the three-decimal values shown with a point or a comma", () => {
    const refused: string[] = [];
    for (const format of NUMBER_FORMATS) {
      for (const [value] of NUMBERS) {
        const shown = displayNumber(value, undefined, i18nFor("en", { number: format }));
        if (!readTypedNumber(shown).ok) refused.push(`${format} ${shown}`);
      }
    }
    expect(refused).toEqual(["point 2.125", "comma 2,125"]);
  });

  test("rounding happens before the format", () => {
    expect(displayNumber(1.005, 2, i18nFor("en", { number: "comma" }))).toBe("1,01");
    expect(displayNumber(98.66, 1, i18nFor("ar", { number: "arabic" }))).toBe("٩٨٫٧");
  });

  test("not a number shows nothing; shownNumber leaves text that is not one number alone", () => {
    expect(displayNumber(Number.NaN)).toBe("");
    expect(shownNumber("120/80", "comma")).toBe("120/80");
    expect(shownNumber("n/a", "arabic")).toBe("n/a");
    expect(shownNumber("2.5", "arabic")).toBe("٢٫٥");
  });

  test("the strict reader does not look at the setting: 2,500 is refused for everyone", () => {
    for (const lang of LANGS) {
      for (const format of NUMBER_FORMATS) {
        setActiveI18n(i18nFor(lang, { number: format }));
        expect(readTypedNumber("2,500")).toMatchObject({ ok: false, unclear: true });
      }
    }
  });
});

// ── Dates ────────────────────────────────────────────────────────────────────────────────

// 4 March 2026, 14:05 on this computer's clock; and a calendar date with no time.
const MOMENT = new Date(2026, 2, 4, 14, 5);
const CAL = "2026-03-04";

const MONTH_SHOWN = {
  en: "Mar",
  de: "Mär",
  ar: { gulf: "مارس", levant: "آذار", both: "آذار / مارس" },
} as const;

function expectedDate(lang: UiLanguage, date: string, arabicMonths: keyof typeof MONTH_SHOWN.ar): string {
  if (date === "dmy") return "04.03.2026";
  if (date === "mdy") return "03/04/2026";
  if (date === "iso") return "2026-03-04";
  const name = lang === "ar" ? MONTH_SHOWN.ar[arabicMonths] : MONTH_SHOWN[lang];
  return `4 ${name} 2026`;
}
function expectedTime(lang: UiLanguage, time: string): string {
  if (time === "24h") return "14:05";
  return lang === "ar" ? "2:05 م" : "2:05 PM";
}
const arabicDigits = (s: string) => s.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));

describe("a clinical date in every format and language", () => {
  for (const lang of LANGS) {
    const sets = lang === "ar" ? ARABIC_MONTH_NAME_SETS : (["gulf"] as const);
    for (const date of DATE_FORMATS) {
      for (const time of TIME_FORMATS) {
        for (const arabicMonths of sets) {
          for (const number of ["point", "arabic"] as const) {
            const label = `${lang}, ${date}, ${time}${lang === "ar" ? `, ${arabicMonths}` : ""}, ${number} digits`;
            const formats = { date, time, arabicMonths, number };
            const digits = (s: string) => (number === "arabic" ? arabicDigits(s) : s);

            test(`${label}: shown`, () => {
              const i18n = i18nFor(lang, formats);
              const day = expectedDate(lang, date, arabicMonths);
              expect(stripIsolates(clinicalDate(CAL, "date", i18n))).toBe(digits(day));
              expect(stripIsolates(clinicalDate(MOMENT, "date", i18n))).toBe(digits(day));
              expect(stripIsolates(clinicalDate(MOMENT, "dateTime", i18n))).toBe(digits(`${day}, ${expectedTime(lang, time)}`));
              expect(stripIsolates(clinicalDate(MOMENT, "time", i18n))).toBe(digits(expectedTime(lang, time)));
              // A calendar date has no time: dateTime shows the day only.
              expect(stripIsolates(clinicalDate(CAL, "dateTime", i18n))).toBe(digits(day));
            });

            test(`${label}: reads back as the same day and minute`, () => {
              const i18n = i18nFor(lang, formats);
              expect(readShownDate(clinicalDate(CAL, "date", i18n), i18n)).toEqual({ year: 2026, month: 3, day: 4 });
              expect(readShownDate(clinicalDate(MOMENT, "dateTime", i18n), i18n)).toEqual({
                year: 2026, month: 3, day: 4, hour: 14, minute: 5,
              });
            });
          }
        }
      }
    }
  }

  test("every day of a year reads back in every format (month names, 12-hour midnight and noon)", () => {
    for (const lang of LANGS) {
      for (const date of DATE_FORMATS) {
        for (const time of TIME_FORMATS) {
          for (const arabicMonths of ARABIC_MONTH_NAME_SETS) {
            const i18n = i18nFor(lang, { date, time, arabicMonths });
            for (let d = 0; d < 366; d += 1) {
              const at = new Date(2028, 0, 1 + d, d % 24, (d * 7) % 60);
              const back = readShownDate(clinicalDate(at, "dateTime", i18n), i18n);
              expect(back).toEqual({
                year: at.getFullYear(), month: at.getMonth() + 1, day: at.getDate(), hour: at.getHours(), minute: at.getMinutes(),
              });
            }
          }
        }
      }
    }
  });

  test("English with no setting keeps the text handed in until PR 8 (Q12 lands there)", () => {
    expect(clinicalDateOr(MOMENT.toLocaleDateString("en-US"), MOMENT)).toBe(MOMENT.toLocaleDateString("en-US"));
    expect(clinicalDateOr(MOMENT.toLocaleString("en-US"), MOMENT, "dateTime")).toBe(MOMENT.toLocaleString("en-US"));
    expect(clinicalDateOr(MOMENT.toLocaleTimeString("en-US"), MOMENT, "time")).toBe(MOMENT.toLocaleTimeString("en-US"));
    // The clinical form itself is ready for it.
    expect(clinicalDate(MOMENT)).toBe("4 Mar 2026");
    expect(clinicalDate(MOMENT, "dateTime")).toBe("4 Mar 2026, 14:05");
  });

  test("the English text handed in is no longer shown in any language", () => {
    for (const lang of LANGS) {
      setActiveI18n(i18nFor(lang, { date: "iso" }));
      expect(stripIsolates(clinicalDateOr("3/4/2026", MOMENT))).toBe("2026-03-04");
    }
  });

  test("Arabic month names: the table is CLDR's, as Intl gives it for ar-EG and ar-SY", () => {
    const fromIntl = (locale: string) => {
      const f = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC", calendar: "gregory" });
      return Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2026, i, 15))));
    };
    expect([...ARABIC_MONTH_NAMES.gulf]).toEqual(fromIntl("ar-EG"));
    expect([...ARABIC_MONTH_NAMES.levant]).toEqual(fromIntl("ar-SY"));
    expect(ARABIC_MONTH_NAMES.levant[0]).toBe("كانون الثاني");
    expect(ARABIC_MONTH_NAMES.gulf[0]).toBe("يناير");
  });

  test("both sets: Levant first, then Egypt and Gulf, as Kyle's board wrote it", () => {
    const i18n = i18nFor("ar", { arabicMonths: "both" });
    expect(stripIsolates(clinicalDate("2026-01-09", "date", i18n))).toBe("9 كانون الثاني / يناير 2026");
  });

  test("the month set changes Arabic only", () => {
    for (const lang of ["en", "de"] as const) {
      expect(clinicalDate(CAL, "date", i18nFor(lang, { arabicMonths: "levant" }))).toBe(clinicalDate(CAL, "date", i18nFor(lang)));
    }
  });

  test("not a date: nothing shown, nothing read", () => {
    expect(clinicalDate("not a date", "date", i18nFor("en"))).toBe("");
    expect(readShownDate("", i18nFor("en"))).toBeNull();
    expect(readShownDate("31.02.2026", i18nFor("en", { date: "dmy" }))).toBeNull();
    expect(readShownDate("4 Mar 2026", i18nFor("en", { date: "iso" }))).toBeNull();
  });
});

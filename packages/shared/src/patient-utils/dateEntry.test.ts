// Entering a date as day, month by name and year (Q19).
//
// The shared date field read typed digits month first: 10.01.1992, typed day first as in
// Germany and most Arab countries, was stored as 1 October 1992, and Arabic digits were dropped.
// Kyle's answer: show the month by name, in every language, so the entry cannot be read two
// ways. What is stored stays the same ("YYYY-MM-DD" for a date of birth).

import { describe, expect, test } from "bun:test";
import {
  asciiDigits,
  dateEntryWords,
  DATE_ENTRY_LOCALES,
  DATE_ENTRY_LOCALE_BY_LANGUAGE,
  DATE_ENTRY_MESSAGES,
  datePartsFromDate,
  localDateToDateOnly,
  readDateParts,
  readDayPart,
  readYearPart,
} from "./index";

const TODAY = new Date(2026, 11, 24); // 24 December 2026, local midnight

describe("the words the field shows", () => {
  test("every intake language has twelve month names and three field names, from CLDR", () => {
    expect([...DATE_ENTRY_LOCALES]).toEqual(["en", "ar", "fa", "ps", "tr", "ur", "es", "fr"]);
    for (const locale of DATE_ENTRY_LOCALES) {
      const words = dateEntryWords(locale);
      // The table is CLDR's text, as this runtime's Intl (ICU) gives it: Gregorian month names
      // (Farsi's own default calendar is not the Gregorian one) and the date field names.
      const fmt = new Intl.DateTimeFormat(`${locale}-u-ca-gregory`, { month: "long", timeZone: "UTC" });
      expect(words.months).toEqual(
        Array.from({ length: 12 }, (_, i) => fmt.format(new Date(Date.UTC(2000, i, 15)))),
      );
      const names = new Intl.DisplayNames([locale], { type: "dateTimeField" });
      expect([words.day, words.month, words.year]).toEqual([names.of("day"), names.of("month"), names.of("year")]);
      expect(new Set(words.months).size).toBe(12);
    }
  });

  test("the month names of a few languages, word for word", () => {
    expect(dateEntryWords("en").months[0]).toBe("January");
    expect(dateEntryWords("ar").months[0]).toBe("يناير");
    expect(dateEntryWords("fa").months[9]).toBe("اکتبر");
    expect(dateEntryWords("ps").months[4]).toBe("مۍ");
  });

  test("an intake language name gives its locale; anything else is English", () => {
    expect(DATE_ENTRY_LOCALE_BY_LANGUAGE).toEqual({
      English: "en",
      Arabic: "ar",
      Farsi: "fa",
      Pashto: "ps",
      Turkish: "tr",
      Urdu: "ur",
      Spanish: "es",
      French: "fr",
    });
    expect(dateEntryWords(undefined).months[0]).toBe("January");
    expect(dateEntryWords("xx").months[0]).toBe("January");
  });
});

describe("reading what is typed in the day and year boxes", () => {
  test("Arabic-Indic and Persian digits are read", () => {
    expect(asciiDigits("١٠")).toBe("10");
    expect(asciiDigits("۱۹۹۲")).toBe("1992");
    expect(readDayPart("١٠")).toBe("10");
    expect(readYearPart("۱۹۹۲")).toBe("1992");
  });

  test("anything but digits is dropped, and the boxes take two and four digits", () => {
    expect(readDayPart("1a0b")).toBe("10");
    expect(readDayPart("123")).toBe("12");
    expect(readYearPart("19921")).toBe("1992");
    expect(readYearPart("19.9")).toBe("199");
  });
});

describe("a date from day, month and year", () => {
  const past = { type: "past" as const, today: TODAY };

  test("the day stays the day: 10 / January / 1992 is 10 January, never 1 October", () => {
    const r = readDateParts({ day: "10", month: 0, year: "1992" }, past);
    expect("date" in r && localDateToDateOnly(r.date)).toBe("1992-01-10");
  });

  test("a day typed with one digit or Arabic digits reads the same", () => {
    const a = readDateParts({ day: "1", month: 9, year: "1992" }, past);
    expect("date" in a && localDateToDateOnly(a.date)).toBe("1992-10-01");
    const b = readDateParts({ day: readDayPart("١٠"), month: 0, year: readYearPart("١٩٩٢") }, past);
    expect("date" in b && localDateToDateOnly(b.date)).toBe("1992-01-10");
  });

  test("a part missing is incomplete, with no message", () => {
    for (const parts of [
      { day: "", month: 0, year: "1992" },
      { day: "10", month: null, year: "1992" },
      { day: "10", month: 0, year: "199" },
      { day: "0", month: 0, year: "1992" },
    ]) {
      expect(readDateParts(parts, past)).toEqual({ problem: "incomplete" });
    }
  });

  test("a day the month does not have is refused", () => {
    expect(readDateParts({ day: "31", month: 1, year: "1992" }, past)).toEqual({ problem: "no-such-date" });
    expect(readDateParts({ day: "29", month: 1, year: "2023" }, past)).toEqual({ problem: "no-such-date" });
    expect(readDateParts({ day: "32", month: 0, year: "1992" }, past)).toEqual({ problem: "no-such-date" });
    const leap = readDateParts({ day: "29", month: 1, year: "2024" }, past);
    expect("date" in leap && localDateToDateOnly(leap.date)).toBe("2024-02-29");
  });

  test("for a date in the past (a birth date), tomorrow is refused and today is not", () => {
    expect(readDateParts({ day: "25", month: 11, year: "2026" }, past)).toEqual({ problem: "in-the-future" });
    expect(readDateParts({ day: "1", month: 0, year: "2030" }, past)).toEqual({ problem: "in-the-future" });
    const today = readDateParts({ day: "24", month: 11, year: "2026" }, past);
    expect("date" in today && localDateToDateOnly(today.date)).toBe("2026-12-24");
  });

  test("a field for future dates (a valid-till date) takes any real date", () => {
    const r = readDateParts({ day: "10", month: 0, year: "2027" }, { type: "future", today: TODAY });
    expect("date" in r && localDateToDateOnly(r.date)).toBe("2027-01-10");
  });

  test("the messages are plain English sentences, waiting for a translation", () => {
    expect(DATE_ENTRY_MESSAGES).toEqual({
      "no-such-date": "This date does not exist. Check the day and the month.",
      "in-the-future": "This date is in the future.",
    });
  });
});

describe("showing a stored date in the three parts", () => {
  test("a date becomes day, month index and year, and back", () => {
    expect(datePartsFromDate(new Date(1992, 0, 10))).toEqual({ day: "10", month: 0, year: "1992" });
    const back = readDateParts(datePartsFromDate(new Date(1999, 4, 14)), { type: "past", today: TODAY });
    expect("date" in back && localDateToDateOnly(back.date)).toBe("1999-05-14");
  });
});

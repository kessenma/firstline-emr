// Entering a date as day, month by name and year (Q19).
//
// The shared date field read typed digits month first: 10.01.1992, typed day first as in
// Germany and most Arab countries, was stored as 1 October 1992, and Arabic digits were dropped.
// Kyle's answer: show the month by name, in every language, so the entry cannot be read two
// ways. What is stored stays the same ("YYYY-MM-DD" for a date of birth).

import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import {
  asciiDigits,
  dateEntryDateText,
  dateEntryMessage,
  dateEntryMonthLabels,
  dateEntryWords,
  DATE_ENTRY_LOCALES,
  DATE_ENTRY_LOCALE_BY_LANGUAGE,
  DATE_ENTRY_MESSAGES,
  DATE_ENTRY_MESSAGE_KEYS_TO_CONFIRM,
  type DateEntryMessageKey,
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

  test("each month is listed by its number and its name, in every language (PR-Q11, PR-Q12)", () => {
    expect(dateEntryMonthLabels("ar")[0]).toBe("1 · يناير");
    expect(dateEntryMonthLabels("fa")[0]).toBe("1 · ژانویه");
    expect(dateEntryMonthLabels("en")).toEqual([
      "1 · January", "2 · February", "3 · March", "4 · April", "5 · May", "6 · June",
      "7 · July", "8 · August", "9 · September", "10 · October", "11 · November", "12 · December",
    ]);
    for (const locale of DATE_ENTRY_LOCALES) {
      const months = dateEntryWords(locale).months;
      expect(dateEntryMonthLabels(locale)).toEqual(months.map((name, i) => `${i + 1} · ${name}`));
    }
    expect(dateEntryMonthLabels(undefined)[11]).toBe("12 · December");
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
      { day: "10", month: null, year: "" },
      { day: "0", month: 0, year: "1992" },
    ]) {
      expect(readDateParts(parts, past)).toEqual({ problem: "incomplete" });
    }
  });

  test("a year of fewer than four digits asks for the full year (PR-Q13)", () => {
    expect(readDateParts({ day: "10", month: 0, year: "92" }, past)).toEqual({ problem: "short-year" });
    expect(readDateParts({ day: "", month: null, year: "92" }, past)).toEqual({ problem: "short-year" });
    expect(readDateParts({ day: "10", month: 0, year: "199" }, past)).toEqual({ problem: "short-year" });
    expect(readDateParts({ day: "10", month: 0, year: "9" }, past)).toEqual({ problem: "short-year" });
    expect(dateEntryMessage("short-year", "en")).toBe("Type the full year, like 1992.");
  });

  test("a year before 1900 is refused; 1900 is taken (PR-Q13)", () => {
    expect(readDateParts({ day: "1", month: 0, year: "0100" }, past)).toEqual({ problem: "before-1900" });
    expect(readDateParts({ day: "31", month: 11, year: "1899" }, past)).toEqual({ problem: "before-1900" });
    // Would be 1950 if it reached new Date(50, ...).
    expect(readDateParts({ day: "1", month: 0, year: "0050" }, past)).toEqual({ problem: "before-1900" });
    expect(readDateParts({ day: "1", month: 0, year: "1850" }, { type: "future", today: TODAY })).toEqual({
      problem: "before-1900",
    });
    const first = readDateParts({ day: "1", month: 0, year: "1900" }, past);
    expect("date" in first && localDateToDateOnly(first.date)).toBe("1900-01-01");
    const last = readDateParts({ day: "31", month: 11, year: "1900" }, past);
    expect("date" in last && localDateToDateOnly(last.date)).toBe("1900-12-31");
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

  test("the English messages, word for word", () => {
    expect(DATE_ENTRY_MESSAGES.en).toEqual({
      "no-such-date": "This date does not exist. Check the day and the month.",
      "in-the-future": "This date is in the future.",
      "before-1900": "The year must be 1900 or later.",
      "short-year": "Type the full year, like 1992.",
      "before-min-date": "Choose {date} or a later day.",
    });
  });

  // A prescription's valid-till date starts at today (PR-Q3): a day typed before the first day
  // allowed is not stored, and the field says which day is the first one.
  test("with a first day allowed, earlier days are refused and that day itself is taken at any hour", () => {
    const minDate = new Date(2026, 11, 28, 23, 59);
    const future = { type: "future" as const, today: TODAY, minDate };
    expect(readDateParts({ day: "27", month: 11, year: "2026" }, future)).toEqual({ problem: "before-min-date" });
    expect(readDateParts({ day: "1", month: 0, year: "2001" }, future)).toEqual({ problem: "before-min-date" });
    const first = readDateParts({ day: "28", month: 11, year: "2026" }, future);
    expect("date" in first && localDateToDateOnly(first.date)).toBe("2026-12-28");
    const later = readDateParts({ day: "10", month: 0, year: "2027" }, future);
    expect("date" in later && localDateToDateOnly(later.date)).toBe("2027-01-10");
  });

  test("the other problems still come first: a missing part, a short year, a day the month lacks", () => {
    const future = { type: "future" as const, today: TODAY, minDate: new Date(2026, 11, 28) };
    expect(readDateParts({ day: "", month: 0, year: "2001" }, future)).toEqual({ problem: "incomplete" });
    expect(readDateParts({ day: "1", month: 0, year: "20" }, future)).toEqual({ problem: "short-year" });
    expect(readDateParts({ day: "31", month: 1, year: "2001" }, future)).toEqual({ problem: "no-such-date" });
    expect(readDateParts({ day: "1", month: 0, year: "1899" }, future)).toEqual({ problem: "before-1900" });
  });

  test("the message names the first day by day, month name and year, in the field's language", () => {
    const minDate = new Date(2026, 11, 28, 15, 30);
    expect(dateEntryDateText(minDate, "en")).toBe("28 December 2026");
    expect(dateEntryMessage("before-min-date", "en", { date: minDate })).toBe("Choose 28 December 2026 or a later day.");
    expect(dateEntryMessage("before-min-date", "ar", { date: minDate })).toBe("اختر 28 ديسمبر 2026 أو يومًا بعده.");
    expect(dateEntryMessage("before-min-date", "xx", { date: minDate })).toBe("Choose 28 December 2026 or a later day.");
    // A message without {date} is unchanged by a date.
    expect(dateEntryMessage("short-year", "en", { date: minDate })).toBe("Type the full year, like 1992.");
  });
});

describe("showing a stored date in the three parts", () => {
  test("a date becomes day, month index and year, and back", () => {
    expect(datePartsFromDate(new Date(1992, 0, 10))).toEqual({ day: "10", month: 0, year: "1992" });
    const back = readDateParts(datePartsFromDate(new Date(1999, 4, 14)), { type: "past", today: TODAY });
    expect("date" in back && localDateToDateOnly(back.date)).toBe("1999-05-14");
  });
});

// The messages in the other languages are machine translations. Each line in
// docs/features/date-entry/translations-to-confirm.md is the text the app shows, and says
// "not confirmed" until a reader of the language confirms it ("confirmed by <name>").
describe("the messages in every language, and which wait for a reader", () => {
  const LANGUAGE_BY_LOCALE = Object.fromEntries(
    Object.entries(DATE_ENTRY_LOCALE_BY_LANGUAGE).map(([language, locale]) => [locale, language]),
  );
  const KEYS = Object.keys(DATE_ENTRY_MESSAGES.en) as DateEntryMessageKey[];
  const file = readFileSync(
    join(import.meta.dir, "../../../../docs/features/date-entry/translations-to-confirm.md"),
    "utf8",
  );
  const rows: { key: string; language: string; text: string; status: string }[] = [];
  const english: Record<string, string> = {};
  let key: string | null = null;
  // Only the messages: the switch's label, further down, is monthNames.test.ts's.
  let inMessages = false;
  for (const line of file.split("\n")) {
    if (line.startsWith("## ")) inMessages = line === "## The messages";
    const heading = /^### `([^`]+)`$/.exec(line);
    if (heading) key = heading[1];
    else if (line.startsWith("## ")) key = null;
    if (!key || !inMessages) continue;
    const said = /^- English: (.+)$/.exec(line);
    if (said) english[key] = said[1];
    if (!line.startsWith("| ")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 4 || cells[0] === "Language" || cells[0].startsWith("---")) continue;
    rows.push({ key, language: cells[0], text: cells[1], status: cells[2] });
  }

  test("every language has every message, and each differs from the English", () => {
    for (const locale of DATE_ENTRY_LOCALES) {
      expect(Object.keys(DATE_ENTRY_MESSAGES[locale]).sort()).toEqual([...KEYS].sort());
      for (const k of KEYS) {
        expect(DATE_ENTRY_MESSAGES[locale][k].length).toBeGreaterThan(0);
        if (locale !== "en") expect(DATE_ENTRY_MESSAGES[locale][k]).not.toBe(DATE_ENTRY_MESSAGES.en[k]);
        expect(dateEntryMessage(k, locale)).toBe(DATE_ENTRY_MESSAGES[locale][k]);
      }
    }
    expect(dateEntryMessage("before-1900", "xx")).toBe(DATE_ENTRY_MESSAGES.en["before-1900"]);
    expect(dateEntryMessage("before-1900", undefined)).toBe(DATE_ENTRY_MESSAGES.en["before-1900"]);
  });

  test("the file lists each message once per other language, with the text the app shows", () => {
    const wanted = KEYS.flatMap((k) =>
      DATE_ENTRY_LOCALES.filter((l) => l !== "en").map((l) => `${k} ${LANGUAGE_BY_LOCALE[l]}`),
    ).sort();
    expect(rows.map((row) => `${row.key} ${row.language}`).sort()).toEqual(wanted);
    for (const k of KEYS) expect(english[k]).toBe(DATE_ENTRY_MESSAGES.en[k]);
    for (const row of rows) {
      const locale = DATE_ENTRY_LOCALE_BY_LANGUAGE[row.language];
      expect(`${row.key} ${row.language}: ${row.text}`).toBe(
        `${row.key} ${row.language}: ${DATE_ENTRY_MESSAGES[locale][row.key as DateEntryMessageKey]}`,
      );
    }
  });

  test("a message is marked to confirm in the code while any of its lines is not confirmed", () => {
    for (const row of rows) expect(row.status).toMatch(/^(not confirmed|confirmed by \S.*)$/);
    const waiting = [...new Set(rows.filter((row) => row.status === "not confirmed").map((row) => row.key))].sort();
    expect([...DATE_ENTRY_MESSAGE_KEYS_TO_CONFIRM].sort()).toEqual(waiting);
  });
});

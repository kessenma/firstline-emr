// Month names per form and the patient's switch (open-prs board, PR-Q20).
//
// Kyle's answer: "an admin setting per form plus a patient switch". Arabic fields can show the
// Egyptian and Gulf names (CLDR ar, PR #81's default), the Levantine and Iraqi names
// (كانون الثاني…), or, since PR-Q24, the Algerian and Tunisian names (جانفي…) and the Moroccan
// names (يوليوز, غشت…); Farsi fields the Iranian names (CLDR fa) or the Afghan Dari names (جنوری…);
// any field numbers only. The month's number always stays next to the name.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import {
  DATE_ENTRY_LOCALES,
  DATE_ENTRY_LOCALE_BY_LANGUAGE,
  DATE_FORMS,
  DATE_FORM_TEXT,
  DEFAULT_FORM_MONTH_NAMES,
  DEFAULT_MONTH_NAME_SETTINGS,
  MONTH_NAMES_LABEL,
  MONTH_NAMES_LABEL_TO_CONFIRM,
  MONTH_NAME_SETS,
  MONTH_NAME_SET_SOURCE,
  MONTH_NAME_SET_TEXT,
  dateEntryMonthLabels,
  dateEntryWords,
  mergeMonthNames,
  monthLabels,
  monthNameSetChoices,
  monthNameSetFor,
  monthNameSetSample,
  monthNameSetShown,
  monthNameSettingsOr,
  monthSampleMonths,
  monthNamesDir,
  FORM_MONTH_NAME_CHOICES,
  monthNames,
  monthNamesLabel,
  storedMonthNames,
  validateMonthNames,
  type NamedMonthNameSet,
} from "./index";

const cldrMonths = (locale: string) => {
  const fmt = new Intl.DateTimeFormat(`${locale}-u-ca-gregory`, { month: "long", timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(Date.UTC(2000, i, 15))));
};

describe("the name sets", () => {
  test("every set's names are CLDR's, as this runtime's Intl gives them", () => {
    for (const set of MONTH_NAME_SETS) {
      if (set === "numbers") {
        expect(monthNames(set)).toBeNull();
        continue;
      }
      const names = monthNames(set)!;
      expect([...names]).toEqual(cldrMonths(MONTH_NAME_SET_SOURCE[set as NamedMonthNameSet]));
      expect(new Set(names).size).toBe(12);
    }
  });

  test("the Levantine and Iraqi names are the same in Syria, Lebanon, Jordan, Iraq and Palestine", () => {
    for (const locale of ["ar-SY", "ar-LB", "ar-JO", "ar-IQ", "ar-PS"]) {
      expect(cldrMonths(locale)).toEqual([...monthNames("ar-levant")!]);
    }
    expect(monthNames("ar-levant")![0]).toBe("كانون الثاني");
    expect(monthNames("ar-levant")![1]).toBe("شباط");
    expect(monthNames("fa-af")![0]).toBe("جنوری");
    expect(monthNames("fa-af")![1]).toBe("فبروری");
  });

  test("the Maghreb names: Algeria and Tunisia share one set, Morocco has its own (PR-Q24)", () => {
    expect(cldrMonths("ar-TN")).toEqual([...monthNames("ar-dz")!]);
    expect(cldrMonths("ar-DZ")).toEqual([...monthNames("ar-dz")!]);
    expect(cldrMonths("ar-MA")).toEqual([...monthNames("ar-ma")!]);
    expect(monthNames("ar-dz")!.slice(0, 2)).toEqual(["جانفي", "فيفري"]);
    expect(monthNames("ar-dz")![6]).toBe("جويلية");
    expect(monthNames("ar-ma")!.slice(6, 9)).toEqual(["يوليوز", "غشت", "شتنبر"]);
    // Every Arabic set differs from every other: two sets, not one, for the Maghreb.
    const arabic = FORM_MONTH_NAME_CHOICES.arabic.map((set) => monthNames(set)!.join(","));
    expect(new Set(arabic).size).toBe(4);
  });

  test("the eight intake languages' sets are PR #81's names, unchanged", () => {
    for (const locale of DATE_ENTRY_LOCALES) {
      expect(monthNames(locale)).toEqual(dateEntryWords(locale).months);
      expect(monthLabels(locale)).toEqual(dateEntryMonthLabels(locale));
    }
  });

  test("labels: the number, then the name; numbers only is the number alone", () => {
    expect(monthLabels("ar-levant").slice(0, 3)).toEqual(["1 · كانون الثاني", "2 · شباط", "3 · آذار"]);
    expect(monthLabels("ar-levant")[11]).toBe("12 · كانون الأول");
    expect(monthLabels("fa-af").slice(0, 2)).toEqual(["1 · جنوری", "2 · فبروری"]);
    expect(monthLabels("ar-dz")[0]).toBe("1 · جانفي");
    expect(monthLabels("ar-ma")[7]).toBe("8 · غشت");
    expect(monthLabels("numbers")).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
  });

  test("the switch writes each set as its first three months", () => {
    expect(monthNameSetSample("ar")).toBe("يناير / فبراير / مارس…");
    expect(monthNameSetSample("ar-levant")).toBe("كانون الثاني / شباط / آذار…");
    expect(monthNameSetSample("fa-af")).toBe("جنوری / فبروری / مارچ…");
    expect(monthNameSetSample("numbers")).toBe("1 / 2 / 3…");
  });

  test("the switch's choices on one field never read the same: May to July in Arabic", () => {
    // The Moroccan names start like the Egyptian and Gulf ones (يناير / فبراير / مارس).
    expect(monthNames("ar-ma")!.slice(0, 3)).toEqual(monthNames("ar")!.slice(0, 3));
    expect(monthSampleMonths(monthNameSetChoices("ar"))).toEqual([4, 5, 6]);
    expect(monthSampleMonths(monthNameSetChoices("fa"))).toEqual([0, 1, 2]);
    expect(monthSampleMonths(monthNameSetChoices("en"))).toEqual([0, 1, 2]);
    const ar = monthNameSetChoices("ar");
    expect(ar.map((set) => monthNameSetSample(set, ar))).toEqual([
      "مايو / يونيو / يوليو…",
      "أيار / حزيران / تموز…",
      "ماي / جوان / جويلية…",
      "ماي / يونيو / يوليوز…",
      "1 / 2 / 3…",
    ]);
    for (const locale of [...DATE_ENTRY_LOCALES, undefined]) {
      const choices = monthNameSetChoices(locale);
      const samples = choices.map((set) => monthNameSetSample(set, choices));
      expect(new Set(samples).size).toBe(choices.length);
    }
  });

  test("month choices read right to left in Arabic, Farsi, Pashto and Urdu", () => {
    expect(["ar", "fa", "ps", "ur"].map(monthNamesDir)).toEqual(["rtl", "rtl", "rtl", "rtl"]);
    expect(["en", "tr", "es", "fr", undefined, "xx"].map(monthNamesDir)).toEqual(["ltr", "ltr", "ltr", "ltr", "ltr", "ltr"]);
  });

  test("the switch offers the language's own sets, then numbers only", () => {
    expect(monthNameSetChoices("ar")).toEqual(["ar", "ar-levant", "ar-dz", "ar-ma", "numbers"]);
    expect(monthNameSetChoices("fa")).toEqual(["fa", "fa-af", "numbers"]);
    expect(monthNameSetChoices("ps")).toEqual(["ps", "numbers"]);
    expect(monthNameSetChoices("en")).toEqual(["en", "numbers"]);
    expect(monthNameSetChoices(undefined)).toEqual(["en", "numbers"]);
    expect(monthNameSetChoices("xx")).toEqual(["en", "numbers"]);
    for (const set of MONTH_NAME_SETS) expect(MONTH_NAME_SET_TEXT[set].length).toBeGreaterThan(0);
  });
});

describe("a form's setting", () => {
  test("nothing set is today's behaviour: CLDR's default names in every language", () => {
    for (const locale of DATE_ENTRY_LOCALES) {
      expect(monthNameSetFor(locale, undefined)).toBe(locale);
      expect(monthNameSetFor(locale, DEFAULT_FORM_MONTH_NAMES)).toBe(locale);
    }
    expect(monthNameSetFor(undefined, undefined)).toBe("en");
    expect(monthNameSettingsOr({})).toEqual(DEFAULT_MONTH_NAME_SETTINGS);
    expect(monthNameSettingsOr(null)).toEqual(DEFAULT_MONTH_NAME_SETTINGS);
  });

  test("Arabic and Farsi follow the form's choice; other languages keep their names", () => {
    const s = { show: "names", arabic: "ar-levant", farsi: "fa-af" } as const;
    expect(monthNameSetFor("ar", s)).toBe("ar-levant");
    expect(monthNameSetFor("fa", s)).toBe("fa-af");
    expect(monthNameSetFor("ps", s)).toBe("ps");
    expect(monthNameSetFor("ar", { arabic: "ar-dz" })).toBe("ar-dz");
    expect(monthNameSetFor("ar", { arabic: "ar-ma" })).toBe("ar-ma");
    expect(monthNameSetFor("fa", { arabic: "ar-ma" })).toBe("fa");
    expect(monthNameSetFor("en", s)).toBe("en");
  });

  test("numbers only wins in every language", () => {
    for (const locale of [...DATE_ENTRY_LOCALES, undefined]) {
      expect(monthNameSetFor(locale, { show: "numbers", arabic: "ar-levant" })).toBe("numbers");
    }
  });

  test("the person filling the form switches; a set the field doesn't offer is ignored", () => {
    const admin = { arabic: "ar-levant" } as const;
    expect(monthNameSetShown("ar", admin, null)).toBe("ar-levant");
    expect(monthNameSetShown("ar", admin, "ar")).toBe("ar");
    expect(monthNameSetShown("ar", admin, "numbers")).toBe("numbers");
    expect(monthNameSetShown("ar", admin, "ar-dz")).toBe("ar-dz");
    expect(monthNameSetShown("ar", admin, "ar-ma")).toBe("ar-ma");
    expect(monthNameSetShown("fa", undefined, "ar-ma")).toBe("fa");
    expect(monthNameSetShown("ar", { show: "numbers" }, "ar-levant")).toBe("ar-levant");
    // Farsi names on an Arabic field, or Levantine names on an English one: not offered.
    expect(monthNameSetShown("ar", admin, "fa-af")).toBe("ar-levant");
    expect(monthNameSetShown("en", undefined, "ar-levant")).toBe("en");
  });

  test("a stored value is read with junk dropped and defaults filled in", () => {
    const read = monthNameSettingsOr({
      patient_intake: { arabic: "ar-levant", farsi: "klingon" },
      profile: { show: "numbers", extra: true },
      no_such_form: { show: "numbers" },
      sign_up: "numbers",
    });
    expect(read.patient_intake).toEqual({ show: "names", arabic: "ar-levant", farsi: "fa" });
    expect(read.profile).toEqual({ show: "numbers", arabic: "ar", farsi: "fa" });
    expect(read.sign_up).toEqual(DEFAULT_FORM_MONTH_NAMES);
    expect(Object.keys(read).sort()).toEqual([...DATE_FORMS].sort());
  });

  test("only what differs from the defaults is stored; back to the defaults stores {}", () => {
    const changed = mergeMonthNames(DEFAULT_MONTH_NAME_SETTINGS, {
      patient_intake: { arabic: "ar-levant" },
      rx_valid_till: { show: "numbers" },
    });
    expect(storedMonthNames(changed)).toEqual({
      patient_intake: { arabic: "ar-levant" },
      rx_valid_till: { show: "numbers" },
    });
    const back = mergeMonthNames(changed, { patient_intake: { arabic: "ar" }, rx_valid_till: { show: "names" } });
    expect(storedMonthNames(back)).toEqual({});
    // Merging leaves the other choices of a form as they were.
    const more = mergeMonthNames(changed, { patient_intake: { farsi: "fa-af" } });
    expect(more.patient_intake).toEqual({ show: "names", arabic: "ar-levant", farsi: "fa-af" });
  });

  test("a POST body: known forms and choices only, nothing sent is an error", () => {
    expect(validateMonthNames({ patient_intake: { arabic: "ar-levant" } })).toEqual({
      patch: { patient_intake: { arabic: "ar-levant" } },
      errors: {},
    });
    for (const arabic of ["ar-dz", "ar-ma"]) {
      expect(validateMonthNames({ patient_intake: { arabic } })).toEqual({ patch: { patient_intake: { arabic } }, errors: {} });
    }
    expect(Object.keys(validateMonthNames({ patient_intake: { arabic: "ar-tn" } }).errors)).toEqual(["patient_intake.arabic"]);
    for (const body of [
      null,
      [],
      "numbers",
      {},
      { nope: { show: "numbers" } },
      { profile: "numbers" },
      { profile: { show: "letters" } },
      { profile: { colour: "red" } },
      { patient_intake: { arabic: "fa-af" } },
    ]) {
      expect(Object.keys(validateMonthNames(body).errors).length).toBeGreaterThan(0);
    }
  });

  test("every form has an admin label and the languages its field shows", () => {
    expect([...DATE_FORMS]).toEqual(["patient_intake", "new_patient", "patient_info", "sign_up", "profile", "rx_valid_till"]);
    for (const form of DATE_FORMS) {
      expect(DATE_FORM_TEXT[form].label.length).toBeGreaterThan(0);
      expect(DATE_FORM_TEXT[form].locales.length).toBeGreaterThan(0);
    }
    expect([...DATE_FORM_TEXT.patient_intake.locales]).toEqual([...DATE_ENTRY_LOCALES]);
  });
});

// docs/features/date-entry/translations-to-confirm.md, "The switch's label": the text the app
// shows, "not confirmed" until a reader of the language confirms it.
describe("the switch's label in every language, and whether it waits for a reader", () => {
  const file = readFileSync(
    join(import.meta.dir, "../../../../docs/features/date-entry/translations-to-confirm.md"),
    "utf8",
  );
  const rows: { language: string; text: string; status: string }[] = [];
  let english: string | null = null;
  let inSection = false;
  for (const line of file.split("\n")) {
    if (line.startsWith("## ")) inSection = line === "## The switch's label";
    if (!inSection) continue;
    const said = /^- English: (.+)$/.exec(line);
    if (said) english = said[1];
    if (!line.startsWith("| ")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 4 || cells[0] === "Language" || cells[0].startsWith("---")) continue;
    rows.push({ language: cells[0], text: cells[1], status: cells[2] });
  }

  test("every language has a label, the file lists each with the app's text", () => {
    expect(english).toBe(MONTH_NAMES_LABEL.en);
    const others = DATE_ENTRY_LOCALES.filter((l) => l !== "en");
    const LANGUAGE_BY_LOCALE = Object.fromEntries(
      Object.entries(DATE_ENTRY_LOCALE_BY_LANGUAGE).map(([language, locale]) => [locale, language]),
    );
    expect(rows.map((r) => r.language).sort()).toEqual(others.map((l) => LANGUAGE_BY_LOCALE[l]).sort());
    for (const row of rows) {
      const locale = DATE_ENTRY_LOCALE_BY_LANGUAGE[row.language];
      expect(`${row.language}: ${row.text}`).toBe(`${row.language}: ${MONTH_NAMES_LABEL[locale]}`);
      expect(MONTH_NAMES_LABEL[locale]).not.toBe(MONTH_NAMES_LABEL.en);
      expect(monthNamesLabel(locale)).toBe(MONTH_NAMES_LABEL[locale]);
    }
    expect(monthNamesLabel("xx")).toBe("Month names");
  });

  test("the code marks the label to confirm while any line is not confirmed", () => {
    for (const row of rows) expect(row.status).toMatch(/^(not confirmed|confirmed by \S.*)$/);
    expect(MONTH_NAMES_LABEL_TO_CONFIRM).toBe(rows.some((r) => r.status === "not confirmed"));
  });
});

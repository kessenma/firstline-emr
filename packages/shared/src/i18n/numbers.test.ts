// Clinical numbers and dates: these guard doses.
import { afterEach, describe, expect, test } from "bun:test";
import { parseMeasureNumber } from "../visits/units";
import { createI18n, setActiveI18n, stripIsolates, FSI, LRI, PDI } from "./core";
import { clinicalDate, clinicalDateOr, MONTHS } from "./dates";
import { clinicalNumber, parseClinicalNumber } from "./numbers";
import { CLINICAL_NUMBER_CASES } from "./numbers.cases";

afterEach(() => setActiveI18n(null));

describe("parseClinicalNumber", () => {
  test("every row of the table: the value or a refusal, never a guess", () => {
    const wrong: string[] = [];
    for (const [typed, read, note] of CLINICAL_NUMBER_CASES) {
      const got = parseClinicalNumber(typed);
      const shown = got.ok ? got.value : got.reason;
      if (!Object.is(shown, read)) wrong.push(`${JSON.stringify(typed)} (${note}): expected ${read}, got ${shown}`);
    }
    expect(wrong).toEqual([]);
    expect(CLINICAL_NUMBER_CASES.length).toBeGreaterThan(60);
  });

  test("an accepted number comes with the text that was understood", () => {
    expect(parseClinicalNumber("1,50")).toEqual({ ok: true, value: 1.5, text: "1.5" });
    expect(parseClinicalNumber("\u0661\u066b\u0665")).toEqual({ ok: true, value: 1.5, text: "1.5" });
    expect(parseClinicalNumber(",5")).toEqual({ ok: true, value: 0.5, text: "0.5" });
    expect(parseClinicalNumber("")).toEqual({ ok: true, value: null, text: "" });
    expect(parseClinicalNumber(null)).toEqual({ ok: true, value: null, text: "" });
    expect(parseClinicalNumber(undefined)).toEqual({ ok: true, value: null, text: "" });
  });

  test("an ambiguous number comes with both readings, smaller first", () => {
    expect(parseClinicalNumber("1.500")).toEqual({ ok: false, reason: "ambiguous", readings: [1.5, 1500] });
    expect(parseClinicalNumber("12,500")).toEqual({ ok: false, reason: "ambiguous", readings: [12.5, 12500] });
    expect(parseClinicalNumber("-1.500")).toEqual({ ok: false, reason: "ambiguous", readings: [-1500, -1.5] });
  });

  test("something that is not text is refused", () => {
    expect(parseClinicalNumber(5 as unknown as string)).toEqual({ ok: false, reason: "not-a-number" });
    expect(parseClinicalNumber({} as unknown as string)).toEqual({ ok: false, reason: "not-a-number" });
  });

  test("agrees with the vitals parser on that parser's own test cases", () => {
    // packages/shared/src/visits/units.test.ts: "36,8" is 36.8, blank is empty, "tall" is refused.
    for (const typed of ["36,8", "36.8", "  ", "", "tall", "179.7", "5", "-1", "67"]) {
      const old = parseMeasureNumber(typed);
      const now = parseClinicalNumber(typed);
      if (old === null) expect(now).toMatchObject({ ok: true, value: null });
      else if (Number.isNaN(old)) expect(now.ok).toBe(false);
      else expect(now).toMatchObject({ ok: true, value: old });
    }
  });

  test("what is read prints back as the same number", () => {
    for (const typed of ["0.125", "1.5", "36.8", "0.005", "123456789012345", "-2.5", "100", "0.1"]) {
      const got = parseClinicalNumber(typed);
      expect(got.ok && clinicalNumber(got.value as number)).toBe(typed);
    }
  });
});

describe("clinicalNumber", () => {
  test("a point, a leading zero, no trailing zeros, no grouping, no exponent", () => {
    const rows: [number, number | undefined, string][] = [
      [1.5, undefined, "1.5"],
      [0.5, undefined, "0.5"],
      [1, undefined, "1"],
      [1200, undefined, "1200"],
      [1234567.891, undefined, "1234567.891"],
      [0.1 + 0.2, undefined, "0.3"],
      [0.005, undefined, "0.005"],
      [0.0000001, undefined, "0.0000001"],
      [1e21, undefined, "1000000000000000000000"],
      [-2.5, undefined, "-2.5"],
      [-0, undefined, "0"],
      [1.005, 2, "1.01"],
      [2.675, 2, "2.68"],
      [1.004, 2, "1"],
      [0.004, 2, "0"],
      [-0.004, 2, "0"],
      [-1.005, 2, "-1.01"],
      [9.995, 2, "10"],
      [99.95, 1, "100"],
      [36.75, 1, "36.8"],
      [1.5, 0, "2"],
      [2.5, 0, "3"],
      [0.5, 0, "1"],
      [1234.5678, 20, "1234.5678"],
    ];
    for (const [n, max, text] of rows) expect(`${n}/${max}: ${clinicalNumber(n, max)}`).toBe(`${n}/${max}: ${text}`);
  });

  test("not a number prints nothing", () => {
    expect(clinicalNumber(NaN)).toBe("");
    expect(clinicalNumber(Infinity)).toBe("");
    expect(clinicalNumber("5" as unknown as number)).toBe("");
    expect(clinicalNumber(null as unknown as number)).toBe("");
  });
});

/** Runs `fn` with every device formatter answering in Arabic digits, the way a phone set to Saudi Arabia would. */
function withArabicDevice<T>(fn: () => T): T {
  const arabic = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))).replace(/\./g, "\u066b");
  const real = {
    number: Intl.NumberFormat,
    date: Intl.DateTimeFormat,
    numberToLocale: Number.prototype.toLocaleString,
    dateToLocale: Date.prototype.toLocaleString,
    dateOnly: Date.prototype.toLocaleDateString,
    timeOnly: Date.prototype.toLocaleTimeString,
  };
  const fake = function () {
    return { format: (v: unknown) => arabic(String(v)), formatToParts: () => [], resolvedOptions: () => ({ locale: "ar-SA" }) };
  };
  (Intl as unknown as Record<string, unknown>).NumberFormat = fake;
  (Intl as unknown as Record<string, unknown>).DateTimeFormat = fake;
  Number.prototype.toLocaleString = function () { return arabic(String(this)); };
  Date.prototype.toLocaleString = () => "\u0661\u0664\u0664\u0667/\u0669/\u0661\u0665";
  Date.prototype.toLocaleDateString = () => "\u0661\u0664\u0664\u0667/\u0669/\u0661\u0665";
  Date.prototype.toLocaleTimeString = () => "\u0662:\u0660\u0665 \u0645";
  try {
    expect((1.5).toLocaleString()).toBe("\u0661\u066b\u0665"); // the stub is in place
    return fn();
  } finally {
    (Intl as unknown as Record<string, unknown>).NumberFormat = real.number;
    (Intl as unknown as Record<string, unknown>).DateTimeFormat = real.date;
    Number.prototype.toLocaleString = real.numberToLocale;
    Date.prototype.toLocaleString = real.dateToLocale;
    Date.prototype.toLocaleDateString = real.dateOnly;
    Date.prototype.toLocaleTimeString = real.timeOnly;
  }
}

const AR = { [`Mar\u241fmonth`]: "\u0645\u0627\u0631\u0633", "{count, plural, one {# dose} other {# doses}}": "{count, plural, zero {\u0644\u0627 \u062c\u0631\u0639\u0627\u062a} one {\u062c\u0631\u0639\u0629 \u0648\u0627\u062d\u062f\u0629} two {\u062c\u0631\u0639\u062a\u0627\u0646} few {# \u062c\u0631\u0639\u0627\u062a} many {# \u062c\u0631\u0639\u0629} other {# \u062c\u0631\u0639\u0629}}" };
const DE = { [`Mar\u241fmonth`]: "M\u00e4rz", "{count, plural, one {# dose} other {# doses}}": "{count, plural, one {# Dosis} other {# Dosen}}" };

describe("Latin digits in every language, whatever the device says", () => {
  test("numbers, dates and counts with the device formatter answering in Arabic digits", () => {
    const afternoon = new Date(2026, 2, 4, 14, 5);
    const lines = withArabicDevice(() => {
      const out: string[] = [];
      for (const i18n of [createI18n("en"), createI18n("ar", AR), createI18n("de", DE)]) {
        setActiveI18n(i18n);
        out.push(
          [
            i18n.lang,
            clinicalNumber(1.5),
            clinicalNumber(1234.5),
            stripIsolates(clinicalDate(afternoon)),
            stripIsolates(clinicalDate(afternoon, "dateTime")),
            stripIsolates(clinicalDate(afternoon, "time")),
            stripIsolates(clinicalDate("2026-03-04")),
            stripIsolates(i18n.plural(1200, { one: "# dose", other: "# doses" })),
            stripIsolates(i18n.plural(1.5, { one: "# dose", other: "# doses" })),
          ].join(" | "),
        );
      }
      return out;
    });
    expect(lines).toEqual([
      "en | 1.5 | 1234.5 | 4 Mar 2026 | 4 Mar 2026, 14:05 | 14:05 | 4 Mar 2026 | 1200 doses | 1.5 doses",
      "ar | 1.5 | 1234.5 | 4 \u0645\u0627\u0631\u0633 2026 | 4 \u0645\u0627\u0631\u0633 2026, 14:05 | 14:05 | 4 \u0645\u0627\u0631\u0633 2026 | 1200 \u062c\u0631\u0639\u0629 | 1.5 \u062c\u0631\u0639\u0629",
      "de | 1.5 | 1234.5 | 4 M\u00e4rz 2026 | 4 M\u00e4rz 2026, 14:05 | 14:05 | 4 M\u00e4rz 2026 | 1200 Dosen | 1.5 Dosen",
    ]);
    expect(lines.join("")).not.toMatch(/[\u0660-\u0669\u06f0-\u06f9\u066b\u066c]/);
  });
});

describe("clinicalDate", () => {
  test("a calendar date is shown as written, in any time zone; a timestamp in the device's", () => {
    expect(clinicalDate("2026-03-04")).toBe("4 Mar 2026");
    expect(clinicalDate("2026-12-31")).toBe("31 Dec 2026");
    expect(clinicalDate("2026-03-04", "dateTime")).toBe("4 Mar 2026");
    expect(clinicalDate("2026-03-04", "time")).toBe("");
    const d = new Date(2026, 0, 9, 7, 3);
    expect(clinicalDate(d, "dateTime")).toBe("9 Jan 2026, 07:03");
    expect(clinicalDate(d.toISOString(), "dateTime")).toBe("9 Jan 2026, 07:03");
    // The form synced rows arrive in on the phone (a space, not a T).
    expect(clinicalDate(d.toISOString().replace("T", " "), "time")).toBe("07:03");
    expect(clinicalDate(new Date(2026, 11, 13, 0, 0), "time")).toBe("00:00");
    expect(clinicalDate(new Date(2026, 11, 13, 23, 59), "time")).toBe("23:59");
  });

  test("not a date prints nothing", () => {
    for (const bad of ["", "soon", "2026-02-30", "2026-13-01", null, undefined, new Date(NaN)]) {
      expect(clinicalDate(bad as string)).toBe("");
    }
  });

  test("all twelve months have a name to translate", () => {
    expect(MONTHS.map((m) => m.message)).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(new Set(MONTHS.map((m) => m.context))).toEqual(new Set(["month"]));
  });

  test("Arabic: held together; the month from the organization's set, not the catalog (Q21)", () => {
    const d = new Date(2026, 2, 4, 14, 5);
    expect(clinicalDate(d, "date", createI18n("ar", AR))).toBe(`${FSI}4 \u0645\u0627\u0631\u0633 2026${PDI}`);
    expect(clinicalDate(d, "date", createI18n("ar", {}))).toBe(`${FSI}4 \u0645\u0627\u0631\u0633 2026${PDI}`);
    expect(clinicalDate(d, "time", createI18n("ar", AR))).toBe(`${LRI}14:05${PDI}`);
    // German without a catalog entry: the English name, as before.
    expect(clinicalDate(d, "date", createI18n("de", {}))).toBe("4 Mar 2026");
  });

  test("clinicalDateOr: every language gets the clinical form, English too (Q12)", () => {
    const d = new Date(2026, 2, 4);
    expect(clinicalDateOr("3/4/2026", d)).toBe("4 Mar 2026");
    expect(clinicalDateOr("3/4/2026", "not a date")).toBe("3/4/2026");
    expect(clinicalDateOr("3/4/2026", d, "date", createI18n("de", DE))).toBe("4 M\u00e4rz 2026");
    expect(stripIsolates(clinicalDateOr("3/4/2026", d, "date", createI18n("ar", AR)))).toBe("4 \u0645\u0627\u0631\u0633 2026");
  });
});

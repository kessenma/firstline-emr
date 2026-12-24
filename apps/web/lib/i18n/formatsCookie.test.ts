// apps/web/lib/i18n/formatsCookie.test.ts
//
// The person's display formats travel to the server in the cookie `fl_formats` (README D21),
// so the first HTML of a page already shows their dates and numbers.
import { describe, expect, test } from "bun:test";
import { DEFAULT_FORMATS, NUMBER_FORMATS, DATE_FORMATS, TIME_FORMATS } from "@firstline/shared/i18n";
import { FORMATS_COOKIE, formatsCookieValue, formatsFromCookie, formatsFromSettings } from "./formatsCookie";

describe("the formats cookie", () => {
  test("is named fl_formats", () => {
    expect(FORMATS_COOKIE).toBe("fl_formats");
  });

  test("every combination goes in and comes out the same", () => {
    for (const number of NUMBER_FORMATS) {
      for (const date of DATE_FORMATS) {
        for (const time of TIME_FORMATS) {
          const value = formatsCookieValue({ number, date, time });
          expect(value).toMatch(/^[a-z0-9]+\.[a-z0-9]+\.[a-z0-9]+$/);
          expect(formatsFromCookie(value, true)).toEqual({ number, date, time });
        }
      }
    }
  });

  test("signed out, or no cookie, or a damaged one: the defaults", () => {
    const comma = formatsCookieValue({ number: "comma", date: "iso", time: "12h" });
    const defaults = { number: DEFAULT_FORMATS.number, date: DEFAULT_FORMATS.date, time: DEFAULT_FORMATS.time };
    expect(formatsFromCookie(comma, false)).toEqual(defaults);
    expect(formatsFromCookie(undefined, true)).toEqual(defaults);
    expect(formatsFromCookie("", true)).toEqual(defaults);
    expect(formatsFromCookie("comma.weird.12h", true)).toEqual({ ...defaults, number: "comma", time: "12h" });
    expect(formatsFromCookie("x".repeat(500), true)).toEqual(defaults);
  });

  test("the settings row decides, each unknown value its default", () => {
    expect(formatsFromSettings({ numberFormat: "arabic", dateFormat: "dmy", timeFormat: "24h" })).toEqual({
      number: "arabic", date: "dmy", time: "24h",
    });
    expect(formatsFromSettings(undefined)).toEqual({ number: "point", date: "month", time: "24h" });
    expect(formatsFromSettings({ numberFormat: "roman" })).toEqual({ number: "point", date: "month", time: "24h" });
  });
});

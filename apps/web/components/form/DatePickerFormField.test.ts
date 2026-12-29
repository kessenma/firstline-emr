// The shared date field (DatePickerFormField): a day box, the month chosen by name and a year
// box (Q19), so a date typed day first can no longer be stored month first. Used for dates of
// birth on the patient intake form, staff new patient, Patient Info, sign-up and the profile,
// and for a prescription's valid-till date.
//
// The prescription form's valid-till picker starts at today (PR-Q3): earlier days are disabled
// in the calendar and not taken when typed. Days are compared, not hours, so today itself can
// still be picked at any hour. A typed day before it is read like an impossible date (not stored,
// the field says why): readDateParts' minDate, tested in packages/shared dateEntry.test.ts.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";
import { DatePickerFormField, isBeforeMinDay } from "./DatePickerFormField";

function render(props: Record<string, unknown>, defaultValues: Record<string, unknown> = {}) {
  function Wrapper() {
    const form = useForm({ defaultValues });
    return React.createElement(
      FormProvider,
      form as never,
      React.createElement(DatePickerFormField, { name: "dob", type: "past", dateOnly: true, ...props } as never),
    );
  }
  return renderToStaticMarkup(React.createElement(Wrapper));
}

const options = (html: string) => [...html.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
const attr = (html: string, name: string, value: string) =>
  new RegExp(`<[^>]*${name}="${value}"[^>]*>`).exec(html)?.[0] ?? "";

describe("the date field", () => {
  test("asks for day, month by number and name, and year; no MM/DD/YYYY box any more", () => {
    const html = render({});
    expect(html).not.toContain("MM/DD/YYYY");
    expect(options(html).slice(1)).toEqual([
      "1 · January", "2 · February", "3 · March", "4 · April", "5 · May", "6 · June",
      "7 · July", "8 · August", "9 · September", "10 · October", "11 · November", "12 · December",
    ]);
    expect(attr(html, "data-part", "day")).toContain('inputMode="numeric"');
    expect(attr(html, "data-part", "year")).toContain('inputMode="numeric"');
    expect(html).toContain(">Day<");
    expect(html).toContain(">Month<");
    expect(html).toContain(">Year<");
  });

  test("in Arabic the month names and the field names are Arabic (CLDR), each after its number", () => {
    const html = render({ locale: "ar" });
    expect(options(html).slice(1, 4)).toEqual(["1 · يناير", "2 · فبراير", "3 · مارس"]);
    expect(html).toContain(">يوم<");
    expect(html).toContain(">الشهر<");
    expect(html).toContain(">السنة<");
  });

  test("a stored date of birth shows as its day, month name and year", () => {
    const html = render({}, { dob: "1992-01-10" });
    expect(attr(html, "data-part", "day")).toContain('value="10"');
    expect(attr(html, "data-part", "year")).toContain('value="1992"');
    expect(html).toMatch(/<option value="0" selected="">1 · January<\/option>/);
  });

  test("in Farsi the months read 1 · ژانویه to 12 · دسامبر (PR-Q12)", () => {
    const shown = options(render({ locale: "fa" })).slice(1);
    expect(shown[0]).toBe("1 · ژانویه");
    expect(shown[11]).toBe("12 · دسامبر");
    expect(shown).toHaveLength(12);
  });

  test("no message shows before anything is typed, even for a stored date before 1900", () => {
    expect(render({})).not.toContain("data-date-message");
    expect(render({}, { dob: "1899-05-01" })).not.toContain("data-date-message");
  });

  test("the calendar button stays in English, and is left out in the other languages", () => {
    const english = render({});
    expect(english).toContain('aria-label="Open calendar"');
    // The new button set (IconButton, intent outline), not an old variant name.
    expect(attr(english, "aria-label", "Open calendar")).toContain('data-intent="outline"');
    expect(render({ locale: "fa" })).not.toContain('aria-label="Open calendar"');
  });

  test("with a first day allowed, a stored earlier day still shows, with no message until typed", () => {
    const minDate = new Date(2026, 11, 28);
    const html = render({ type: "future", dateOnly: false, minDate, name: "validTill" }, { validTill: "2026-12-01T00:00:00" });
    expect(attr(html, "data-part", "day")).toContain('value="1"');
    expect(html).toMatch(/<option value="11" selected="">12 · December<\/option>/);
    expect(html).not.toContain("data-date-message");
    expect(html).toContain('aria-label="Open calendar"');
  });
});

describe("the first day a date picker allows", () => {
  const now = new Date(2026, 11, 28, 23, 59);

  test("today is allowed at any hour, and later days too", () => {
    expect(isBeforeMinDay(new Date(2026, 11, 28), now)).toBe(false);
    expect(isBeforeMinDay(new Date(2026, 11, 28, 0, 1), new Date(2026, 11, 28, 23, 59))).toBe(false);
    expect(isBeforeMinDay(new Date(2026, 11, 29), now)).toBe(false);
    expect(isBeforeMinDay(new Date(2027, 0, 10), now)).toBe(false);
  });

  test("yesterday and earlier are not", () => {
    expect(isBeforeMinDay(new Date(2026, 11, 27, 23, 59), now)).toBe(true);
    expect(isBeforeMinDay(new Date(2001, 0, 1), now)).toBe(true);
  });

  test("without a first day nothing is held back", () => {
    expect(isBeforeMinDay(new Date(2001, 0, 1), undefined)).toBe(false);
  });
});

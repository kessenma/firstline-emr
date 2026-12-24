// The shared date field (DatePickerFormField): a day box, the month chosen by name and a year
// box (Q19), so a date typed day first can no longer be stored month first. Used for dates of
// birth on the patient intake form, staff new patient, Patient Info, sign-up and the profile,
// and for a prescription's valid-till date.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";
import { DatePickerFormField } from "./DatePickerFormField";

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
  test("asks for day, month by name and year; no MM/DD/YYYY box any more", () => {
    const html = render({});
    expect(html).not.toContain("MM/DD/YYYY");
    expect(options(html).slice(1)).toEqual([
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ]);
    expect(attr(html, "data-part", "day")).toContain('inputMode="numeric"');
    expect(attr(html, "data-part", "year")).toContain('inputMode="numeric"');
    expect(html).toContain(">Day<");
    expect(html).toContain(">Month<");
    expect(html).toContain(">Year<");
  });

  test("in Arabic the month names and the field names are Arabic (CLDR)", () => {
    const html = render({ locale: "ar" });
    expect(options(html).slice(1, 4)).toEqual(["يناير", "فبراير", "مارس"]);
    expect(html).toContain(">يوم<");
    expect(html).toContain(">الشهر<");
    expect(html).toContain(">السنة<");
  });

  test("a stored date of birth shows as its day, month name and year", () => {
    const html = render({}, { dob: "1992-01-10" });
    expect(attr(html, "data-part", "day")).toContain('value="10"');
    expect(attr(html, "data-part", "year")).toContain('value="1992"');
    expect(html).toMatch(/<option value="0" selected="">January<\/option>/);
  });

  test("the calendar button stays in English, and is left out in the other languages", () => {
    expect(render({})).toContain('aria-label="Open calendar"');
    expect(render({ locale: "fa" })).not.toContain('aria-label="Open calendar"');
  });
});

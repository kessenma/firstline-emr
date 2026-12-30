// The shared date field (DatePickerFormField): a day box, the month chosen by name and a year
// box (Q19), so a date typed day first can no longer be stored month first. Used for dates of
// birth on the patient intake form, staff new patient, Patient Info, sign-up and the profile,
// and for a prescription's valid-till date.
//
// Which month names it shows is each form's admin setting, and the person filling it can switch
// under the boxes (open-prs board, PR-Q20; docs/features/date-entry/month-name-sets.md).
//
// The prescription form's valid-till picker starts at today (PR-Q3): earlier days are disabled
// in the calendar and not taken when typed. Days are compared, not hours, so today itself can
// still be picked at any hour. A typed day before it is read like an impossible date (not stored,
// the field says why): readDateParts' minDate, tested in packages/shared dateEntry.test.ts.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";
import {
  DEFAULT_MONTH_NAME_SETTINGS,
  MONTH_NAME_SETS,
  mergeMonthNames,
  monthLabels,
  type MonthNamesPatch,
} from "@firstline/shared/patient-utils";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DatePickerFormField, isBeforeMinDay } from "./DatePickerFormField";

function render(
  props: Record<string, unknown>,
  defaultValues: Record<string, unknown> = {},
  monthNames?: MonthNamesPatch,
) {
  function Wrapper() {
    const form = useForm({ defaultValues });
    return React.createElement(
      FormProvider,
      form as never,
      React.createElement(DatePickerFormField, { name: "dob", type: "past", dateOnly: true, ...props } as never),
    );
  }
  const field = React.createElement(Wrapper);
  if (!monthNames) return renderToStaticMarkup(field);
  const profile = { ...DEFAULT_ORG_PROFILE, monthNames: mergeMonthNames(DEFAULT_MONTH_NAME_SETTINGS, monthNames) };
  return renderToStaticMarkup(React.createElement(OrgProvider, { profile }, field));
}

/** The options of one select (the month: data-part="month"; the switch: "month-names"). */
const selectOptions = (html: string, part: string) => {
  const select = new RegExp(`<select[^>]*data-part="${part}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1] ?? "";
  return [...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
};
const options = (html: string) => selectOptions(html, "month");
const switchOptions = (html: string) => selectOptions(html, "month-names");
const selectedIn = (html: string, part: string) => {
  const select = new RegExp(`<select[^>]*data-part="${part}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1] ?? "";
  return /<option value="([^"]*)" selected="">/.exec(select)?.[1] ?? null;
};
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

describe("month names per form, and the switch (PR-Q20)", () => {
  test("nothing set: today's names, and a switch to numbers only", () => {
    const html = render({ form: "profile" });
    expect(options(html)[1]).toBe("1 · January");
    expect(html).toContain(">Month names<");
    expect(switchOptions(html)).toEqual(["January / February / March…", "1 / 2 / 3…"]);
    expect(selectedIn(html, "month-names")).toBe("en");
  });

  test("an Arabic field offers Egyptian and Gulf, Levantine and Iraqi, Algerian and Tunisian, Moroccan, and numbers", () => {
    const html = render({ form: "patient_intake", locale: "ar" }, {}, {});
    expect(options(html).slice(1, 3)).toEqual(["1 · يناير", "2 · فبراير"]);
    // May to July: the Moroccan names start like the Egyptian and Gulf ones.
    expect(switchOptions(html)).toEqual([
      "مايو / يونيو / يوليو…",
      "أيار / حزيران / تموز…",
      "ماي / جوان / جويلية…",
      "ماي / يونيو / يوليوز…",
      "1 / 2 / 3…",
    ]);
    expect(html).toContain(">أسماء الأشهر<");
    expect(attr(html, "data-part", "month")).toContain('dir="rtl"');
    expect(attr(html, "data-part", "month-names")).toContain('dir="rtl"');
    expect(attr(render({ form: "profile" }), "data-part", "month")).not.toContain("dir=");
  });

  test("the admin's Levantine and Iraqi names are the intake form's default in Arabic", () => {
    const html = render({ form: "patient_intake", locale: "ar" }, {}, { patient_intake: { arabic: "ar-levant" } });
    expect(options(html).slice(1)).toEqual(monthLabels("ar-levant"));
    expect(options(html)[1]).toBe("1 · كانون الثاني");
    expect(selectedIn(html, "month-names")).toBe("ar-levant");
  });

  test("the admin's Algerian and Tunisian, or Moroccan, names are the intake form's default in Arabic", () => {
    const dz = render({ form: "patient_intake", locale: "ar" }, {}, { patient_intake: { arabic: "ar-dz" } });
    expect(options(dz).slice(1, 3)).toEqual(["1 · جانفي", "2 · فيفري"]);
    expect(selectedIn(dz, "month-names")).toBe("ar-dz");
    const ma = render({ form: "patient_intake", locale: "ar" }, {}, { patient_intake: { arabic: "ar-ma" } });
    expect(options(ma)[8]).toBe("8 · غشت");
    expect(selectedIn(ma, "month-names")).toBe("ar-ma");
  });

  test("the admin's Afghan Dari names are the intake form's default in Farsi", () => {
    const html = render({ form: "patient_intake", locale: "fa" }, {}, { patient_intake: { farsi: "fa-af" } });
    expect(options(html).slice(1, 3)).toEqual(["1 · جنوری", "2 · فبروری"]);
    expect(switchOptions(html)).toEqual(["ژانویه / فوریه / مارس…", "جنوری / فبروری / مارچ…", "1 / 2 / 3…"]);
    expect(selectedIn(html, "month-names")).toBe("fa-af");
  });

  test("numbers only: 1 to 12, and a stored date keeps its month selected", () => {
    const html = render({ form: "profile" }, { dob: "1992-01-10" }, { profile: { show: "numbers" } });
    expect(options(html).slice(1)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
    expect(html).toMatch(/<option value="0" selected="">1<\/option>/);
    expect(attr(html, "data-part", "day")).toContain('value="10"');
    expect(selectedIn(html, "month-names")).toBe("numbers");
  });

  test("a form's setting is its own: other forms, and a field without a form, keep the names", () => {
    const setting: MonthNamesPatch = { patient_intake: { show: "numbers", arabic: "ar-levant" } };
    expect(options(render({ form: "patient_intake" }, {}, setting))[1]).toBe("1");
    expect(options(render({ form: "new_patient" }, {}, setting))[1]).toBe("1 · January");
    expect(options(render({ locale: "ar" }, {}, setting))[1]).toBe("1 · يناير");
    // Levantine names chosen, numbers off: an English field still shows English names.
    expect(options(render({ form: "patient_intake" }, {}, { patient_intake: { arabic: "ar-levant" } }))[1]).toBe(
      "1 · January",
    );
  });

  test("every set renders as its own labels, the number always next to the name", () => {
    for (const set of MONTH_NAME_SETS) {
      const arabic = set === "ar-levant" || set === "ar-dz" || set === "ar-ma" ? set : "ar";
      const locale = arabic !== "ar" ? "ar" : set === "fa-af" ? "fa" : set === "numbers" ? "en" : set;
      const patch: MonthNamesPatch =
        set === "numbers"
          ? { patient_intake: { show: "numbers" } }
          : { patient_intake: { arabic, farsi: set === "fa-af" ? "fa-af" : "fa" } };
      const shown = options(render({ form: "patient_intake", locale }, {}, patch)).slice(1);
      expect(shown).toEqual(monthLabels(set));
      shown.forEach((label, i) => expect(label.startsWith(String(i + 1))).toBe(true));
    }
  });
});

// The intake form's month names kept in the browser (open-prs board, PR-Q25: "Both: browser on
// intake, record once they're a patient"): one entry per field language, read back on a reload,
// removed once the form is sent so the next person on a shared tablet starts from the default.
// The field starts with the browser's choice, else the patient's record, else the admin default.
import { afterEach, describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";
import { DEFAULT_MONTH_NAME_SETTINGS, mergeMonthNames } from "@firstline/shared/patient-utils";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DatePickerFormField } from "./DatePickerFormField";
import {
  forgetRememberedMonthNames,
  intakeMonthNamesPayload,
  monthNamesKey,
  readRememberedMonthNames,
  rememberMonthNames,
  type MonthNamesStorage,
} from "./monthNamesMemory";

/** A stand-in for window.localStorage. */
function fakeStorage(initial: Record<string, string> = {}): MonthNamesStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

const g = globalThis as { window?: unknown };
afterEach(() => {
  delete g.window;
});

describe("the browser's memory of the switch", () => {
  test("kept per field language; another language doesn't see it", () => {
    const s = fakeStorage();
    rememberMonthNames(s, "ar", "ar-levant");
    expect(s.data.get(monthNamesKey("ar"))).toBe("ar-levant");
    expect(readRememberedMonthNames(s, "ar")).toBe("ar-levant");
    expect(readRememberedMonthNames(s, "fa")).toBeNull();
    rememberMonthNames(s, "fa", "fa-af");
    expect(readRememberedMonthNames(s, "ar")).toBe("ar-levant");
    expect(readRememberedMonthNames(s, "fa")).toBe("fa-af");
  });

  test("junk in storage, no storage or storage that throws reads as nothing", () => {
    expect(readRememberedMonthNames(fakeStorage({ [monthNamesKey("ar")]: "levant" }), "ar")).toBeNull();
    expect(readRememberedMonthNames(null, "ar")).toBeNull();
    const throwing = { ...fakeStorage(), getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    expect(readRememberedMonthNames(throwing, "ar")).toBeNull();
    expect(() => rememberMonthNames(throwing, "ar", "ar-dz")).not.toThrow();
  });

  test("forgetting removes every language's entry and nothing else", () => {
    const s = fakeStorage({ theme: "dark", other: "x" });
    rememberMonthNames(s, "ar", "ar-ma");
    rememberMonthNames(s, "fa", "numbers");
    forgetRememberedMonthNames(s);
    expect([...s.data.keys()].sort()).toEqual(["other", "theme"]);
    expect(() => forgetRememberedMonthNames(null)).not.toThrow();
  });

  test("the intake sends the choice for the form's language, or nothing", () => {
    const s = fakeStorage();
    expect(intakeMonthNamesPayload(s, "ar")).toEqual({});
    rememberMonthNames(s, "ar", "ar-dz");
    expect(intakeMonthNamesPayload(s, "ar")).toEqual({ monthNames: "ar-dz" });
    expect(intakeMonthNamesPayload(s, "fa")).toEqual({});
  });
});

/** The intake's date field as the page draws it at first. */
function renderField(props: Record<string, unknown>, arabicDefault?: "ar-dz") {
  function Wrapper() {
    const form = useForm({ defaultValues: {} });
    return React.createElement(
      FormProvider,
      form as never,
      React.createElement(DatePickerFormField, {
        name: "dob",
        type: "past",
        dateOnly: true,
        locale: "ar",
        form: "patient_intake",
        ...props,
      } as never),
    );
  }
  const monthNames = arabicDefault
    ? mergeMonthNames(DEFAULT_MONTH_NAME_SETTINGS, { patient_intake: { arabic: arabicDefault } })
    : DEFAULT_MONTH_NAME_SETTINGS;
  return renderToStaticMarkup(
    React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, monthNames } }, React.createElement(Wrapper)),
  );
}

const switchValue = (html: string) => {
  const select = /<select[^>]*data-part="month-names"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "";
  return /<option value="([^"]*)" selected="">/.exec(select)?.[1] ?? null;
};
const firstMonth = (html: string) => {
  const select = /<select[^>]*data-part="month"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "";
  return [...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])[1];
};

describe("the intake's date field starts with the person's choice", () => {
  test("after a switch and a reload: the remembered set", () => {
    const s = fakeStorage();
    rememberMonthNames(s, "ar", "ar-levant");
    g.window = { localStorage: s };
    const html = renderField({ rememberMonthNames: true }, "ar-dz");
    expect(switchValue(html)).toBe("ar-levant");
    expect(firstMonth(html)).toBe("1 · كانون الثاني");
  });

  test("a field that doesn't remember (staff forms) ignores the browser", () => {
    const s = fakeStorage({ [monthNamesKey("ar")]: "ar-levant" });
    g.window = { localStorage: s };
    expect(switchValue(renderField({}))).toBe("ar");
  });

  test("after the form is sent the next person starts from the admin default", () => {
    const s = fakeStorage();
    rememberMonthNames(s, "ar", "ar-levant");
    forgetRememberedMonthNames(s);
    g.window = { localStorage: s };
    expect(switchValue(renderField({ rememberMonthNames: true }, "ar-dz"))).toBe("ar-dz");
  });

  test("a patient's record: used when the browser has nothing, after the browser's choice otherwise", () => {
    g.window = { localStorage: fakeStorage() };
    expect(switchValue(renderField({ rememberMonthNames: true, savedMonthNames: "ar-ma" }, "ar-dz"))).toBe("ar-ma");
    g.window = { localStorage: fakeStorage({ [monthNamesKey("ar")]: "numbers" }) };
    expect(switchValue(renderField({ rememberMonthNames: true, savedMonthNames: "ar-ma" }))).toBe("numbers");
  });

  test("a saved set of another language is passed over: English names on an English field (PR-Q22)", () => {
    expect(switchValue(renderField({ locale: "en", savedMonthNames: "ar-levant" }))).toBe("en");
  });
});

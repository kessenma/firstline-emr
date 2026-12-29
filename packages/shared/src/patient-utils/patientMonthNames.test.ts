// A patient's own month names (open-prs board, PR-Q25: "Both: browser on intake, record once
// they're a patient"). The intake form keeps the switch in the browser for the field's language
// and puts it on the patient's record when the form is sent; null on the record is the form's
// admin default. A choice applies only where the field offers it, so staff English forms keep
// English names (PR-Q22). Design: docs/features/date-entry/month-name-sets.md.

import { describe, expect, test } from "bun:test";
import {
  MONTH_NAME_SETS,
  monthNameSetStart,
  patientMonthNameChoices,
  patientMonthNamesOr,
  readPatientMonthNamesUpdate,
} from "./monthNames";

describe("the set a field starts with", () => {
  const levant = { arabic: "ar-levant" } as const;

  test("nothing chosen anywhere: the form's admin default", () => {
    expect(monthNameSetStart("ar", undefined, {})).toBe("ar");
    expect(monthNameSetStart("ar", levant, {})).toBe("ar-levant");
    expect(monthNameSetStart("en", { show: "numbers" }, {})).toBe("numbers");
  });

  test("the page's switch, then this browser's choice, then the record", () => {
    const all = { chosen: "ar-dz", remembered: "ar-ma", saved: "ar-levant" } as const;
    expect(monthNameSetStart("ar", undefined, all)).toBe("ar-dz");
    expect(monthNameSetStart("ar", undefined, { ...all, chosen: null })).toBe("ar-ma");
    expect(monthNameSetStart("ar", undefined, { saved: "ar-levant" })).toBe("ar-levant");
    // The record's choice beats the admin default.
    expect(monthNameSetStart("ar", { arabic: "ar-dz" }, { saved: "numbers" })).toBe("numbers");
  });

  test("a choice the field doesn't offer is passed over (another language's names)", () => {
    // An Arabic choice on an English field: English names, as staff forms keep (PR-Q22).
    expect(monthNameSetStart("en", undefined, { saved: "ar-levant" })).toBe("en");
    // A Farsi choice remembered on an Arabic field falls through to the record.
    expect(monthNameSetStart("ar", undefined, { remembered: "fa-af", saved: "ar-ma" })).toBe("ar-ma");
    expect(monthNameSetStart("fa", { farsi: "fa-af" }, { saved: "ar-ma" })).toBe("fa-af");
  });
});

describe("the patient record's value", () => {
  test("read back: a known set, else null (the form's default)", () => {
    for (const set of MONTH_NAME_SETS) expect(patientMonthNamesOr(set)).toBe(set);
    for (const junk of [null, undefined, "", "ar-xx", 3, {}, ["ar"]]) {
      expect(patientMonthNamesOr(junk)).toBeNull();
    }
  });

  test("an update: left out keeps it, null or empty clears it, junk is refused", () => {
    expect(readPatientMonthNamesUpdate(undefined)).toEqual({ ok: true, value: undefined });
    expect(readPatientMonthNamesUpdate(null)).toEqual({ ok: true, value: null });
    expect(readPatientMonthNamesUpdate("")).toEqual({ ok: true, value: null });
    expect(readPatientMonthNamesUpdate("ar-levant")).toEqual({ ok: true, value: "ar-levant" });
    expect(readPatientMonthNamesUpdate("numbers")).toEqual({ ok: true, value: "numbers" });
    for (const junk of ["levant", "AR", 1, true, { set: "ar" }]) {
      const r = readPatientMonthNamesUpdate(junk);
      expect(r.ok).toBe(false);
    }
  });

  test("staff choices: the patient's language's sets and numbers, plus a stored set of another language", () => {
    expect(patientMonthNameChoices("ar", null)).toEqual(["ar", "ar-levant", "ar-dz", "ar-ma", "numbers"]);
    expect(patientMonthNameChoices("fa", "fa-af")).toEqual(["fa", "fa-af", "numbers"]);
    expect(patientMonthNameChoices("en", null)).toEqual(["en", "numbers"]);
    // The language changed to English after the intake: the Levantine choice is still listed.
    expect(patientMonthNameChoices("en", "ar-levant")).toEqual(["en", "numbers", "ar-levant"]);
  });
});

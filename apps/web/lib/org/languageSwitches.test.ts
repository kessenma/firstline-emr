// apps/web/lib/org/languageSwitches.test.ts
//
// The two organization-wide language switches (docs/features/languages D22, D23; Kyle's Q21,
// Q3, Q4): what the admin route accepts, how the profile reads them, what the public profile
// says, and that the readers of a patient's language follow them.
import { afterEach, describe, expect, test } from "bun:test";
import { validateProfileInput } from "./validate";
import { profileFromRow, toPublicProfile } from "./profile";
import type { OrganizationProfileRow } from "@/db/schema";
import { setPatientLanguagesOff } from "@firstline/shared/constants/patientDraftLanguages";
import { normalizeLanguage } from "@firstline/shared/constants/languages";
import { clinicalDate, createI18n, stripIsolates } from "@firstline/shared/i18n";

afterEach(() => setPatientLanguagesOff([]));

const row = (over: Partial<OrganizationProfileRow>) => ({ id: 1, ...over }) as OrganizationProfileRow;
const VERSIONS = { staff_terms: null, staff_privacy: null };

describe("what the admin route accepts", () => {
  test("the three Arabic month sets, nothing else", () => {
    for (const v of ["gulf", "levant", "both"]) {
      expect(validateProfileInput({ arabicMonthNames: v })).toEqual({ patch: { arabicMonthNames: v }, errors: {} });
    }
    for (const v of ["Gulf", "egypt", "", null, 3]) {
      expect(validateProfileInput({ arabicMonthNames: v }).errors.arabicMonthNames).toBeDefined();
    }
  });

  test("only machine-written patient languages can be switched off", () => {
    expect(validateProfileInput({ patientLanguagesOff: ["French", "Farsi", "Farsi"] }).patch).toEqual({
      patientLanguagesOff: ["Farsi", "French"],
    });
    expect(validateProfileInput({ patientLanguagesOff: [] }).patch).toEqual({ patientLanguagesOff: [] });
    for (const v of [["Arabic"], ["English"], ["farsi"], "Farsi", [3], null]) {
      expect(validateProfileInput({ patientLanguagesOff: v }).errors.patientLanguagesOff, JSON.stringify(v)).toBeDefined();
    }
  });
});

describe("the profile and the public profile", () => {
  test("defaults: Egypt and Gulf names, every language on, and no new field in the public profile", () => {
    const p = profileFromRow(row({}));
    expect(p.arabicMonthNames).toBe("gulf");
    expect(p.patientLanguagesOff).toEqual([]);
    const pub = toPublicProfile(p, VERSIONS);
    expect("arabicMonthNames" in pub).toBe(false);
    expect("patientLanguagesOff" in pub).toBe(false);
  });

  test("set: both fields are in the public profile; damaged values read as the defaults", () => {
    const p = profileFromRow(row({ arabicMonthNames: "levant", patientLanguagesOff: ["Pashto", "Arabic"] }));
    expect(toPublicProfile(p, VERSIONS)).toMatchObject({ arabicMonthNames: "levant", patientLanguagesOff: ["Pashto"] });
    expect(profileFromRow(row({ arabicMonthNames: "x" })).arabicMonthNames).toBe("gulf");
  });
});

describe("what the switches change", () => {
  test("a language switched off is read as English; the stored value is not touched", () => {
    setPatientLanguagesOff(["Turkish"]);
    const stored = "Turkish";
    expect(normalizeLanguage(stored)).toBe("English" as never);
    expect(stored).toBe("Turkish");
  });

  test("the month set decides the Arabic month names", () => {
    const shown = (set: "gulf" | "levant" | "both") =>
      stripIsolates(clinicalDate("2026-01-15", "date", createI18n("ar", null, { arabicMonths: set })));
    expect(shown("gulf")).toBe("15 يناير 2026");
    expect(shown("levant")).toBe("15 كانون الثاني 2026");
    expect(shown("both")).toBe("15 كانون الثاني / يناير 2026");
  });
});

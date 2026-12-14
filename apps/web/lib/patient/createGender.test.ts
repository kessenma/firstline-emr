import { describe, expect, test } from "bun:test";
import { GENDER_VALUES } from "@firstline/shared/patient";
import {
  checkCreateGender,
  GENDER_INVALID_MESSAGE,
  GENDER_REQUIRED_MESSAGE,
  requiresGender,
} from "./createGender";

describe("gender on a new patient (Q90)", () => {
  test("the web form's flag makes gender required, with a sentence naming the choices", () => {
    expect(requiresGender({ requireGender: true })).toBe(true);
    for (const missing of [undefined, null, "", "   "]) {
      expect(checkCreateGender(missing, true)).toEqual({ ok: false, error: GENDER_REQUIRED_MESSAGE });
    }
    expect(GENDER_REQUIRED_MESSAGE).toBe(
      "Gender is required: choose Male, Female, Other or Prefer not to say.",
    );
  });

  test("older phone builds and the phone's CSV (no flag) still create without gender", () => {
    for (const payload of [{}, { requireGender: "yes" }, { requireGender: 1 }, null, "x"]) {
      expect(requiresGender(payload)).toBe(false);
    }
    expect(checkCreateGender(undefined, false)).toEqual({ ok: true, gender: undefined });
    // Empty text or null is stored as no gender (the enum column can't hold empty text).
    expect(checkCreateGender(null, false)).toEqual({ ok: true, gender: null });
    expect(checkCreateGender("", false)).toEqual({ ok: true, gender: null });
  });

  test("every patient_gender value is accepted from any client", () => {
    for (const g of GENDER_VALUES) {
      expect(checkCreateGender(g, true)).toEqual({ ok: true, gender: g });
      expect(checkCreateGender(` ${g} `, false)).toEqual({ ok: true, gender: g });
    }
  });

  test("a value that isn't a patient_gender value is refused, flag or not", () => {
    for (const bad of ["male", "M", "No preference", 1, true, {}]) {
      expect(checkCreateGender(bad, false)).toEqual({ ok: false, error: GENDER_INVALID_MESSAGE });
      expect(checkCreateGender(bad, true)).toEqual({ ok: false, error: GENDER_INVALID_MESSAGE });
    }
  });
});

// The direction and language tag a patient page carries (docs/features/languages,
// seen-patient.md). The rule per patient language, the draft gate, and the class list for
// typed fields.
import { afterEach, describe, expect, test } from "bun:test";
import { setPatientDraftLanguages } from "@firstline/shared/constants/patientDraftLanguages";
import { patientDirection, TYPED_FIELDS } from "./patientDirection";

afterEach(() => {
  delete process.env.PATIENT_DRAFT_LANGUAGES;
  setPatientDraftLanguages(null);
});

describe("patientDirection", () => {
  test("the four right-to-left languages, with their tags", () => {
    expect(patientDirection("Arabic")).toEqual({ dir: "rtl", lang: "ar" });
    expect(patientDirection("Farsi")).toEqual({ dir: "rtl", lang: "fa" });
    expect(patientDirection("Urdu")).toEqual({ dir: "rtl", lang: "ur" });
    expect(patientDirection("Pashto")).toEqual({ dir: "rtl", lang: "ps" });
  });

  test("the left-to-right languages stay left to right", () => {
    expect(patientDirection("English")).toEqual({ dir: "ltr", lang: "en" });
    expect(patientDirection("Spanish")).toEqual({ dir: "ltr", lang: "es" });
    expect(patientDirection("French")).toEqual({ dir: "ltr", lang: "fr" });
    expect(patientDirection("Turkish")).toEqual({ dir: "ltr", lang: "tr" });
  });

  test("any spelling the stored value or a link may have", () => {
    expect(patientDirection("arabic")).toEqual({ dir: "rtl", lang: "ar" });
    expect(patientDirection(" URDU ")).toEqual({ dir: "rtl", lang: "ur" });
  });

  test("anything else is English, left to right", () => {
    for (const value of [undefined, null, "", "Klingon", 7, "ar-SA"]) {
      expect(patientDirection(value)).toEqual({ dir: "ltr", lang: "en" });
    }
  });

  test("German is English while the draft is off, and German when it is on", () => {
    expect(patientDirection("German")).toEqual({ dir: "ltr", lang: "en" });
    setPatientDraftLanguages(["German"]);
    expect(patientDirection("German")).toEqual({ dir: "ltr", lang: "de" });
  });

  test("typed fields take their own direction, and fields with a dir of their own keep it", () => {
    expect(TYPED_FIELDS).toContain("[&_input:not([dir])]:[unicode-bidi:plaintext]");
    expect(TYPED_FIELDS).toContain("[&_textarea:not([dir])]:[unicode-bidi:plaintext]");
  });
});

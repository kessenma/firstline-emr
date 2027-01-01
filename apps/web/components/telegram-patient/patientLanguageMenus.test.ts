// apps/web/components/telegram-patient/patientLanguageMenus.test.ts
//
// The patient's language menus follow the admin's switches (docs/features/languages D23): a
// machine-written language switched off is left out and read as English.
import { afterEach, describe, expect, test } from "bun:test";
import { setPatientLanguagesOff } from "@firstline/shared/constants/patientDraftLanguages";
import { languageEnumToString, offeredLanguageStrings } from "./container/intake-form/patient-form-translations";

afterEach(() => setPatientLanguagesOff([]));

describe("the intake form's language menu", () => {
  test("all on: the eight of before", () => {
    expect(offeredLanguageStrings()).toEqual(["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"]);
  });

  test("Farsi and French switched off: left out, and read as English", () => {
    setPatientLanguagesOff(["Farsi", "French"]);
    expect(offeredLanguageStrings()).toEqual(["English", "Arabic", "Pashto", "Turkish", "Urdu", "Spanish"]);
    expect(languageEnumToString("Farsi")).toBe("English");
    expect(languageEnumToString("Pashto")).toBe("Pashto");
  });
});

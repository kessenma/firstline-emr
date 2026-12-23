// packages/shared/src/org/germanPatientLanguage.test.ts
//
// German as the ninth patient language (docs/features/languages, Phase 1 A).
//
// The language lists live in two places (./types and ../constants/languages; plan F2). This
// file holds them to the same answer about German, and holds the rule that matters most:
// while PATIENT_DRAFT_LANGUAGES is unset, the lists and the two readers of a patient's
// language are exactly what they were before German was added.
import { afterEach, describe, expect, test } from "bun:test";
import {
  ALL_PATIENT_LANGUAGES,
  BASE_LANGUAGE,
  DRAFT_PATIENT_LANGUAGES,
  LANGUAGE_TAGS,
  PATIENT_LANGUAGES,
  RTL_LANGUAGES,
  isPatientLanguage,
  offeredPatientLanguages,
  toPatientLanguage,
} from "./types";
import {
  Languages,
  LanguagesArabic,
  LanguagesFarsi,
  LanguagesFrench,
  LanguagesGerman,
  LanguagesList,
  LanguagesListArabic,
  LanguagesListFarsi,
  LanguagesListFrench,
  LanguagesListGerman,
  LanguagesListPashto,
  LanguagesListSpanish,
  LanguagesListTurkish,
  LanguagesListUrdu,
  LanguagesPashto,
  LanguagesSpanish,
  LanguagesTurkish,
  LanguagesUrdu,
  LANGUAGE_TO_BCP47,
  isOfferedLanguage,
  isRtlLanguage,
  languageToBcp47,
  normalizeLanguage,
  offeredLanguagesList,
} from "../constants/languages";
import { setPatientDraftLanguages } from "../constants/patientDraftLanguages";
import { isRtlLanguage as isRtlOnThePrescriptionPage } from "../medications/patient-rx-translations";
import { uiLanguageOf } from "../i18n";

/** The patient languages as they were before German. Written out on purpose. */
const EIGHT = ["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"];

/** Every spelling of German a stored value, a link or an import could carry. */
const GERMAN_SPELLINGS = ["German", "german", "GERMAN", " German ", "de", "DE"];

afterEach(() => {
  delete process.env.PATIENT_DRAFT_LANGUAGES;
  setPatientDraftLanguages(null);
});

describe("the two lists agree on German", () => {
  test("both keep the eight languages of before as their list", () => {
    expect([...PATIENT_LANGUAGES]).toEqual(EIGHT);
    expect([...LanguagesList]).toEqual(EIGHT);
  });

  test("both know German as the ninth, and as the only draft", () => {
    expect([...ALL_PATIENT_LANGUAGES]).toEqual([...EIGHT, "German"]);
    expect(Object.values(Languages) as string[]).toEqual([...EIGHT, "German"]);
    expect([...DRAFT_PATIENT_LANGUAGES]).toEqual(["German"]);
    expect(Languages.GERMAN as string).toBe("German");
  });

  test("German has the tag de and is written left to right in every list", () => {
    expect(LANGUAGE_TAGS.German).toBe("de");
    expect(uiLanguageOf("German")).toBe("de");
    expect(RTL_LANGUAGES).not.toContain("German");
    expect(isRtlLanguage("German")).toBe(false);
    expect(isRtlOnThePrescriptionPage(Languages.GERMAN)).toBe(false);
  });

  test("every language-name table names German, and every name list still has eight entries", () => {
    const tables = [
      LanguagesArabic,
      LanguagesFarsi,
      LanguagesPashto,
      LanguagesTurkish,
      LanguagesUrdu,
      LanguagesSpanish,
      LanguagesFrench,
      LanguagesGerman,
    ] as Record<string, string>[];
    for (const table of tables) {
      expect(Object.keys(table)).toEqual(Object.keys(Languages));
      expect(table.GERMAN.trim().length).toBeGreaterThan(0);
    }
    const lists = [
      LanguagesListArabic,
      LanguagesListFarsi,
      LanguagesListPashto,
      LanguagesListTurkish,
      LanguagesListUrdu,
      LanguagesListSpanish,
      LanguagesListFrench,
      LanguagesListGerman,
    ] as string[][];
    for (const [i, list] of lists.entries()) {
      expect(list.length).toBe(8);
      expect(list).not.toContain(tables[i].GERMAN);
    }
    expect(LanguagesGerman.GERMAN as string).toBe("Deutsch");
  });

  test("speech recognition is as before: German has no entry and is transcribed as English", () => {
    expect(Object.keys(LANGUAGE_TO_BCP47)).toEqual(EIGHT);
    expect(languageToBcp47("German")).toBe("en-US");
  });
});

describe("PATIENT_DRAFT_LANGUAGES unset: as before German existed", () => {
  test("the offered lists are the eight", () => {
    expect(offeredPatientLanguages()).toEqual(EIGHT);
    expect(offeredLanguagesList()).toBe(LanguagesList);
  });

  test("a stored or linked German, in any spelling, is read as English", () => {
    for (const value of GERMAN_SPELLINGS) {
      expect(normalizeLanguage(value), value).toBe(Languages.ENGLISH);
    }
    for (const value of ["German", "german", "GERMAN", " German "]) {
      expect(toPatientLanguage(value), value).toBe(BASE_LANGUAGE);
      expect(isOfferedLanguage(value), value).toBe(false);
    }
    expect(isPatientLanguage("German")).toBe(false);
  });

  test("the eight languages read exactly as before", () => {
    for (const name of EIGHT) {
      expect(toPatientLanguage(name)).toBe(name);
      expect(toPatientLanguage(name.toUpperCase())).toBe(name);
      expect(normalizeLanguage(name) as string).toBe(name);
      expect(isPatientLanguage(name)).toBe(true);
      expect(isOfferedLanguage(name)).toBe(true);
    }
    for (const [code, name] of [["ar", "Arabic"], ["fa", "Farsi"], ["persian", "Farsi"], ["ps", "Pashto"], ["tr", "Turkish"], ["ur", "Urdu"], ["es", "Spanish"], ["fr", "French"], ["en", "English"]]) {
      expect(normalizeLanguage(code) as string).toBe(name);
    }
    for (const unknown of ["", "Klingon", "xx", null, undefined]) {
      expect(normalizeLanguage(unknown as string)).toBe(Languages.ENGLISH);
      expect(toPatientLanguage(unknown)).toBe(BASE_LANGUAGE);
    }
  });
});

describe("PATIENT_DRAFT_LANGUAGES=German", () => {
  test("German is offered, last, in both lists", () => {
    process.env.PATIENT_DRAFT_LANGUAGES = "German";
    expect(offeredPatientLanguages()).toEqual([...EIGHT, "German"]);
    expect(offeredLanguagesList() as string[]).toEqual([...EIGHT, "German"]);
    expect([...LanguagesList]).toEqual(EIGHT);
  });

  test("a stored German is read as German", () => {
    process.env.PATIENT_DRAFT_LANGUAGES = "de";
    for (const value of GERMAN_SPELLINGS) {
      expect(normalizeLanguage(value), value).toBe(Languages.GERMAN);
    }
    for (const value of ["German", "german", "GERMAN", " German "]) {
      expect(toPatientLanguage(value), value).toBe("German");
    }
    expect(isPatientLanguage("German")).toBe(true);
    expect(isOfferedLanguage("German")).toBe(true);
    expect(uiLanguageOf(toPatientLanguage("German"))).toBe("de");
  });

  test("switched off again, the same value is English again", () => {
    process.env.PATIENT_DRAFT_LANGUAGES = "German";
    expect(toPatientLanguage("German")).toBe("German");
    delete process.env.PATIENT_DRAFT_LANGUAGES;
    expect(toPatientLanguage("German")).toBe("English");
    expect(normalizeLanguage("German")).toBe(Languages.ENGLISH);
  });

  test("a browser that was told by the server offers German too", () => {
    setPatientDraftLanguages(["German"]);
    expect(offeredPatientLanguages()).toEqual([...EIGHT, "German"]);
    expect(normalizeLanguage("German")).toBe(Languages.GERMAN);
  });
});

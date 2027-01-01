// packages/shared/src/constants/patientDraftLanguages.test.ts
//
// The switch for draft patient languages (docs/features/languages, plan D7): what the setting
// PATIENT_DRAFT_LANGUAGES may hold, where the answer comes from, and that nothing but the
// setting can turn a draft on.
import { afterEach, describe, expect, test } from "bun:test";
import {
  DRAFT_PATIENT_LANGUAGE_NAMES,
  isDraftPatientLanguageName,
  isDraftPatientLanguageOff,
  isPatientLanguageSwitchedOn,
  parsePatientDraftLanguages,
  setPatientDraftLanguages,
  switchedOnPatientDraftLanguages,
} from "./patientDraftLanguages";

const EIGHT = ["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"];

function clear() {
  delete process.env.PATIENT_DRAFT_LANGUAGES;
  delete process.env.NEXT_RUNTIME;
  setPatientDraftLanguages(null);
}

afterEach(clear);

describe("the setting's text", () => {
  test("German by its English name, its own name or its tag, in any case", () => {
    for (const text of ["German", "german", "GERMAN", " German ", "de", "DE", "Deutsch", "en,de", "de,German"]) {
      expect(parsePatientDraftLanguages(text), text).toEqual(["German"]);
    }
  });

  test("anything else switches nothing on", () => {
    for (const text of ["", " ", ",", "true", "1", "all", "*", "English", "French,Arabic", "ger", "deu", "de-DE", "Germany"]) {
      expect(parsePatientDraftLanguages(text), text).toEqual([]);
    }
    for (const value of [undefined, null, 1, true, {}, ["x", 2, null]]) {
      expect(parsePatientDraftLanguages(value)).toEqual([]);
    }
  });

  test("a list is read like the text", () => {
    expect(parsePatientDraftLanguages(["German"])).toEqual(["German"]);
    expect(parsePatientDraftLanguages(["de", "German", "French"])).toEqual(["German"]);
  });

  test("German is the only draft language", () => {
    expect([...DRAFT_PATIENT_LANGUAGE_NAMES]).toEqual(["German"]);
    expect(isDraftPatientLanguageName("German")).toBe(true);
    expect(isDraftPatientLanguageName("german")).toBe(false);
    for (const name of EIGHT) expect(isDraftPatientLanguageName(name), name).toBe(false);
  });
});

describe("with nothing set", () => {
  test("no draft language is on", () => {
    clear();
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
    expect(isPatientLanguageSwitchedOn("German")).toBe(false);
    for (const text of ["German", "german", " GERMAN "]) expect(isDraftPatientLanguageOff(text), text).toBe(true);
  });

  test("the eight languages are never off, and unknown words are not drafts", () => {
    clear();
    for (const name of [...EIGHT, "Klingon", "", "de"]) {
      expect(isPatientLanguageSwitchedOn(name), name).toBe(true);
      expect(isDraftPatientLanguageOff(name), name).toBe(false);
    }
    for (const value of [undefined, null, 5, {}]) expect(isDraftPatientLanguageOff(value)).toBe(false);
  });
});

describe("where the answer comes from", () => {
  test("the environment switches German on", () => {
    process.env.PATIENT_DRAFT_LANGUAGES = "German";
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
    expect(isPatientLanguageSwitchedOn("German")).toBe(true);
    expect(isDraftPatientLanguageOff("german")).toBe(false);
    delete process.env.PATIENT_DRAFT_LANGUAGES;
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
  });

  test("a browser, a phone or a test is told", () => {
    expect(setPatientDraftLanguages(["German"])).toBe(true);
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
    expect(setPatientDraftLanguages(undefined)).toBe(true);
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
  });

  test("an environment that holds the setting wins over what was told, also when it is empty", () => {
    setPatientDraftLanguages("German");
    process.env.PATIENT_DRAFT_LANGUAGES = "";
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
    process.env.PATIENT_DRAFT_LANGUAGES = "French";
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
  });

  test("on a web server nothing told counts: the setting when set, else the admin's switch", () => {
    process.env.NEXT_RUNTIME = "nodejs";
    expect(setPatientDraftLanguages("German")).toBe(false);
    // Q3 (D23): unset, German is on unless an admin switched it off
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
    process.env.PATIENT_DRAFT_LANGUAGES = "";
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
    process.env.PATIENT_DRAFT_LANGUAGES = "de";
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
  });

  test("something told before the server started is not used on the server", () => {
    setPatientDraftLanguages("German");
    process.env.NEXT_RUNTIME = "nodejs";
    process.env.PATIENT_DRAFT_LANGUAGES = "";
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
  });
});

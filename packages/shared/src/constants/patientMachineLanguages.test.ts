// packages/shared/src/constants/patientMachineLanguages.test.ts
//
// Kyle's answers to Q3, Q4 and Q17 (docs/features/languages D7, D23): German and the six
// machine-written patient languages are on by default, each can be switched off by an admin,
// and their pages carry the machine-translation line.
import { afterEach, describe, expect, test } from "bun:test";
import {
  MACHINE_WRITTEN_PATIENT_LANGUAGES,
  isDraftPatientLanguageOff,
  isMachineWrittenPatientLanguage,
  parsePatientLanguagesOff,
  patientLanguagesOff,
  setPatientDraftLanguages,
  setPatientLanguagesOff,
  switchedOnPatientDraftLanguages,
} from "./patientDraftLanguages";
import { PATIENT_MACHINE_LINES, PATIENT_MACHINE_LINE_ENGLISH, patientMachineLine } from "./patientMachineLine";
import { LanguagesList, normalizeLanguage, offeredLanguagesList } from "./languages";
import { offeredPatientLanguages, toPatientLanguage } from "../org/types";

const SIX = ["Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"];

afterEach(() => {
  delete process.env.PATIENT_DRAFT_LANGUAGES;
  delete process.env.NEXT_RUNTIME;
  setPatientDraftLanguages(null);
  setPatientLanguagesOff([]);
});

describe("which patient languages a machine wrote", () => {
  test("German and the six; English and Arabic were read by a person", () => {
    expect([...MACHINE_WRITTEN_PATIENT_LANGUAGES]).toEqual(["German", ...SIX]);
    for (const name of [...SIX, "German", "farsi", " FRENCH "]) expect(isMachineWrittenPatientLanguage(name), name).toBe(true);
    for (const name of ["English", "Arabic", "Klingon", "", null, 3]) expect(isMachineWrittenPatientLanguage(name)).toBe(false);
  });

  test("the admin's list keeps known names only, each once, in list order", () => {
    expect(parsePatientLanguagesOff(["french", "Farsi", "Arabic", "English", "x", 4, "Farsi"])).toEqual(["Farsi", "French"]);
    expect(parsePatientLanguagesOff("Farsi")).toEqual([]);
    expect(parsePatientLanguagesOff(null)).toEqual([]);
  });
});

describe("the six are on by default", () => {
  test("offered, read as themselves, and their pages carry the line", () => {
    expect(patientLanguagesOff()).toEqual([]);
    expect(offeredLanguagesList()).toEqual(LanguagesList);
    for (const name of SIX) {
      expect(normalizeLanguage(name)).toBe(name as never);
      expect(isDraftPatientLanguageOff(name)).toBe(false);
      expect(patientMachineLine(name)?.own).toBe(PATIENT_MACHINE_LINES[name as keyof typeof PATIENT_MACHINE_LINES]);
      expect(patientMachineLine(name)?.english).toBe(PATIENT_MACHINE_LINE_ENGLISH);
    }
  });

  test("English and Arabic carry no line", () => {
    expect(patientMachineLine("English")).toBeNull();
    expect(patientMachineLine("Arabic")).toBeNull();
    expect(patientMachineLine(undefined)).toBeNull();
  });

  test("Farsi, Pashto and Urdu are right to left", () => {
    expect(SIX.filter((n) => patientMachineLine(n)?.rtl)).toEqual(["Farsi", "Pashto", "Urdu"]);
  });
});

describe("an admin switches one off", () => {
  test("it is read as English, left out of the menus, and carries no line", () => {
    setPatientLanguagesOff(["Farsi"]);
    expect(normalizeLanguage("Farsi")).toBe("English" as never);
    expect(toPatientLanguage("farsi")).toBe("English");
    expect(offeredLanguagesList()).not.toContain("Farsi" as never);
    expect(offeredPatientLanguages()).not.toContain("Farsi");
    expect(patientMachineLine("Farsi")).toBeNull();
    // the others are untouched
    expect(normalizeLanguage("Pashto")).toBe("Pashto" as never);
    expect(offeredLanguagesList()).toHaveLength(LanguagesList.length - 1);
  });
});

describe("German (Q3: on for everyone from the start)", () => {
  test("on a web server with the setting unset: on, unless the admin switched it off", () => {
    process.env.NEXT_RUNTIME = "nodejs";
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
    expect(patientMachineLine("German")?.own).toContain("maschinell");
    setPatientLanguagesOff(["German"]);
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
    expect(patientMachineLine("German")).toBeNull();
  });

  test("PATIENT_DRAFT_LANGUAGES, when set, still decides German alone", () => {
    process.env.NEXT_RUNTIME = "nodejs";
    process.env.PATIENT_DRAFT_LANGUAGES = "";
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
    process.env.PATIENT_DRAFT_LANGUAGES = "de";
    setPatientLanguagesOff(["German"]);
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
  });

  test("a browser or phone follows what the server told it", () => {
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
    setPatientDraftLanguages(["German"]);
    expect(switchedOnPatientDraftLanguages()).toEqual(["German"]);
  });
});

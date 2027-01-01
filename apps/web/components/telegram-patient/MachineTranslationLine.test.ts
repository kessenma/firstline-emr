// apps/web/components/telegram-patient/MachineTranslationLine.test.ts
//
// The machine-translation line on patient pages (docs/features/languages D7; Kyle's Q4, Q17).
import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { setPatientLanguagesOff } from "@firstline/shared/constants/patientDraftLanguages";
import { MachineTranslationLine } from "./MachineTranslationLine";

afterEach(() => setPatientLanguagesOff([]));

const html = (language: string) => renderToStaticMarkup(createElement(MachineTranslationLine, { language }));

describe("the machine-translation line", () => {
  test("Farsi: the line in Farsi, right to left, and in English", () => {
    const out = html("Farsi");
    expect(out).toContain('data-testid="machine-translation-line"');
    expect(out).toContain('dir="rtl" lang="fa-IR"');
    expect(out).toContain("این متن را ماشین ترجمه کرده است");
    expect(out).toContain("A machine translated this text.");
  });

  test("each of the six carries it", () => {
    for (const name of ["Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"]) {
      expect(html(name), name).toContain("machine-translation-line");
    }
  });

  test("English and Arabic carry none; nor does a language switched off", () => {
    expect(html("English")).toBe("");
    expect(html("Arabic")).toBe("");
    setPatientLanguagesOff(["Farsi"]);
    expect(html("Farsi")).toBe("");
  });
});

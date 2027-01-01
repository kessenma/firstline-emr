// packages/shared/src/medications/germanPatientTexts.test.ts
//
// The German entries of the shared patient text tables (docs/features/languages, Phase 1 A):
// the prescription page, the prescription and cancellation messages, the cancellation
// reasons, the video-call invitation and the patient legal templates.
//
// Two things are held for each table:
//   1. German is complete and carries exactly the placeholders of the English text.
//   2. With PATIENT_DRAFT_LANGUAGES unset, asking for German gives the English text, character
//      for character. German is written only when the setting lists it.
import { afterEach, describe, expect, test } from "bun:test";
import { Languages } from "../constants/languages";
import { setPatientDraftLanguages } from "../constants/patientDraftLanguages";
import { getLegalTemplate, PATIENT_TEMPLATES } from "../legal-content/templates";
import { buildInviteMessage } from "../video-call/invite-message";
import { getPatientCancellationReasons } from "./cancellation";
import { getPatientRxTranslator, patientRxTranslations } from "./patient-rx-translations";
import {
  buildCancellationMessage,
  buildPrescriptionMessage,
  buildPrescriptionTelegramPayload,
} from "./prescription-message";

const LINK = "https://emr.example.org/rx/abc";
const GERMAN_SPELLINGS = ["German", "german", "GERMAN", " German ", "de"];

function on() {
  process.env.PATIENT_DRAFT_LANGUAGES = "German";
}

afterEach(() => {
  delete process.env.PATIENT_DRAFT_LANGUAGES;
  setPatientDraftLanguages(null);
});

/** `{name}` and `{{org.name}}` marks of a text, sorted. */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{[^}]+\}\}|\{[a-zA-Z_.]+\}/g)].map((m) => m[0]).sort();
}

/** Digits of a text: a "6-digit code" must stay a 6-digit code. */
function digits(text: string): string[] {
  return [...text.matchAll(/\d+/g)].map((m) => m[0]).sort();
}

describe("the prescription page", () => {
  const english = patientRxTranslations[Languages.ENGLISH];
  const german = patientRxTranslations[Languages.GERMAN];

  test("German has every key, none empty, with the placeholders and numbers of English", () => {
    expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort());
    for (const key of Object.keys(english) as (keyof typeof english)[]) {
      expect(german[key].trim().length, key).toBeGreaterThan(0);
      expect(placeholders(german[key]), key).toEqual(placeholders(english[key]));
      expect(digits(german[key]), key).toEqual(digits(english[key]));
    }
  });

  test("every language names German the same way: Deutsch", () => {
    for (const language of Object.values(Languages)) {
      expect(patientRxTranslations[language].german, language).toBe("Deutsch");
    }
  });

  test("the words of the prescription table follow the glossary", () => {
    expect(german.medication).toBe("Medikament");
    expect(german.dosage).toBe("Dosierung");
    expect(german.frequency).toBe("Häufigkeit");
    expect(german.validTill).toBe("Gültig bis");
    expect(german.accessCodeLabel).toBe("Zugangscode");
  });

  test("the page speaks formally: no du, dein or euch", () => {
    for (const [key, text] of Object.entries(german)) {
      expect(/\b(du|dein|deine|deinen|deinem|dir|dich|euch|euer)\b/i.test(text), key).toBe(false);
    }
  });

  test("a translator bound to German reads the German table", () => {
    expect(getPatientRxTranslator(Languages.GERMAN)("close")).toBe("Schließen");
  });
});

describe("the prescription message", () => {
  const build = (language: string | null) =>
    buildPrescriptionMessage({ rxOrder: { patientRxUrl: LINK }, language, doctorName: "Amira Haddad" });

  test("unset: German is written in English and the link opens in English", () => {
    const english = build("English");
    if (!english.ok) throw new Error("not built");
    expect(english.link).toBe(`${LINK}?lang=English`);
    for (const language of GERMAN_SPELLINGS) {
      expect(build(language), language).toEqual(english);
    }
  });

  test("on: German text, the name where it belongs, the link last and opening in German", () => {
    on();
    const built = build("German");
    if (!built.ok) throw new Error("not built");
    const lines = built.message.split("\n");
    expect(lines[0]).toBe("Guten Tag, hier ist Dr. Amira Haddad.");
    expect(lines[1]).toContain("Ihr Rezept ist fertig.");
    expect(lines[lines.length - 1]).toBe(`${LINK}?lang=German`);
    expect(lines.length).toBe(build("English").ok ? 4 : 0);
  });

  test("on: the access code travels as before, in a message of its own", () => {
    on();
    const built = buildPrescriptionTelegramPayload({
      rxOrder: { patientRxUrl: LINK },
      language: "German",
      accessCode: "123456",
    });
    if (!built.ok) throw new Error("not built");
    expect(built.payload.followUps).toEqual(["123456"]);
    expect(built.payload.text.endsWith(`${LINK}?lang=German`)).toBe(true);
  });
});

describe("the cancellation message", () => {
  test("unset: German is written in English, for both senders, with and without a reason", () => {
    for (const role of ["doctor", "pharmacist"] as const) {
      for (const reason of [undefined, "Wrong dose: 500 mg, not 50 mg."]) {
        const english = buildCancellationMessage({ language: "English", role, reason });
        for (const language of GERMAN_SPELLINGS) {
          expect(buildCancellationMessage({ language, role, reason }), language).toBe(english);
        }
      }
    }
  });

  test("on: German around a reason that is sent as written", () => {
    on();
    expect(
      buildCancellationMessage({ language: "German", role: "doctor", reason: " Wrong dose: 500 mg, not 50 mg. " }),
    ).toBe(
      [
        "Ihre behandelnde Person hat Ihr Rezept storniert. Bitte gehen Sie damit nicht zur Apotheke.",
        "Grund: Wrong dose: 500 mg, not 50 mg.",
        "Wenn Sie dieses Medikament weiterhin brauchen, wenden Sie sich bitte an Ihre behandelnde Person.",
      ].join("\n"),
    );
    expect(buildCancellationMessage({ language: "German", role: "pharmacist" })).toBe(
      [
        "Ihre Apotheke konnte das Medikament nicht ausgeben. Deshalb wurde Ihr Rezept storniert.",
        "Wenn Sie dieses Medikament weiterhin brauchen, wenden Sie sich bitte an Ihre behandelnde Person.",
      ].join("\n"),
    );
  });
});

describe("the cancellation reasons a patient picks from", () => {
  test("unset: the English list", () => {
    const english = getPatientCancellationReasons("English");
    for (const language of GERMAN_SPELLINGS) {
      expect(getPatientCancellationReasons(language), language).toEqual(english);
    }
  });

  test("on: the same codes in the same order, German labels", () => {
    on();
    const english = getPatientCancellationReasons("English");
    const german = getPatientCancellationReasons("German");
    expect(german.map((r) => r.code)).toEqual(english.map((r) => r.code));
    for (const [i, reason] of german.entries()) {
      expect(reason.label.trim().length).toBeGreaterThan(0);
      expect(reason.label).not.toBe(english[i].label);
    }
  });
});

describe("the video-call invitation", () => {
  const URL = "https://emr.example.org/call?invite=abc";

  test("unset: German is written in English", () => {
    const english = buildInviteMessage(URL, "English");
    for (const language of ["German", "german", "GERMAN", " German "]) {
      expect(buildInviteMessage(URL, language), language).toBe(english);
    }
  });

  test("on: German, and the link is still the last line", () => {
    on();
    const message = buildInviteMessage(URL, "German");
    const lines = message.split("\n");
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain("Videoanruf");
    expect(lines[1]).toBe(URL);
  });

  test("the eight languages are written as before, whatever the setting", () => {
    const before = ["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French", "Klingon", null].map(
      (l) => buildInviteMessage(URL, l),
    );
    on();
    const after = ["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French", "Klingon", null].map(
      (l) => buildInviteMessage(URL, l),
    );
    expect(after).toEqual(before);
  });
});

describe("the patient legal templates", () => {
  const english = PATIENT_TEMPLATES.English;
  const german = PATIENT_TEMPLATES.German;

  test("German has the agreement, the privacy notice and the four boxes of English", () => {
    expect(german.checkboxes.map((c) => c.key)).toEqual(english.checkboxes.map((c) => c.key));
    expect(german.checkboxes.map((c) => c.required)).toEqual(english.checkboxes.map((c) => c.required));
    for (const box of german.checkboxes) expect(box.text.trim().length, box.key).toBeGreaterThan(0);
  });

  test("the organization's placeholders are those of English, each standing alone", () => {
    expect(placeholders(german.agreement)).toEqual(placeholders(english.agreement));
    expect(placeholders(german.privacy)).toEqual(placeholders(english.privacy));
    for (const [i, box] of german.checkboxes.entries()) {
      expect(placeholders(box.text), box.key).toEqual(placeholders(english.checkboxes[i].text));
    }
    // No letter or hyphen may touch a placeholder: the name must not carry an ending.
    for (const text of [german.agreement, german.privacy, ...german.checkboxes.map((c) => c.text)]) {
      expect(/[\p{L}-]\{\{|\}\}[\p{L}-]/u.test(text)).toBe(false);
    }
  });

  test("the same headings structure: one title, the same number of sections and list items", () => {
    const shape = (md: string) => ({
      titles: (md.match(/^# /gm) ?? []).length,
      sections: (md.match(/^## /gm) ?? []).length,
      items: (md.match(/^- /gm) ?? []).length,
    });
    expect(shape(german.agreement)).toEqual(shape(english.agreement));
    expect(shape(german.privacy)).toEqual(shape(english.privacy));
  });

  test("the German draft starts with translation checked off", () => {
    for (const kind of ["patient_agreement", "patient_privacy"] as const) {
      const template = getLegalTemplate(kind, "German");
      expect(template?.translationChecked).toBe(false);
      expect(template?.templateId).toBe(getLegalTemplate(kind, "English")?.templateId);
    }
    expect(getLegalTemplate("patient_agreement", "English")?.translationChecked).toBe(true);
  });

  test("names of products and services are not translated", () => {
    for (const word of ["Telegram", "SMS", "OpenEMR"]) {
      const inEnglish = english.agreement.includes(word) || english.privacy.includes(word);
      const inGerman = german.agreement.includes(word) || german.privacy.includes(word);
      expect(inGerman, word).toBe(inEnglish);
    }
  });
});

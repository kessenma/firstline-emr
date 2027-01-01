// The intake form's labels, checked against what the form asks for (Q13).
//
// The date-of-birth field is a date entry, so its label must not be the word for "age"; and
// the third answer to "which gender of clinician do you prefer" must not read as a bare "no"
// or "none". What is saved for an answer did not change when those labels were corrected.
//
// Only the Arabic labels are corrected so far: Kyle Essenmacher (owner) confirmed them. The
// Farsi and Pashto corrections wait for someone to confirm them
// (docs/features/specialties-and-demo-entry/translations-to-confirm.md), so those two
// languages keep today's text and are named here as waiting.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Languages } from "@firstline/shared/constants";
import { getPatientRxTranslator } from "@firstline/shared/medications";
import { translations, type LanguageString } from "./patient-form-translations";
import { GenderPreferenceField } from "./view/form-ui/GenderPreferenceField";

const LANGUAGES: LanguageString[] = ["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"];

/** Corrections that wait for someone to confirm them: these languages keep today's text. */
const WAITING: LanguageString[] = ["Farsi", "Pashto"];

/** The word for "age" in each language: what a date-of-birth label must not say. */
const AGE: Record<LanguageString, string> = {
  English: "Age",
  Arabic: "العمر",
  Farsi: "سن",
  Pashto: "عمر",
  Turkish: "Yaş",
  Urdu: "عمر",
  Spanish: "Edad",
  French: "Âge",
};

/** Words that answer "no" or "none" and say nothing about a preference. */
const BARE_NO = ["No", "None", "كلا", "لا", "هیچ", "خیر", "نه", "هیڅ", "Hayır", "Yok", "نہیں", "Non", "Aucun", "Ninguno"];

/** The label without the colon some languages end theirs with. */
const bare = (label: string) => label.replace(/[:：]\s*$/, "").trim();

/** What the form saved for each choice before the labels were corrected (origin/main). */
const SAVED_BEFORE: Record<LanguageString, string[]> = {
  English: ["Female", "Male", "No Preference"],
  Arabic: ["أنثى", "ذكر", "كلا"],
  Farsi: ["زن", "مرد", "هیچ"],
  Pashto: ["ښځه", "نارینه", "هیڅ"],
  Turkish: ["Kadın", "Erkek", "Tercih Yok"],
  Urdu: ["خاتون", "مرد", "کوئی ترجیح نہیں"],
  Spanish: ["Femenino", "Masculino", "Sin preferencia"],
  French: ["Féminin", "Masculin", "Pas de préférence"],
  // The German draft (languages branch, PATIENT_DRAFT_LANGUAGES) saves the words it shows.
  German: ["Weiblich", "Männlich", "Keine Präferenz"],
};

const NAMES: Record<LanguageString, Languages> = {
  English: Languages.ENGLISH,
  Arabic: Languages.ARABIC,
  Farsi: Languages.FARSI,
  Pashto: Languages.PASHTO,
  Turkish: Languages.TURKISH,
  Urdu: Languages.URDU,
  Spanish: Languages.SPANISH,
  French: Languages.FRENCH,
};

describe("the date-of-birth label", () => {
  test("is not the word for age, except in the two languages whose correction waits", () => {
    const wrong = LANGUAGES.filter((language) => bare(translations.dob[language]) === AGE[language]);
    expect(wrong).toEqual(WAITING);
  });

  test("is the wording the prescription page already uses for the same field", () => {
    for (const language of LANGUAGES.filter((l) => !WAITING.includes(l))) {
      const onRxPage = getPatientRxTranslator(NAMES[language])("dateOfBirth");
      expect(bare(translations.dob[language]).toLowerCase()).toBe(onRxPage.toLowerCase());
    }
  });

  test("Arabic: تاريخ الميلاد", () => {
    expect(translations.dob.Arabic).toBe("تاريخ الميلاد");
  });
});

describe("the Arabic family-name label", () => {
  test("has its two words in reading order, as on the prescription page", () => {
    expect(translations.lastName.Arabic).toBe("اسم العائلة");
    expect(translations.lastName.Arabic).toBe(getPatientRxTranslator(Languages.ARABIC)("lastNameLabel"));
  });
});

describe("the clinician gender preference", () => {
  test("its third choice does not read as a bare no or none, except where the correction waits", () => {
    for (const language of LANGUAGES) {
      const third = translations.genderPreference.options[language][2];
      if (WAITING.includes(language)) {
        expect(third).toBe(SAVED_BEFORE[language][2]);
        continue;
      }
      expect(BARE_NO).not.toContain(third);
      // nor as the form's own "No" (the answer to "are you taking any medications?")
      expect(third).not.toBe(translations.currentMedications.options[language][1]);
    }
    expect(translations.genderPreference.options.Arabic[2]).toBe("بدون تفضيل");
  });

  test("each choice is saved as the word it was saved as before", () => {
    expect(translations.genderPreference.savedAs).toEqual(SAVED_BEFORE);
  });

  test("only the Arabic third choice is shown under another word than it is saved as", () => {
    const differs: string[] = [];
    for (const language of LANGUAGES) {
      translations.genderPreference.options[language].forEach((label, i) => {
        if (label !== translations.genderPreference.savedAs[language][i]) differs.push(`${language} ${i + 1}`);
      });
    }
    expect(differs).toEqual(["Arabic 3"]);
  });

  test("the form shows the corrected word and sends the saved one", () => {
    const form = { watch: () => "", setValue: () => undefined };
    for (const language of LANGUAGES) {
      const html = renderToStaticMarkup(
        React.createElement(GenderPreferenceField, { form: form as never, language }),
      );
      const values = [...html.matchAll(/role="radio"[^>]*\svalue="([^"]*)"/g)].map((m) => m[1]);
      expect(values).toEqual(SAVED_BEFORE[language]);
      for (const label of translations.genderPreference.options[language]) expect(html).toContain(`>${label}</label>`);
    }
  });
});

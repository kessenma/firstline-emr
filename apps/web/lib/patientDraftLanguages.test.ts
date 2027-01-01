// apps/web/lib/patientDraftLanguages.test.ts
//
// German on the patient side of the web (docs/features/languages, Phase 1 A).
//
// German has an entry in every patient text table, and reaches a patient only while the
// server setting PATIENT_DRAFT_LANGUAGES lists it. This file walks every way a German text
// could be asked for (a stored `patients.language`, a link's `lang`, a choice kept in the
// browser, a bot request, a menu) and holds, for each reader:
//
//   - setting unset: the answer for German is the English answer, character for character,
//     and the answers for the eight languages of before are untouched;
//   - setting on: the answer is German.
//
// It also holds the German entries to the English ones: every key, the same placeholders.
import { afterEach, describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, resolve } from "path";
import { setPatientDraftLanguages } from "@firstline/shared/constants/patientDraftLanguages";
import { Languages } from "@firstline/shared/constants/languages";
import { patientDraftLanguagesOn, patientDraftProfileField } from "./patientDraftLanguages";
import {
  getTranslation,
  languageEnumToString,
  offeredLanguageStrings,
  stringToLanguageEnum,
  translations,
} from "@/components/telegram-patient/container/intake-form/patient-form-translations";
import { LanguageSelector } from "@/components/telegram-patient/container/intake-form/view/LanguageSelector";
import { confirmationModal } from "@/components/telegram-patient/container/intake-form/confirmation/confirmation-drawer-translations";
import {
  accessDeniedTranslations,
  getAccessDeniedTranslation,
} from "@/components/telegram-patient/container/access-denied-translations";
import { newPatientTranslations } from "@/components/telegram-patient/aboutPage/NewPatientTranslations";
import {
  getVideoCallTranslation,
  videoCallPatientTranslations,
} from "@/components/patient-chart/videocall/video-call-patient-translations";
import { defaultTelegramPrompts } from "@/components/adminDashboard/sections/patient-intake/default-telegram-prompts";
import { notAvailableText, privacyLinkText } from "@/components/org/legalTranslations";
import { patientFooterText } from "@/components/org/patientFooterTranslations";
import { getLinkCodeMessages } from "@/utils/telegram/linkCodeMessages";
import { getRegistrationMessage } from "@/utils/telegram/postRegistrationConfirmation";
import { getRegistrationLinkMessage } from "@/utils/telegram/registrationLinkMessage";
import { readStoredLanguage } from "@/stores/useLanguageStore";
import { patientFromFhir, patientToFhir } from "@/lib/fhir/patient";
import { toPatientLanguage } from "@firstline/shared/org";
import { normalizeLanguage } from "@firstline/shared/constants/languages";

const WEB = resolve(import.meta.dir, "..");
const REPO = resolve(WEB, "../..");

/** The patient languages of before, in menu order. */
const EIGHT = ["English", "Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"] as const;

function on(setting = "German") {
  process.env.PATIENT_DRAFT_LANGUAGES = setting;
}

afterEach(() => {
  delete process.env.PATIENT_DRAFT_LANGUAGES;
  setPatientDraftLanguages(null);
});

/** `{name}` marks of a text, sorted. */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{[a-zA-Z_.]+\}/g)].map((m) => m[0]).sort();
}

/** Every `{ English: …, German: … }` object below `node`, with the path that leads to it. */
function entries(node: unknown, path: string[] = []): { path: string; entry: Record<string, unknown> }[] {
  if (!node || typeof node !== "object" || Array.isArray(node)) return [];
  const record = node as Record<string, unknown>;
  if ("English" in record) return [{ path: path.join("."), entry: record }];
  return Object.entries(record).flatMap(([key, value]) => entries(value, [...path, key]));
}

/** German next to English in a table keyed by language name at its leaves. */
function expectGermanLikeEnglish(table: unknown, expectedCount: number) {
  const found = entries(table);
  expect(found.length).toBe(expectedCount);
  for (const { path, entry } of found) {
    const english = entry.English;
    const german = entry.German;
    if (Array.isArray(english)) {
      expect(Array.isArray(german), path).toBe(true);
      expect((german as string[]).length, path).toBe(english.length);
      for (const item of german as string[]) expect(item.trim().length, path).toBeGreaterThan(0);
      continue;
    }
    expect(typeof german, path).toBe("string");
    expect((german as string).trim().length, path).toBeGreaterThan(0);
    expect(placeholders(german as string), path).toEqual(placeholders(english as string));
  }
}

describe("the setting, as the web reads it", () => {
  test("unset, empty or naming other languages: nothing is on and the profile gains no field", () => {
    for (const value of [undefined, "", " ", "French", "English,Arabic", "true"]) {
      if (value === undefined) delete process.env.PATIENT_DRAFT_LANGUAGES;
      else process.env.PATIENT_DRAFT_LANGUAGES = value;
      expect(patientDraftLanguagesOn()).toEqual([]);
      expect(patientDraftProfileField()).toEqual({});
      expect(Object.keys(patientDraftProfileField())).toEqual([]);
    }
  });

  test("German, by name or tag: the profile says so", () => {
    for (const value of ["German", "de", " german ", "German,French"]) {
      on(value);
      expect(patientDraftProfileField()).toEqual({ patientDraftLanguages: ["German"] });
    }
  });
});

describe("German entries: complete, with the placeholders of English", () => {
  test("intake form", () => {
    expectGermanLikeEnglish(translations, 32);
  });

  test("video-call page", () => {
    expectGermanLikeEnglish(videoCallPatientTranslations, 40);
  });

  test("access-denied page", () => {
    expectGermanLikeEnglish(accessDeniedTranslations, 7);
    // A bot command is never translated.
    expect(accessDeniedTranslations.codeLabel.German).toBe(accessDeniedTranslations.codeLabel.English);
  });

  test("confirmation drawer", () => {
    expectGermanLikeEnglish(confirmationModal, 8);
  });

  test("the bot's default prompts, the legal notes and the footer", () => {
    expectGermanLikeEnglish(defaultTelegramPrompts, 2);
    on();
    expect(notAvailableText("German")).not.toBe(notAvailableText("English"));
    expect(privacyLinkText("German")).toBe("Datenschutzhinweis lesen");
    expect(patientFooterText("German")).toEqual({ privacy: "Datenschutzhinweis", poweredBy: "Betrieben mit" });
  });

  test("the page about registering: the same shape and placeholders as English", () => {
    const english = newPatientTranslations.english;
    const german = newPatientTranslations.german;
    expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort());
    expect(german.steps.length).toBe(english.steps.length);
    const flat = (c: typeof english) => [
      c.title,
      c.subtitlePart1,
      c.subtitlePart2,
      c.subtitlePart3,
      ...c.steps.flatMap((s) => [s.title, s.description]),
      c.getStarted,
      c.buttonText,
      c.helpText,
      c.contactInfo,
    ];
    const e = flat(english);
    const g = flat(german);
    for (const [i, text] of g.entries()) {
      expect(text.trim().length).toBeGreaterThan(0);
      expect(placeholders(text)).toEqual(placeholders(e[i]));
    }
    expect(german.telegramLink).toBe(english.telegramLink);
  });

  test("link code messages: the name, the bot and the code are filled in, unchanged", () => {
    on();
    const german = getLinkCodeMessages("German");
    const english = getLinkCodeMessages("English");
    expect(german).not.toBe(english);
    expect(german.linkSuccess("Layla Haddad")).toContain("Layla Haddad");
    const instructions = german.patientInstructions("AB12CD", "example_bot");
    expect(instructions).toContain("@example_bot");
    expect(instructions).toContain("AB12CD");
    expect(instructions.split("\n").length).toBe(english.patientInstructions("AB12CD", "example_bot").split("\n").length);
    for (const key of ["linkPending", "linkInvalid", "linkRateLimited"] as const) {
      expect(german[key].trim().length).toBeGreaterThan(0);
      expect(german[key]).not.toBe(english[key]);
    }
  });
});

describe("setting unset: German is read as English, everywhere", () => {
  const GERMAN_SPELLINGS = ["German", "german", "GERMAN", " German "];

  test("the form's reader of a language", () => {
    expect(languageEnumToString("German")).toBe("English");
    expect(languageEnumToString(Languages.GERMAN)).toBe("English");
    for (const name of EIGHT) expect(languageEnumToString(name)).toBe(name);
    expect(languageEnumToString("Klingon")).toBe("English");
  });

  test("intake form texts", () => {
    for (const section of Object.keys(translations) as (keyof typeof translations)[]) {
      const entry = translations[section] as Record<string, unknown>;
      if (!("English" in entry)) continue;
      expect(getTranslation(section, "German"), section).toEqual(entry.English as string);
    }
  });

  test("video-call page texts", () => {
    for (const section of Object.keys(videoCallPatientTranslations) as (keyof typeof videoCallPatientTranslations)[]) {
      expect(getVideoCallTranslation(section, "German", { name: "Dr. Amira" }), section).toBe(
        getVideoCallTranslation(section, "English", { name: "Dr. Amira" }),
      );
    }
  });

  test("access-denied page texts", () => {
    for (const section of Object.keys(accessDeniedTranslations) as (keyof typeof accessDeniedTranslations)[]) {
      expect(getAccessDeniedTranslation(section, "German"), section).toBe(accessDeniedTranslations[section].English);
    }
  });

  test("bot replies made by the web", () => {
    for (const language of [...GERMAN_SPELLINGS, "de"]) {
      expect(getLinkCodeMessages(language), language).toBe(getLinkCodeMessages("English"));
    }
    for (const language of GERMAN_SPELLINGS) {
      expect(getRegistrationMessage(language, "Hope Clinic"), language).toBe(
        getRegistrationMessage("English", "Hope Clinic"),
      );
    }
    expect(getRegistrationLinkMessage(Languages.GERMAN, "Hope Clinic")).toBe(
      getRegistrationLinkMessage(Languages.ENGLISH, "Hope Clinic"),
    );
  });

  test("legal notes and the footer", () => {
    for (const language of GERMAN_SPELLINGS) {
      expect(notAvailableText(language)).toBe(notAvailableText("English"));
      expect(privacyLinkText(language)).toBe(privacyLinkText("English"));
      expect(patientFooterText(language)).toBe(patientFooterText("English"));
    }
  });

  test("a German choice kept in the browser from the time the setting was on", () => {
    const stored = { language: "German" as const, setLanguage: () => {} };
    expect(readStoredLanguage(stored).language).toBe("English");
    // The stored choice itself is left alone.
    expect(stored.language).toBe("German");
    // The eight languages come back as the very same state.
    for (const language of EIGHT) {
      const state = { language, setLanguage: () => {} };
      expect(readStoredLanguage(state)).toBe(state);
    }
  });

  test("the language menu of the form lists the eight languages of before, in order", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageSelector, { currentLanguage: "English", onLanguageChange: () => {} }),
    );
    const labels = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
    expect(labels).toEqual(EIGHT.map((l) => translations.languageButtons[l]));
    expect(offeredLanguageStrings()).toEqual([...EIGHT]);
    expect(html).not.toContain("Deutsch");
  });
});

describe("setting unset or on: the eight languages are answered as before", () => {
  function answers() {
    return EIGHT.map((language) => ({
      language,
      form: Object.keys(translations).map((s) => getTranslation(s as keyof typeof translations, language)),
      call: Object.keys(videoCallPatientTranslations).map((s) =>
        getVideoCallTranslation(s as keyof typeof videoCallPatientTranslations, language),
      ),
      denied: Object.keys(accessDeniedTranslations).map((s) =>
        getAccessDeniedTranslation(s as keyof typeof accessDeniedTranslations, language),
      ),
      linkCode: getLinkCodeMessages(language).patientInstructions("AB12CD", "example_bot"),
      registered: getRegistrationMessage(language, "Hope Clinic"),
      link: getRegistrationLinkMessage(stringToLanguageEnum(language), "Hope Clinic"),
      notAvailable: notAvailableText(language),
      footer: patientFooterText(language),
    }));
  }

  test("the same texts with the setting on", () => {
    const before = answers();
    on();
    expect(answers()).toEqual(before);
  });
});

describe("setting on: German is written", () => {
  test("the form's reader, texts and menu", () => {
    on();
    expect(languageEnumToString("German")).toBe("German");
    expect(getTranslation("firstName", "German")).toBe("Vorname");
    expect(getTranslation("dob", "German")).toBe("Geburtsdatum");
    expect(getVideoCallTranslation("callWithDoctor", "German", { name: "Dr. Amira" })).toBe("Videoanruf mit Dr. Amira");
    expect(getAccessDeniedTranslation("openTelegram", "German")).toBe("Telegram öffnen");
    const html = renderToStaticMarkup(
      React.createElement(LanguageSelector, { currentLanguage: "German", onLanguageChange: () => {} }),
    );
    const labels = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
    expect(labels).toEqual([...EIGHT.map((l) => translations.languageButtons[l]), "Deutsch"]);
  });

  test("bot replies made by the web, with the organization's name standing alone", () => {
    on();
    const registered = getRegistrationMessage("German", "Hope Clinic");
    expect(registered).toContain("bei Hope Clinic ");
    expect(registered).not.toContain("{org}");
    const link = getRegistrationLinkMessage(Languages.GERMAN, "Hope Clinic");
    expect(link).toBe("Willkommen bei Hope Clinic. Bitte füllen Sie das Anmeldeformular über den Link unten aus.");
  });

  test("the browser: told by the server through the organization profile", () => {
    setPatientDraftLanguages(["German"]);
    const stored = { language: "German" as const, setLanguage: () => {} };
    expect(readStoredLanguage(stored)).toBe(stored);
    expect(languageEnumToString("German")).toBe("German");
  });
});

describe("a stored German: read as English until switched on, and never rewritten", () => {
  // How a record comes to hold it: an import, staff typing it, a choice made while the
  // setting was on. Spellings as a spreadsheet or another system may write them.
  const STORED = ["German", "german", "GERMAN", " German "];

  test("setting unset: every reader answers English", () => {
    for (const stored of STORED) {
      expect(toPatientLanguage(stored)).toBe("English");
      expect(normalizeLanguage(stored)).toBe(Languages.ENGLISH);
      expect(getRegistrationMessage(stored, "Hope Clinic")).toBe(getRegistrationMessage("English", "Hope Clinic"));
      expect(patientFooterText(stored)).toEqual(patientFooterText("English"));
      expect(getLinkCodeMessages(stored).linkPending).toBe(getLinkCodeMessages("English").linkPending);
    }
    // The tag: one of the two readers takes two-letter tags for every language ("ar" is
    // Arabic there), so "de" follows the switch like the name does. The other reader takes
    // names only. A longer tag or the language's own name is English in both states.
    for (const tag of ["de", "DE"]) {
      expect(normalizeLanguage(tag)).toBe(Languages.ENGLISH);
      expect(toPatientLanguage(tag)).toBe("English");
      on();
      expect(normalizeLanguage(tag)).toBe(Languages.GERMAN);
      expect(toPatientLanguage(tag)).toBe("English");
      delete process.env.PATIENT_DRAFT_LANGUAGES;
    }
    for (const other of ["de-DE", "Deutsch"]) {
      expect(toPatientLanguage(other)).toBe("English");
      expect(normalizeLanguage(other)).toBe(Languages.ENGLISH);
      on();
      expect(toPatientLanguage(other)).toBe("English");
      expect(normalizeLanguage(other)).toBe(Languages.ENGLISH);
      delete process.env.PATIENT_DRAFT_LANGUAGES;
    }
  });

  test("switched on, then off again: German, then English, from the same stored value", () => {
    const stored = "German";
    on();
    expect(toPatientLanguage(stored)).toBe("German");
    expect(patientFooterText(stored)).toEqual(patientFooterText("German"));
    delete process.env.PATIENT_DRAFT_LANGUAGES;
    expect(toPatientLanguage(stored)).toBe("English");
    expect(patientFooterText(stored)).toEqual(patientFooterText("English"));
    expect(stored).toBe("German");
  });

  test("a FHIR import carrying de: stored as German (as before this work), read as English", () => {
    const incoming = {
      resourceType: "Patient" as const,
      id: "p-de-1",
      name: [{ family: "Muster", given: ["Erika"] }],
      communication: [{ language: { coding: [{ system: "urn:ietf:bcp:47", code: "de-DE" }] } }],
    };
    const { value } = patientFromFhir(incoming, { serverUrl: "https://emr.example.org/" });
    expect(value.language).toBe("German");
    expect(toPatientLanguage(value.language)).toBe("English");
    expect(normalizeLanguage(value.language)).toBe(Languages.ENGLISH);
    // and an export of that record still says de, whatever the setting: the value is kept
    const out = patientToFhir(
      { id: "11111111-1111-4111-8111-111111111111", firstName: "Erika", lastName: "Muster", language: value.language },
      { serverUrl: "https://emr.example.org/" },
    );
    expect(out.communication?.[0]?.language?.coding?.[0]?.code).toBe("de");
    on();
    expect(toPatientLanguage(value.language)).toBe("German");
  });
});

describe("no other way in", () => {
  const SKIP = new Set(["node_modules", ".next", "patient-portal", "portal", "i18n"]);
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name) || name.startsWith(".")) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.tsx?$/.test(name) && !name.includes(".test.")) out.push(p);
    }
    return out;
  }
  const sources = [...walk(WEB), ...walk(join(REPO, "packages/shared/src"))].map((p) => ({
    file: relative(REPO, p),
    text: readFileSync(p, "utf8"),
  }));

  // Every file that holds an entry named German. A new one must be added here, and its
  // reader must answer English with the setting unset (a case in the tests above, or in
  // packages/shared/src/medications/germanPatientTexts.test.ts).
  const HOLDS_GERMAN = [
    "apps/web/components/org/legalTranslations.ts",
    "apps/web/components/org/patientFooterTranslations.ts",
    "apps/web/components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx",
    "apps/web/components/patient-chart/videocall/video-call-patient-translations.ts",
    "apps/web/components/rxQrCode/PatientRxView.tsx",
    "apps/web/components/telegram-patient/aboutPage/LanguagePopover.tsx",
    "apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts",
    "apps/web/components/telegram-patient/container/access-denied-translations.ts",
    "apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-drawer-translations.ts",
    "apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts",
    "apps/web/lib/fhir/patient.ts",
    "apps/web/utils/telegram/linkCodeMessages.ts",
    "apps/web/utils/telegram/postRegistrationConfirmation.ts",
    "apps/web/utils/telegram/registrationLinkMessage.ts",
    "apps/web/utils/telegram/sendPatientDeletionMessage.ts",
    // the intake prompts moved here from the web app on main (default-telegram-prompts.ts)
    "packages/shared/src/admin/intakePrompts.ts",
    "packages/shared/src/constants/languages.ts",
    "packages/shared/src/constants/patientDraftLanguages.ts",
    // the machine-translation line; off German gets none (patientMachineLanguages.test.ts)
    "packages/shared/src/constants/patientMachineLine.ts",
    "packages/shared/src/legal-content/templates/patient.ts",
    "packages/shared/src/medications/cancellation.ts",
    "packages/shared/src/medications/patient-rx-translations.ts",
    "packages/shared/src/medications/prescription-message.ts",
    "packages/shared/src/org/types.ts",
    "packages/shared/src/video-call/invite-message.ts",
  ];

  test("the files that hold a German entry are the known ones", () => {
    const entry = /(^|[\s{,(])(German|german|GERMAN|\[Languages\.GERMAN\])\s*:/m;
    const found = sources.filter((s) => entry.test(s.text)).map((s) => s.file).sort();
    expect(found).toEqual([...HOLDS_GERMAN].sort());
  });

  test("no patient page reads the device's or the browser's language", () => {
    const patientSide = sources.filter((s) =>
      /components\/(telegram-patient|rxQrCode|org)\/|videocall\/PatientVideoCall|utils\/telegram\/|app\/(new-patient|telegram-patient|patient-privacy|call|rx)\//.test(
        s.file,
      ),
    );
    expect(patientSide.length).toBeGreaterThan(20);
    for (const s of patientSide) {
      expect(/navigator\.languages?\b|accept-language|language_code/i.test(s.text), s.file).toBe(false);
    }
  });

  test("the deletion notice is German only while the setting lists it", () => {
    const text = sources.find((s) => s.file === "apps/web/utils/telegram/sendPatientDeletionMessage.ts")!.text;
    expect(text).toContain("!isDraftPatientLanguageOff(language) && supportedLanguages.includes(");
    const german = /german: `([^`]*)`/.exec(text)?.[1] ?? "";
    const english = /english: `([^`]*)`/.exec(text)?.[1] ?? "";
    expect(placeholders(german)).toEqual(placeholders(english));
    expect(placeholders(german)).toEqual(["{name}"]);
  });

  test("the menus and lists that may offer German ask the switch", () => {
    const uses = (file: string, call: string) =>
      expect(sources.find((s) => s.file === file)!.text.includes(call), `${file}: ${call}`).toBe(true);
    uses("apps/web/components/rxQrCode/PatientRxView.tsx", "offeredLanguagesList().map(");
    uses("apps/web/components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx", "offeredLanguagesList().map(");
    uses("apps/web/components/telegram-patient/aboutPage/LanguagePopover.tsx", "isPatientLanguageSwitchedOn('German') ? [{");
    uses("apps/web/components/telegram-patient/aboutPage/NewPatientTimeline.tsx", "isPatientLanguageSwitchedOn('German') ? 'german' : 'english'");
    uses("apps/web/components/adminDashboard/sections/patient-intake/PatientIntakeView.tsx", ".filter(isPatientLanguageSwitchedOn)");
    uses("apps/web/lib/org/legal.ts", "isPatientDocument(kind) ? offeredPatientLanguages() : [BASE_LANGUAGE]");
    uses("apps/web/lib/org/legal.ts", "requested = toPatientLanguage(requested);");
    uses("apps/web/app/api/telegram-thread/new-thread/route.ts", "const supportedLanguages = offeredLanguagesList();");
    uses("apps/web/components/org/OrgProvider.tsx", "setPatientDraftLanguages(profile.patientDraftLanguages)");
    uses("apps/web/stores/useLanguageStore.ts", "return readStoredLanguage(useStoredLanguage())");
  });

  test("staff's own spoken languages stay the eight", () => {
    for (const file of ["apps/web/lib/auth.ts", "apps/web/app/api/user/[id]/route.ts"]) {
      const text = sources.find((s) => s.file === file)!.text;
      expect(text.includes("Object.values(Languages)"), file).toBe(false);
      expect(text.includes("LanguagesList.includes("), file).toBe(true);
    }
  });
});

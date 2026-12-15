// apps/web/lib/demo/intakeSamples.test.ts
//
// "Fill with sample data" (docs/features/demo-telegram-plan.md, Phase 2B):
// the made-up people cover every field of the form in each of its languages,
// are plainly made up, and one tap leaves the form ready to send.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { CountryCodesList } from "@firstline/shared/constants";
import { PATIENT_LANGUAGES, RTL_LANGUAGES } from "@firstline/shared/org";
import {
  getCountryOptions,
  translations,
} from "@/components/telegram-patient/container/intake-form/patient-form-translations";
import {
  NO_ALLERGIES_VALUE,
  intakeSampleFormValues,
  sampleDobValue,
} from "@/components/demo/intakeSampleValues";
import { intakeSampleForTap, intakeSamples } from "./intakeSamples";
import { DEMO_INTAKE_TEXTS } from "./intakeTexts";

const webRoot = join(import.meta.dir, "..", "..");
const formDir = join(webRoot, "components/telegram-patient/container/intake-form");
const viewModel = readFileSync(
  join(formDir, "view-model/NewPatientFormTelegramViewModel.tsx"),
  "utf8",
);

/** The names in the form's own list of fields (its validation schema). */
function formFieldNames(source: string): string[] {
  const start = source.indexOf("const formSchema = z.object({");
  const body = source.slice(start, source.indexOf("\n})", start));
  return [...body.matchAll(/^ {4}(\w+): z\b/gm)].map((m) => m[1]);
}

/** Fields the form requires before it can be sent (same schema: `.min(1`). */
function requiredFieldNames(source: string): string[] {
  const start = source.indexOf("const formSchema = z.object({");
  const body = source.slice(start, source.indexOf("\n})", start));
  return [...body.matchAll(/^ {4}(\w+): z\.string\(\)\.min\(1/gm)].map((m) => m[1]);
}

const fields = formFieldNames(viewModel);

describe("the form the samples are for", () => {
  test("its fields were read", () => {
    expect(fields).toContain("firstName");
    expect(fields).toContain("isPatientFields");
    expect(fields.length).toBeGreaterThanOrEqual(12);
    expect(requiredFieldNames(viewModel).length).toBeGreaterThanOrEqual(7);
  });

  test("it has no file or photo field: text is all a sample needs", () => {
    const sources = [...new Glob("**/*.{ts,tsx,jsx}").scanSync({ cwd: formDir })].map((file) =>
      readFileSync(join(formDir, file), "utf8"),
    );
    expect(sources.length).toBeGreaterThan(15);
    for (const source of sources) {
      expect(/type=["']file["']|new FormData\(|storageService/.test(source)).toBe(false);
    }
  });
});

describe("the made-up people", () => {
  test("a few per language, the same people in each", () => {
    for (const language of PATIENT_LANGUAGES) {
      const people = intakeSamples(language);
      expect(`${language}: ${people.length}`).toBe(`${language}: 3`);
      expect(people.map((p) => p.dob)).toEqual(intakeSamples("English").map((p) => p.dob));
    }
  });

  test("one tap covers every field of the form, in every language", () => {
    for (const language of PATIENT_LANGUAGES) {
      for (const sample of intakeSamples(language)) {
        const values = intakeSampleFormValues(sample, language) as unknown as Record<
          string,
          unknown
        >;
        // A field the form gains must be given to the samples too.
        expect(Object.keys(values).sort()).toEqual([...fields].sort());
        for (const name of requiredFieldNames(viewModel)) {
          expect(`${language} ${name}: ${String(values[name]).trim() !== ""}`).toBe(
            `${language} ${name}: true`,
          );
        }
        // The two the form leaves optional are filled as well.
        expect(String(values.currentMeds).trim()).not.toBe("");
        expect(String(values.allergies).trim()).not.toBe("");
        expect(values.preferredLanguage).toBe(language);
      }
    }
  });

  test("choices are the form's own words for them", () => {
    for (const language of PATIENT_LANGUAGES) {
      const doctors = translations.genderPreference.options[language];
      const picked = new Set<string>();
      for (const sample of intakeSamples(language)) {
        const values = intakeSampleFormValues(sample, language);
        expect(getCountryOptions(language)).toContain(values.country);
        expect(doctors).toContain(values.genderPreference);
        expect(CountryCodesList as string[]).toContain(values.phone.countryCode);
        picked.add(values.genderPreference);
      }
      // Between them the three people show all three choices.
      expect(picked.size).toBe(3);
    }
  });

  test("the date of birth is a day in the past, kept the way the date field keeps it", () => {
    for (const sample of intakeSamples("English")) {
      expect(sample.dob).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const value = sampleDobValue(sample.dob);
      const date = new Date(value);
      expect(value).toBe(date.toISOString());
      expect(date.getTime()).toBeLessThan(Date.now());
      // Local midnight of that day, as a pick in the calendar gives.
      expect([date.getFullYear(), date.getMonth() + 1, date.getDate()]).toEqual(
        sample.dob.split("-").map(Number),
      );
      expect([date.getHours(), date.getMinutes()]).toEqual([0, 0]);
    }
  });

  test("phone numbers are from the range kept for made-up numbers", () => {
    const numbers = new Set<string>();
    for (const language of PATIENT_LANGUAGES) {
      for (const sample of intakeSamples(language)) {
        expect(sample.phone.countryCode).toBe("+1");
        // 555-01xx, under an area code nobody has.
        expect(sample.phone.phoneNumber).toMatch(/^55555501\d\d$/);
        numbers.add(sample.phone.phoneNumber);
      }
    }
    expect(numbers.size).toBe(3);
  });

  test("one of them has no allergies, one is a child whose parent writes", () => {
    for (const language of PATIENT_LANGUAGES) {
      const values = intakeSamples(language).map((s) => intakeSampleFormValues(s, language));
      expect(values.filter((v) => v.allergies === NO_ALLERGIES_VALUE).length).toBe(1);
      const byRelative = values.filter((v) => !v.isPatientFields.isPatient);
      expect(byRelative.length).toBe(1);
      expect(byRelative[0].isPatientFields.patientRelation.trim()).not.toBe("");
      for (const v of values.filter((x) => x.isPatientFields.isPatient)) {
        expect(v.isPatientFields.patientRelation).toBe("");
      }
    }
  });

  test("nobody shares a name with a seeded patient, and no address is asked or given", () => {
    const seed = readFileSync(join(webRoot, "lib/demo/seed.ts"), "utf8");
    for (const sample of intakeSamples("English")) {
      expect(seed.includes(`lastName: "${sample.lastName}"`)).toBe(false);
    }
    expect(intakeSamples("English").map((s) => s.lastName)).toEqual(["Sample", "Example", "Trial"]);
    expect(fields.some((name) => /address|street|email/i.test(name))).toBe(false);
  });

  test("taps walk through the people and start again", () => {
    const people = intakeSamples("French");
    expect(intakeSampleForTap("French", 0)).toEqual(people[0]);
    expect(intakeSampleForTap("French", 1)).toEqual(people[1]);
    expect(intakeSampleForTap("French", 2)).toEqual(people[2]);
    expect(intakeSampleForTap("French", 3)).toEqual(people[0]);
    expect(intakeSampleForTap("French", -1)).toEqual(people[2]);
  });
});

describe("what the form says on a demo", () => {
  test("every line in every language of the form", () => {
    expect(Object.keys(DEMO_INTAKE_TEXTS).sort()).toEqual([...PATIENT_LANGUAGES].sort());
    for (const language of PATIENT_LANGUAGES) {
      const texts = DEMO_INTAKE_TEXTS[language];
      expect(Object.keys(texts).sort()).toEqual(
        ["afterSending", "agreement", "fill", "note", "ticked"].sort(),
      );
      for (const [key, text] of Object.entries(texts)) {
        expect(`${language} ${key}: ${text.trim().length > 5}`).toBe(`${language} ${key}: true`);
        // Short enough for a phone: a line or two.
        expect(text.length).toBeLessThan(140);
      }
    }
  });

  test("the English is the plan's wording", () => {
    expect(DEMO_INTAKE_TEXTS.English.note).toBe(
      "Demo: use made-up details. Other visitors can see this patient until the next reset.",
    );
    expect(DEMO_INTAKE_TEXTS.English.fill).toBe("Fill with sample data");
    expect(DEMO_INTAKE_TEXTS.English.afterSending).toBe(
      "Back in the demo, look at the patient dashboard and the bell.",
    );
  });

  test("no translation is the English left in place", () => {
    for (const language of PATIENT_LANGUAGES.filter((l) => l !== "English")) {
      for (const key of ["note", "fill", "afterSending", "agreement", "ticked"] as const) {
        expect(DEMO_INTAKE_TEXTS[language][key]).not.toBe(DEMO_INTAKE_TEXTS.English[key]);
      }
      expect(intakeSamples(language)[0].chiefComplaint).not.toBe(
        intakeSamples("English")[0].chiefComplaint,
      );
    }
    // The four right-to-left languages are written in their own script.
    for (const language of RTL_LANGUAGES) {
      expect(/[\u0600-\u06FF]/.test(DEMO_INTAKE_TEXTS[language].note)).toBe(true);
      expect(/[\u0600-\u06FF]/.test(intakeSamples(language)[0].firstName)).toBe(true);
    }
  });
});

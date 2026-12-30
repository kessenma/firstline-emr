// The intake form's date of birth names the month in the patient's language (Q19), after its
// number ("1 · يناير"; open-prs board, PR-Q11 and PR-Q12).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";
import { dateEntryMonthLabels } from "@firstline/shared/patient-utils";
import { PatientInfoFields } from "./PatientInfoFields";

function render(language: string) {
  function Wrapper() {
    const form = useForm({ defaultValues: { dob: "" } });
    return React.createElement(
      FormProvider,
      form as never,
      React.createElement(PatientInfoFields, { form: form as never, language }),
    );
  }
  return renderToStaticMarkup(React.createElement(Wrapper));
}

const options = (html: string) => [...html.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);

describe("the intake form's date of birth", () => {
  const cases: [string, string][] = [
    ["English", "en"],
    ["Arabic", "ar"],
    ["Farsi", "fa"],
    ["Pashto", "ps"],
    ["Turkish", "tr"],
    ["Urdu", "ur"],
    ["Spanish", "es"],
    ["French", "fr"],
  ];
  for (const [language, locale] of cases) {
    test(`${language}: the months are numbered and named in ${language}`, () => {
      const shown = options(render(language));
      for (const month of dateEntryMonthLabels(locale)) expect(shown).toContain(month);
    });
  }
});

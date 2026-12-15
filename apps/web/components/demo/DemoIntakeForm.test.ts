// apps/web/components/demo/DemoIntakeForm.test.ts
//
// The demo's additions to the patient form (docs/features/demo-telegram-plan.md,
// Phase 2B) exist on a demo and nowhere else, whoever mounts them.

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_NOTICE } from "@firstline/shared/demo";
import { PATIENT_LANGUAGES, type PublicOrgProfile } from "@firstline/shared/org";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DEMO_INTAKE_TEXTS } from "@/lib/demo/intakeTexts";
import { DemoAfterSendingLine, DemoAgreementNote, DemoIntakeNote } from "./DemoIntakeForm";

const demoProfile: PublicOrgProfile = {
  ...DEFAULT_ORG_PROFILE,
  demo: { roles: ["admin"], notice: DEMO_NOTICE },
};

function render(profile: PublicOrgProfile, child: React.ReactElement): string {
  return renderToStaticMarkup(React.createElement(OrgProvider, { profile }, child));
}

const pieces = (language: string) => [
  React.createElement(DemoIntakeNote, { language, onFill: () => {} }),
  React.createElement(DemoAfterSendingLine, { language }),
  React.createElement(DemoAgreementNote, { language, sampleUsed: true }),
];

/** What a browser shows for the markup's text. */
const shown = (html: string) => html.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("on an organization's server", () => {
  test("every piece renders nothing", () => {
    for (const profile of [DEFAULT_ORG_PROFILE, { ...DEFAULT_ORG_PROFILE, demo: null }]) {
      for (const piece of pieces("English")) expect(render(profile, piece)).toBe("");
    }
  });
});

describe("the patient form", () => {
  test("the note and the fill button, in each of the form's languages", () => {
    for (const language of PATIENT_LANGUAGES) {
      const html = shown(
        render(demoProfile, React.createElement(DemoIntakeNote, { language, onFill: () => {} })),
      );
      expect(html).toContain(DEMO_INTAKE_TEXTS[language].note);
      expect(html).toContain(`${DEMO_INTAKE_TEXTS[language].fill}</button>`);
      expect(html).toContain('type="button"');
      const rtl = ["Arabic", "Farsi", "Pashto", "Urdu"].includes(language);
      expect(html).toContain(rtl ? 'dir="rtl"' : 'dir="ltr"');
    }
  });

  test("a language the form doesn't have falls back to English", () => {
    const html = shown(
      render(
        demoProfile,
        React.createElement(DemoIntakeNote, { language: "Klingon", onFill: () => {} }),
      ),
    );
    expect(html).toContain(DEMO_INTAKE_TEXTS.English.note);
  });

  test("after sending: where to look", () => {
    const html = shown(
      render(demoProfile, React.createElement(DemoAfterSendingLine, { language: "English" })),
    );
    expect(html).toContain("Back in the demo, look at the patient dashboard and the bell.");
  });

  test("the agreement window says demo, and says why boxes are ticked only when they are", () => {
    const plain = shown(
      render(
        demoProfile,
        React.createElement(DemoAgreementNote, { language: "English", sampleUsed: false }),
      ),
    );
    const sample = shown(
      render(
        demoProfile,
        React.createElement(DemoAgreementNote, { language: "English", sampleUsed: true }),
      ),
    );
    expect(plain).toContain("Demo: these are the terms of a made-up clinic.");
    expect(plain).not.toContain("ticked");
    expect(sample).toContain("The boxes are ticked because you used the sample data.");
  });
});

describe("the product's form is told about the demo only through these pieces", () => {
  const formRoot = join(import.meta.dir, "..", "telegram-patient");
  const container = readFileSync(join(formRoot, "TelegramPatientFormContainer.tsx"), "utf8");
  const agreement = readFileSync(
    join(formRoot, "container/intake-form/confirmation/confirmation-content.tsx"),
    "utf8",
  );

  test("boxes start ticked only after the sample button was used", () => {
    expect(container).toContain("tickRequired={demoSample !== null}");
    // Nothing but the demo's button sets it.
    expect(container.match(/setDemoSample\(/g)).toHaveLength(1);
    expect(container.indexOf("setDemoSample(")).toBeGreaterThan(container.indexOf("<DemoIntakeNote"));
    expect(agreement).toContain("tickRequired = false");
  });

  test("the form's own files don't ask whether this is a demo", () => {
    for (const source of [container, agreement]) {
      expect(/useDemo\(|isDemo\(/.test(source)).toBe(false);
    }
  });
});

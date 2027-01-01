// apps/web/components/demo/AddDemoPatients.test.ts
//
// "Add demo patients" on the web patient list (Kyle's DP1): drawn only for a demo visitor's own
// session, surgical or telehealth, with the language choice (Arabic, English, Mix) and the
// shared words; nothing on an organization's server or for the reviewer. The patient list
// mounts it where the sample-intake strip used to be.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ADD_DEMO_PATIENTS_TEXT as T, DEMO_NOTICE, type DemoInfo } from "@firstline/shared/demo";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { AddDemoPatients } from "./AddDemoPatients";

function render(profile: PublicOrgProfile): string {
  return renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      React.createElement(OrgProvider, { profile }, React.createElement(AddDemoPatients)),
    ),
  );
}

const demo = (extra: Partial<DemoInfo>): PublicOrgProfile => ({
  ...DEFAULT_ORG_PROFILE,
  demo: { roles: ["admin"], notice: DEMO_NOTICE, ...extra } as DemoInfo,
});

describe("Add demo patients on the web", () => {
  test("nothing on an organization's server, nor for a demo session that isn't a visitor's own", () => {
    expect(render(DEFAULT_ORG_PROFILE)).toBe("");
    expect(render(demo({}))).toBe("");
  });

  test("a visitor, surgical (setup null) or telehealth: the language choice, the button and the note", () => {
    for (const setup of [null, "telehealth", "surgical"] as const) {
      const html = render(demo({ setup }));
      expect(html).toContain("data-demo-add-patients");
      expect(html).toContain(`>${T.button}<`);
      expect(html).toContain(T.note());
      expect(html).toContain(`aria-label="${T.languageLabel}"`);
      const radios = [...html.matchAll(/role="radio"[^>]*>(?:<[^>]+>)*([^<]+)</g)].map((m) => m[1]);
      expect(radios).toEqual(["Arabic", "English", "Mix"]);
      expect(html).toContain('role="status"');
    }
  });

  test("the patient list mounts it in place of the sample-intake strip", () => {
    const view = readFileSync(join(import.meta.dir, "..", "patient-dashboard", "DashboardView.tsx"), "utf8");
    expect(view).toContain("<AddDemoPatients ");
    expect(view).not.toContain("SampleIntakeStrip");
  });
});

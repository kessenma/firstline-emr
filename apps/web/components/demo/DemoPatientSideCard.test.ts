// apps/web/components/demo/DemoPatientSideCard.test.ts
//
// "Try the patient's side" on the patient dashboard
// (docs/features/demo-telegram-plan.md, Phase 2B): on a demo, and nowhere else.

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_NOTICE } from "@firstline/shared/demo";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DemoPatientSideCard } from "./DemoPatientSideCard";

const demoProfile: PublicOrgProfile = {
  ...DEFAULT_ORG_PROFILE,
  demo: { roles: ["admin"], notice: DEMO_NOTICE },
};

function render(profile: PublicOrgProfile): string {
  return renderToStaticMarkup(
    React.createElement(OrgProvider, { profile }, React.createElement(DemoPatientSideCard)),
  ).replace(/&#x27;/g, "'");
}

describe("the card on the patient dashboard", () => {
  test("on an organization's server it renders nothing", () => {
    expect(render(DEFAULT_ORG_PROFILE)).toBe("");
    expect(render({ ...DEFAULT_ORG_PROFILE, demo: null })).toBe("");
  });

  test("on a demo it says what it is for, with one button that submits nothing by itself", () => {
    const html = render(demoProfile);
    expect(html).toContain("Try the patient's side");
    expect(html).toContain(
      "A new patient reaches the clinic through a short form. Fill it in yourself and watch the patient arrive here.",
    );
    expect(html).toContain("Open the patient form</button>");
    expect(html).toContain(">Close</span>");
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html.match(/type="button"/g)).toHaveLength(2);
  });

  test("the dashboard mounts it once", () => {
    const view = readFileSync(
      join(import.meta.dir, "..", "patient-dashboard", "DashboardView.tsx"),
      "utf8",
    );
    expect(view.match(/<DemoPatientSideCard \/>/g)).toHaveLength(1);
  });

  test("it asks the demo's own route, and nothing else", () => {
    const source = readFileSync(join(import.meta.dir, "DemoPatientSideCard.tsx"), "utf8");
    expect(source.match(/fetch\(/g)).toHaveLength(1);
    expect(source).toContain('fetch("/api/demo/intake", { method: "POST" })');
  });
});

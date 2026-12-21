// apps/web/components/demo/EnterDemoCard.test.ts
//
// The entry card on the sign-in page of a demo server: one button per role the server offers,
// the default first and worded as before, and nothing on an organization's server
// (docs/features/demo-mode-contract.md, sections 2 and 7).

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEMO_ENTRY_NOTE, DEMO_NOTICE, type DemoRole } from "@firstline/shared/demo";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DEMO_ROLES } from "@/lib/demo/info";
import { DEMO_DOCTOR_ENTRY_NOTE, EnterDemoCard } from "./EnterDemoCard";

function render(profile: PublicOrgProfile): string {
  return renderToStaticMarkup(
    React.createElement(OrgProvider, { profile }, React.createElement(EnterDemoCard)),
  );
}

const demoWith = (roles: DemoRole[]): PublicOrgProfile => ({
  ...DEFAULT_ORG_PROFILE,
  demo: { roles, notice: DEMO_NOTICE },
});

const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));

describe("the entry card", () => {
  test("renders nothing on an organization's server", () => {
    expect(render(DEFAULT_ORG_PROFILE)).toBe("");
    expect(render({ ...DEFAULT_ORG_PROFILE, demo: null })).toBe("");
  });

  test("with the roles this server offers: the usual entry first, then the doctor", () => {
    const html = render(demoWith([...DEMO_ROLES]));
    expect(buttons(html)).toEqual(["Enter the demo", "Enter as a doctor"]);
    expect(html).toContain("Made-up patients. Resets every night.");
    expect(html).toContain("You come in as an admin of a made-up clinic");
    expect(html).toContain(DEMO_DOCTOR_ENTRY_NOTE);
    // Buttons, not a form: nothing here can be submitted with a typed value.
    expect(html.match(/type="button"/g)).toHaveLength(2);
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });

  test("a server that offers only the admin shows the card as it was", () => {
    const html = render(demoWith(["admin"]));
    expect(buttons(html)).toEqual(["Enter the demo"]);
    expect(html).not.toContain("doctor");
  });

  test("a role this card has no button for adds none", () => {
    expect(buttons(render(demoWith(["admin", "triage"])))).toEqual(["Enter the demo"]);
  });

  test("the server's line on what a visitor gets and when it is cleared, when it sends one", () => {
    const withNote: PublicOrgProfile = {
      ...DEFAULT_ORG_PROFILE,
      demo: { roles: [...DEMO_ROLES], notice: DEMO_NOTICE, entryNote: DEMO_ENTRY_NOTE },
    };
    const html = render(withNote);
    expect(html).toContain("data-demo-entry-note");
    expect(html).toContain("cleared after a day without use");
    expect(html).toContain("The patients are shared with other visitors and reset every night.");
    // An older server sends none: no empty line.
    expect(render(demoWith([...DEMO_ROLES]))).not.toContain("data-demo-entry-note");
  });

  test("the entry line is short and says plainly what is shared", () => {
    expect(DEMO_ENTRY_NOTE.length).toBeLessThanOrEqual(160);
    expect(DEMO_ENTRY_NOTE).toMatch(/shared/);
  });

  test("the doctor's line is one short sentence pair, in plain words", () => {
    expect(DEMO_DOCTOR_ENTRY_NOTE.length).toBeLessThanOrEqual(100);
    expect(DEMO_DOCTOR_ENTRY_NOTE).not.toMatch(/beta|ASA/i);
  });
});

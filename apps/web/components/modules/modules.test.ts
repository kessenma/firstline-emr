// apps/web/components/modules/modules.test.ts
// The client side of the modules seam: useModule / ModuleGate read the organization profile the
// layout passes down, a profile without `modules` means today's app, and the switched-off page
// says the module's sentence.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { moduleOffMessage } from "@firstline/shared/modules";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { ModuleGate } from "./ModuleGate";
import { MODULE_OFF_TITLE, ModuleOffPage } from "./ModuleOffPage";
import { useModule, useModules, type ModuleKey } from "./useModule";

const withOrg = (profile: Partial<PublicOrgProfile>, child: React.ReactElement) =>
  renderToStaticMarkup(
    React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, ...profile }, children: child }),
  );

function Probe({ module }: { module: ModuleKey }) {
  return React.createElement("i", null, useModule(module) ? "on" : "off");
}
function List() {
  return React.createElement("i", null, useModules().join(","));
}
const gate = (module: ModuleKey) =>
  React.createElement(ModuleGate, { module, fallback: "hidden", children: React.createElement("b", null, "shown") });

describe("useModule and ModuleGate", () => {
  test("no profile at all (the default context): surgery on, anesthesia off", () => {
    expect(renderToStaticMarkup(React.createElement(Probe, { module: "surgery" }))).toBe("<i>on</i>");
    expect(renderToStaticMarkup(React.createElement(Probe, { module: "anesthesia_record" }))).toBe("<i>off</i>");
  });

  test("a profile without `modules` (an older server): today's app", () => {
    expect(withOrg({}, gate("surgery"))).toBe("<b>shown</b>");
    expect(withOrg({}, gate("anesthesia_record"))).toBe("hidden");
    expect(withOrg({ betaFeatures: [ANESTHESIA_RECORD_FEATURE] }, gate("anesthesia_record"))).toBe("<b>shown</b>");
  });

  test("what the server says is on is what shows", () => {
    expect(withOrg({ modules: ["surgery"] }, React.createElement(List))).toBe("<i>surgery</i>");
    expect(
      withOrg({ modules: ["surgery", "anesthesia_record"], betaFeatures: [ANESTHESIA_RECORD_FEATURE] }, React.createElement(List)),
    ).toBe("<i>surgery,anesthesia_record</i>");
    expect(withOrg({ modules: [] }, gate("surgery"))).toBe("hidden");
  });

  test("the anesthesia record needs surgery, whatever its Beta switch", () => {
    expect(withOrg({ modules: [], betaFeatures: [ANESTHESIA_RECORD_FEATURE] }, gate("anesthesia_record"))).toBe("hidden");
  });
});

describe("the switched-off page (D10)", () => {
  test("says it is switched off and the module's sentence, with a way home", () => {
    const html = renderToStaticMarkup(React.createElement(ModuleOffPage, { message: moduleOffMessage("surgery") }));
    expect(html).toContain(MODULE_OFF_TITLE);
    expect(html).toContain("Surgery and theatre is switched off for this organization.");
    expect(html).toContain('href="/home"');
  });
});

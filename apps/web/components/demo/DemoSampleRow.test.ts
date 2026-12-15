// apps/web/components/demo/DemoSampleRow.test.ts
//
// "Use a sample" exists on a demo and nowhere else, whoever mounts the row
// (docs/features/demo-mode-plan.md, D10 and Q12).

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEMO_NOTICE } from "@firstline/shared/demo";
import type { PublicOrgProfile } from "@firstline/shared/org";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { DemoSampleRow } from "./DemoSampleRow";

function render(profile: PublicOrgProfile, kinds: Array<"photo" | "voice">): string {
  return renderToStaticMarkup(
    React.createElement(
      OrgProvider,
      { profile },
      React.createElement(DemoSampleRow, { kinds, onSample: () => {} }),
    ),
  );
}

const demoProfile: PublicOrgProfile = {
  ...DEFAULT_ORG_PROFILE,
  demo: { roles: ["admin"], notice: DEMO_NOTICE },
};

describe("Use a sample", () => {
  test("renders nothing on an organization's server", () => {
    expect(render(DEFAULT_ORG_PROFILE, ["photo", "voice"])).toBe("");
    expect(render({ ...DEFAULT_ORG_PROFILE, demo: null }, ["photo"])).toBe("");
  });

  test("one kind: the button reads exactly \"Use a sample\", with the label beside it", () => {
    const html = render(demoProfile, ["photo"]);
    expect(html).toContain(">Use a sample</button>");
    expect(html).toContain("Demo: kept on this device, not uploaded");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('type="button"');
  });

  test("two kinds: one button each, named", () => {
    const html = render(demoProfile, ["photo", "voice"]);
    expect(html).toContain(">Use a sample photo</button>");
    expect(html).toContain(">Use a sample voice note</button>");
    expect(html.match(/<button/g)).toHaveLength(2);
  });
});

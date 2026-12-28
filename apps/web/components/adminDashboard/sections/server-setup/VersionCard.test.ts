// apps/web/components/adminDashboard/sections/server-setup/VersionCard.test.ts
//
// Server Setup's version card names the version number above the commit
// (docs/features/versions-and-whats-new/plan.md, D12).

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { VersionInfo } from "@/lib/server-config/version";
import VersionCard from "./VersionCard";

const base: VersionInfo = {
  version: "1.2.0",
  commit: "abc1234".padEnd(40, "0"),
  shortCommit: "abc1234",
  branch: "stable",
  repo: "kessenma/firstline-emr",
  status: "current",
  behindBy: 0,
};

function versionLine(v: Partial<VersionInfo>): string {
  const html = renderToStaticMarkup(React.createElement(VersionCard, { version: { ...base, ...v } }));
  const m = /<p[^>]*data-testid="server-version"[^>]*>(.*?)<\/p>/.exec(html);
  return (m?.[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

describe("VersionCard", () => {
  test("a release reads as its number", () => {
    expect(versionLine({ version: "1.2.0" })).toBe("1.2.0");
  });

  test("commits after a release, with the full version beside it", () => {
    expect(versionLine({ version: "1.2.0+12.abc1234" })).toBe("1.2.0 plus 12 commits 1.2.0+12.abc1234");
  });

  test("before the first release", () => {
    expect(versionLine({ version: "0.0.0-abc1234" })).toBe("No release yet 0.0.0-abc1234");
  });

  test("the commit and branch stay where they were", () => {
    const html = renderToStaticMarkup(React.createElement(VersionCard, { version: base }));
    expect(html).toContain("abc1234");
    expect(html).toContain("stable");
    expect(html).toContain("Up to date");
  });
});

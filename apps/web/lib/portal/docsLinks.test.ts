// apps/web/lib/portal/docsLinks.test.ts
//
// Every docs address the portal shows (PORTAL_DOCS_LINKS, docs/features/patient-portal/docs.md →
// In-app help links) points at a page that exists under apps/docs/content/docs/, and at an
// anchor that exists on it: a custom heading id (`## Title [#id]`) or a heading's slug. Phase 2
// adds the patient help link; Phase 4 adds the admin and staff links to CHECKED.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PORTAL_DOCS_BASE, PORTAL_DOCS_LINKS, portalDocsUrl, type PortalDocsLink } from "@firstline/shared/patient-portal";

const docsRoot = join(import.meta.dir, "..", "..", "..", "docs", "content", "docs");

/** The links whose pages have shipped (a link is added here in the package that writes its page). */
const CHECKED: PortalDocsLink[] = ["patientHelp", "adminPage", "countryRules", "staffPage"];

/** Links between pages the portal's docs rely on (one-line edits in other pages point here). */
const PAGE_LINKS = [
  "/admin/patient-portal/#organization-defaults",
  "/clinicians/portal-patients/",
  "/leadership/data-and-privacy/",
  "/clinicians/prescriptions/",
  "/clinicians/video-calls/",
];

/** The .mdx file behind a docs path: /a/b/ → a/b.mdx or a/b/index.mdx. */
function pageFile(path: string): string | null {
  const clean = path.replace(/^\/+|\/+$/g, "");
  for (const candidate of [`${clean}.mdx`, `${clean}/index.mdx`]) {
    const file = join(docsRoot, candidate);
    if (existsSync(file)) return file;
  }
  return null;
}

/** Heading anchors the way the docs site makes them (github-slugger rules, `[#id]` overrides). */
function anchorsOf(mdx: string): Set<string> {
  const anchors = new Set<string>();
  for (const line of mdx.split("\n")) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!heading) continue;
    const text = heading[1]!.trim();
    const custom = /\[#([A-Za-z0-9_-]+)\]\s*$/.exec(text);
    if (custom) {
      anchors.add(custom[1]!);
      continue;
    }
    anchors.add(
      text
        .toLowerCase()
        .replace(/[`*_~]/g, "")
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .trim()
        .replace(/\s/g, "-"),
    );
  }
  return anchors;
}

describe("in-app docs links", () => {
  test("the base is the docs site and every link is a path with a trailing slash", () => {
    expect(PORTAL_DOCS_BASE).toBe("https://docs.firstline.care");
    for (const path of Object.values(PORTAL_DOCS_LINKS)) expect(path).toMatch(/^\/[a-z0-9/-]+\/(#[a-z0-9-]+)?$/);
  });

  for (const key of CHECKED) {
    test(`${key}: the page and its anchor exist`, () => {
      const [path, anchor] = PORTAL_DOCS_LINKS[key].split("#") as [string, string | undefined];
      const file = pageFile(path);
      expect(file, `${key} → ${path}`).not.toBeNull();
      if (anchor) expect(anchorsOf(readFileSync(file!, "utf8")).has(anchor), `${key} → #${anchor}`).toBe(true);
      expect(portalDocsUrl(key)).toBe(`${PORTAL_DOCS_BASE}${PORTAL_DOCS_LINKS[key]}`);
    });
  }

  test("pages the portal's docs link between exist, with their anchors", () => {
    for (const link of PAGE_LINKS) {
      const [path, anchor] = link.split("#") as [string, string | undefined];
      const file = pageFile(path);
      expect(file, link).not.toBeNull();
      if (anchor) expect(anchorsOf(readFileSync(file!, "utf8")).has(anchor), link).toBe(true);
    }
    expect(pageFile("/admin/no-such-page/")).toBeNull();
  });

  test("the anchor rules read headings as the site does", () => {
    expect(anchorsOf("## Check your country's rules\n### Signing out [#sign-out]")).toEqual(
      new Set(["check-your-countrys-rules", "sign-out"]),
    );
  });
});

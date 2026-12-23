// apps/web/lib/portal/settingsDocsLinks.test.ts
//
// The docs links Phase 4 shows (docs/features/patient-portal/docs.md → In-app help links): the
// mission card's two, the organization card's and the chart badge's "How this works". Each linked
// page must exist under apps/docs/content/docs/, and an anchor must be a `[#id]` or a heading's
// slug. Phase 2 creates lib/portal/docsLinks.test.ts with its own entry; at the merge these
// three entries fold into it (report → Needs from lead) and this file goes.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { PORTAL_DOCS_LINKS, type PortalDocsLink } from "@firstline/shared/patient-portal";

const DOCS = resolve(import.meta.dir, "../../../docs/content/docs");

/** The MDX file a docs path is served from: `/a/b/` → a/b.mdx or a/b/index.mdx. */
function pageFile(path: string): string | null {
  const clean = path.replace(/^\/+|\/+$/g, "");
  for (const file of [`${clean}.mdx`, `${clean}/index.mdx`]) {
    if (existsSync(resolve(DOCS, file))) return resolve(DOCS, file);
  }
  return null;
}

/** Heading ids on a page: explicit `[#id]` and the slug of every heading. */
function anchors(mdx: string): Set<string> {
  const out = new Set<string>();
  for (const line of mdx.split("\n")) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!heading) continue;
    const explicit = /\[#([a-z0-9-]+)\]\s*$/.exec(heading[1]);
    if (explicit) {
      out.add(explicit[1]);
      continue;
    }
    out.add(
      heading[1]
        .toLowerCase()
        .replace(/[`*_]/g, "")
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-"),
    );
  }
  return out;
}

function check(path: string) {
  const [page, anchor] = path.split("#");
  const file = pageFile(page);
  expect(file, `${path}: no page`).not.toBeNull();
  if (anchor) expect(anchors(readFileSync(file!, "utf8")).has(anchor), `${path}: no anchor`).toBe(true);
}

describe("Phase 4 docs links lead to a page (and anchor) that exists", () => {
  for (const link of ["adminPage", "countryRules", "staffPage"] as PortalDocsLink[]) {
    test(link, () => check(PORTAL_DOCS_LINKS[link]));
  }

  test("links between the new pages and the one-line edits", () => {
    for (const path of [
      "/admin/patient-portal/#organization-defaults",
      "/clinicians/portal-patients/",
      "/leadership/data-and-privacy/",
      "/clinicians/prescriptions/",
      "/clinicians/video-calls/",
    ]) {
      check(path);
    }
  });

  test("the checker itself refuses a missing page and a missing anchor", () => {
    expect(pageFile("/admin/no-such-page/")).toBeNull();
    const mdx = readFileSync(pageFile(PORTAL_DOCS_LINKS.adminPage)!, "utf8");
    expect(anchors(mdx).has("no-such-anchor")).toBe(false);
  });
});

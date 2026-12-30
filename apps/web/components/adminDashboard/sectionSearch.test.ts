// apps/web/components/adminDashboard/sectionSearch.test.ts
//
// The dashboard search matches the title, the subtitle and the category name from the shared
// list, as the phone does (docs/features/admin-parity, W4).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_CATEGORY_LABELS, ADMIN_SECTIONS } from "@firstline/shared/admin";
import { sectionMatchesSearch } from "./sectionSearch";

const found = (search: string) =>
  ADMIN_SECTIONS.filter((section) => sectionMatchesSearch(section, search)).map((s) => s.id);

describe("admin dashboard search", () => {
  test("an empty search, or only spaces, shows every section", () => {
    expect(found("")).toHaveLength(ADMIN_SECTIONS.length);
    expect(found("   ")).toHaveLength(ADMIN_SECTIONS.length);
  });

  test("a subtitle finds its section, whatever the case", () => {
    expect(found("pending user approvals")).toEqual(["new-signups"]);
    expect(found("FHIR")).toEqual(["data-exchange"]);
    expect(found("  bug reports ")).toEqual(["user-feedback"]);
  });

  test("every section is found by its own subtitle", () => {
    for (const section of ADMIN_SECTIONS) {
      expect(section.subtitle).toBeTruthy();
      expect(found(section.subtitle!)).toContain(section.id);
    }
  });

  test("a category name finds every section in it", () => {
    for (const [category, label] of Object.entries(ADMIN_CATEGORY_LABELS)) {
      const inCategory = ADMIN_SECTIONS.filter((s) => s.category === category).map((s) => s.id);
      for (const id of inCategory) expect(found(label.toLowerCase())).toContain(id);
    }
    expect(found("system tools")).toContain("database-backups");
  });

  test("titles still match, and nonsense matches nothing", () => {
    expect(found("Statistics")).toContain("statistics");
    expect(found("no such section here")).toEqual([]);
  });

  test("a section without a subtitle (one the server renders) still matches on title and category", () => {
    const testing = { title: "Testing", category: "systemTools" as const };
    expect(sectionMatchesSearch(testing, "testing")).toBe(true);
    expect(sectionMatchesSearch(testing, "system")).toBe(true);
    expect(sectionMatchesSearch(testing, "backups")).toBe(false);
  });

  test("both dashboard views and the tiles use the shared subtitle", () => {
    const view = readFileSync(join(import.meta.dir, "AdminDashboardView.tsx"), "utf8");
    expect(view.match(/sectionMatchesSearch\(/g)?.length).toBe(2);
    expect(view).not.toMatch(/title\.toLowerCase\(\)\.includes/);
    expect(view).toContain("{section.subtitle}");
    const registry = readFileSync(join(import.meta.dir, "sectionRegistry.ts"), "utf8");
    expect(registry).toContain("subtitle: meta.subtitle");
  });
});

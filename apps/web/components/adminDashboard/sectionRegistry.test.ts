// apps/web/components/adminDashboard/sectionRegistry.test.ts
//
// The web registry takes each section's title and category from the shared list
// (@firstline/shared/admin ADMIN_SECTIONS), so the phone and the web can't drift
// (docs/features/admin-parity, M0). Read as text: importing the registry would load
// every section's view.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_SECTIONS } from "@firstline/shared/admin";

const registry = readFileSync(join(import.meta.dir, "sectionRegistry.ts"), "utf8");
/** Section ids as the registry declares them (same pattern as lib/demo/adminSections.test.ts). */
const registeredIds = [...registry.matchAll(/^\s+id: "([a-z0-9-]+)",$/gm)].map((m) => m[1]);
const sharedIds = ADMIN_SECTIONS.map((s) => s.id as string);

describe("the web admin section registry", () => {
  test("the registry was read", () => {
    expect(registeredIds.length).toBeGreaterThanOrEqual(26);
    expect(new Set(registeredIds).size).toBe(registeredIds.length);
  });

  test("every registry id is in the shared list", () => {
    expect(registeredIds.filter((id) => !sharedIds.includes(id))).toEqual([]);
  });

  test("every shared section is in the registry", () => {
    expect(sharedIds.filter((id) => !registeredIds.includes(id))).toEqual([]);
  });

  test("titles and categories come from the shared list, not from the registry", () => {
    expect(registry).not.toMatch(/^\s+title: "/m);
    expect(registry).not.toMatch(/^\s+category: "/m);
    expect(registry).toContain("adminSectionMeta(");
  });

  test("the registry keeps today's order: the shared list's order", () => {
    expect(registeredIds).toEqual(sharedIds);
  });
});

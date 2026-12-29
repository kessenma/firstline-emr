// apps/web/lib/demo/adminSectionsShared.test.ts
//
// The demo's list of admin sections and parts comes from one place,
// @firstline/shared/admin (docs/features/admin-parity, D4): the phone reads the same ids
// and descriptions, and this file keeps only the routes behind them.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEMO_ADMIN_PART_DESCRIPTIONS,
  DEMO_ADMIN_SECTION_DESCRIPTIONS,
} from "@firstline/shared/admin";
import { DEMO_BLOCKED_ADMIN_PARTS, DEMO_BLOCKED_ADMIN_SECTIONS } from "./adminSections";

describe("the web demo list and the shared one", () => {
  test("the same section ids, with the shared descriptions", () => {
    expect(Object.keys(DEMO_BLOCKED_ADMIN_SECTIONS).sort()).toEqual(
      Object.keys(DEMO_ADMIN_SECTION_DESCRIPTIONS).sort(),
    );
    for (const [id, section] of Object.entries(DEMO_BLOCKED_ADMIN_SECTIONS)) {
      expect(section.description).toBe(
        DEMO_ADMIN_SECTION_DESCRIPTIONS[id as keyof typeof DEMO_ADMIN_SECTION_DESCRIPTIONS],
      );
    }
  });

  test("the same part keys, with the shared descriptions", () => {
    expect(Object.keys(DEMO_BLOCKED_ADMIN_PARTS).sort()).toEqual(
      Object.keys(DEMO_ADMIN_PART_DESCRIPTIONS).sort(),
    );
    for (const [key, part] of Object.entries(DEMO_BLOCKED_ADMIN_PARTS)) {
      expect(part.description).toBe(
        DEMO_ADMIN_PART_DESCRIPTIONS[key as keyof typeof DEMO_ADMIN_PART_DESCRIPTIONS],
      );
    }
  });

  test("no description is written here", () => {
    const source = readFileSync(join(import.meta.dir, "adminSections.ts"), "utf8");
    expect(source).not.toMatch(/description:\s*\n?\s*"/);
  });
});

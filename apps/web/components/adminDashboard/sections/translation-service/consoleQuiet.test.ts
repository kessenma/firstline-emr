// apps/web/components/adminDashboard/sections/translation-service/consoleQuiet.test.ts
//
// The Translation Service section writes nothing to the browser console on success: the
// refreshed cache numbers show that the cache was cleared.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = import.meta.dir;

describe("translation service section", () => {
  test("no console.log in the section's files", () => {
    const files = readdirSync(DIR).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(join(DIR, file), "utf8");
      expect(`${file}: ${text.includes("console.log(")}`).toBe(`${file}: false`);
    }
  });
});

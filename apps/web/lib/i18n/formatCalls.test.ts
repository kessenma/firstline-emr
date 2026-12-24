// apps/web/lib/i18n/formatCalls.test.ts
//
// The format guard (docs/features/languages README D21; Kyle, Q2: "I just want to setup some
// tests to make sure this works and doesn't break"). A date, time or number a screen writes
// itself (toLocaleDateString, Intl.DateTimeFormat, toFixed…) skips the person's formats.
// Today's places are pinned per file in formatCalls.known.json; a file that gains one, or a
// new file with one, fails here. Use clinicalDate / displayNumber instead. The rules are in
// packages/shared/i18n-tools/formatCalls.cjs.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { createRequire } from "module";

const REPO = join(import.meta.dir, "..", "..", "..", "..");
const require = createRequire(import.meta.url);
const { countFormatCalls, compareFormatCalls } = require(join(REPO, "packages/shared/i18n-tools/formatCalls.cjs"));

describe("web: dates and numbers on screens go through the helpers", () => {
  const known = JSON.parse(readFileSync(join(import.meta.dir, "formatCalls.known.json"), "utf8")) as Record<string, number>;
  const now = countFormatCalls(REPO, "web") as Record<string, number>;
  const { grew, fell } = compareFormatCalls(known, now) as { grew: string[]; fell: string[] };

  test("no file writes more of them itself than it did", () => {
    if (grew.length) {
      console.error(
        "These write a date, time or number without clinicalDate / displayNumber:\n  " + grew.join("\n  "),
      );
    }
    expect(grew).toEqual([]);
  });

  test("the pins are not above today's counts (lower them after a fix)", () => {
    if (fell.length) {
      console.error(
        "Fewer than pinned (good): run node packages/shared/i18n-tools/cli.cjs format-calls --write\n  " +
          fell.join("\n  "),
      );
    }
    expect(fell).toEqual([]);
  });

  test("the guard finds what it is meant to find", () => {
    expect(compareFormatCalls({ a: 1 }, { a: 2, b: 1 })).toEqual({ grew: ["a: 1 -> 2", "b: 0 -> 1"], fell: [] });
    // the clinical screens of the chart are clear (they use the helpers)
    for (const file of Object.keys(now)) {
      expect(file).not.toContain("components/patient-chart/visits/Vital");
      expect(file).not.toContain("components/patient-chart/visits/Visit");
    }
  });
});

// Web theme checks. The colour values and their contrast checks moved to the shared tokens:
// packages/shared/src/theme/semantic.test.ts (legacyWeb: red button labels at 4.5:1 in both
// themes, also on the hover red; hover red darker; light red = red 600; dark red text
// readable). The values reach the page through theme.generated.css, which
// packages/shared/src/theme/themeCss.test.ts keeps current. What stays here is what only the
// web files can tell.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const css = readFileSync(join(import.meta.dir, "globals.css"), "utf8");
const theme = readFileSync(join(import.meta.dir, "theme.generated.css"), "utf8");
const darkBlock = theme.slice(theme.indexOf("  .dark {"), theme.indexOf("}", theme.indexOf("  .dark {")));

describe("red buttons", () => {
  test("red buttons and badges change to the hover red, not to a see-through red", () => {
    for (const file of ["button.tsx", "badge.tsx"]) {
      const source = readFileSync(join(import.meta.dir, "..", "components", "ui", file), "utf8");
      expect(source).toContain("hover:bg-destructive-hover");
      expect(source).not.toMatch(/hover:bg-destructive\/\d+/);
    }
  });
});

describe("dark theme", () => {
  test("globals.css takes its theme variables from the generated file", () => {
    expect(css).toContain("@import './theme.generated.css';");
  });

  test("native controls use the dark colour scheme (visible date/time icons)", () => {
    expect(darkBlock).toMatch(/color-scheme:\s*dark/);
  });

  test("red text uses the readable dark red", () => {
    expect(darkBlock).toMatch(/--destructive-text:\s*[\d.]+ [\d.]+% [\d.]+%;/);
    expect(css).toMatch(/\.text-destructive\s*{\s*color:\s*hsl\(var\(--destructive-text, var\(--destructive\)\)\)/);
  });

  test("success and warning classes have a colour: the 4.5:1 status text colours", () => {
    // text-success / text-warning (and their bg-, border- tints) are used across apps/web;
    // without these tokens Tailwind drops the classes and the words render in plain text colour.
    expect(css).toMatch(/--color-success:\s*hsl\(var\(--success-text\)\);/);
    expect(css).toMatch(/--color-warning:\s*hsl\(var\(--warning-text\)\);/);
    for (const name of ["success-text", "warning-text"]) {
      expect(theme).toMatch(new RegExp(`:root[^}]*--${name}:`));
      expect(darkBlock).toContain(`--${name}:`);
    }
  });
});

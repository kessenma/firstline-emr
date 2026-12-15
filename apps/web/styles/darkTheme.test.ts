// Theme checks read straight from globals.css: native date/time controls draw for a dark
// page, red error/"Remove" text is readable on the dark background, and red buttons' labels
// are readable in both themes (WCAG AA, 4.5:1).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const css = readFileSync(join(import.meta.dir, "globals.css"), "utf8");
const darkBlock = css.slice(css.indexOf("  .dark {"), css.indexOf("}", css.indexOf("  .dark {")));

function token(block: string, name: string): [number, number, number] {
  const m = new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`).exec(block);
  if (!m) throw new Error(`--${name} not found`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function luminance([h, s, l]: [number, number, number]): number {
  const S = s / 100, L = l / 100;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(f(0)) + 0.7152 * lin(f(8)) + 0.0722 * lin(f(4));
}

const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("red buttons", () => {
  // The theme's :root block is the one that sets --destructive (another :root holds brand colours).
  const rootStart = css.lastIndexOf("  :root {", css.indexOf("--destructive:"));
  const rootBlock = css.slice(rootStart, css.indexOf("}", rootStart));

  test.each([
    ["light", rootBlock],
    ["dark", darkBlock],
  ])("the label on a red button reads at 4.5:1 or more (%s)", (_theme, block) => {
    const ratio = contrast(token(block, "destructive-foreground"), token(block, "destructive"));
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  test.each([
    ["light", rootBlock],
    ["dark", darkBlock],
  ])("the label still reads at 4.5:1 or more on the hover red (%s)", (_theme, block) => {
    const ratio = contrast(token(block, "destructive-foreground"), token(block, "destructive-hover"));
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  test.each([
    ["light", rootBlock],
    ["dark", darkBlock],
  ])("the hover red is darker than the red itself (%s)", (_theme, block) => {
    expect(token(block, "destructive-hover")[2]).toBeLessThan(token(block, "destructive")[2]);
  });

  test("red buttons and badges change to the hover red, not to a see-through red", () => {
    for (const file of ["button.tsx", "badge.tsx"]) {
      const source = readFileSync(join(import.meta.dir, "..", "components", "ui", file), "utf8");
      expect(source).toContain("hover:bg-destructive-hover");
      expect(source).not.toMatch(/hover:bg-destructive\/\d+/);
    }
  });

  test("light red is red 600, the same red as the phone's confirm button", () => {
    expect(token(rootBlock, "destructive")).toEqual([0, 72.2, 50.6]);
  });
});

describe("dark theme", () => {
  test("native controls use the dark colour scheme (visible date/time icons)", () => {
    expect(darkBlock).toMatch(/color-scheme:\s*dark/);
  });

  test("red text is readable on the dark background", () => {
    const bg = token(darkBlock, "background");
    expect(contrast(token(darkBlock, "destructive"), bg)).toBeLessThan(4.5); // a background colour
    expect(contrast(token(darkBlock, "destructive-text"), bg)).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/\.text-destructive\s*{\s*color:\s*hsl\(var\(--destructive-text, var\(--destructive\)\)\)/);
  });
});

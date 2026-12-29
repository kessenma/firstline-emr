import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyThemeMode, resolvedTheme, type ThemeTarget } from "./applyTheme";

/** A stand-in element that records its class and data-theme. */
function fakeRoot(dark = false) {
  const classes = new Set<string>(dark ? ["dark"] : []);
  const attrs: Record<string, string> = {};
  const root: ThemeTarget = {
    classList: { add: (n) => void classes.add(n), remove: (n) => void classes.delete(n) },
    setAttribute: (n, v) => void (attrs[n] = v),
  };
  return { root, isDark: () => classes.has("dark"), theme: () => attrs["data-theme"] };
}

const webRoot = join(import.meta.dir, "..", "..");
const read = (path: string) => readFileSync(join(webRoot, path), "utf8");

describe("putting the theme on the page", () => {
  test("light, dark and system, both ways", () => {
    const page = fakeRoot();
    const steps: [Parameters<typeof applyThemeMode>[1], boolean, "light" | "dark"][] = [
      ["dark", false, "dark"],
      ["light", true, "light"],
      ["system", true, "dark"],
      ["system", false, "light"],
      ["dark", false, "dark"],
      ["system", false, "light"],
      ["light", false, "light"],
    ];
    for (const [mode, systemDark, expected] of steps) {
      expect(applyThemeMode(page.root, mode, systemDark)).toBe(expected);
      expect(`${mode}/${systemDark}: ${page.isDark()} ${page.theme()}`).toBe(
        `${mode}/${systemDark}: ${expected === "dark"} ${expected}`,
      );
    }
    expect(resolvedTheme("system", true)).toBe("dark");
  });

  test("ThemeProvider switches <html>, where the boot script puts the first theme", () => {
    const provider = read("components/ui/ThemeProvider.tsx");
    const effect = provider.slice(provider.indexOf("useEffect(() => {"), provider.indexOf("}, [themeMode]);"));
    expect(effect).toContain("document.documentElement");
    expect(effect).toContain("applyThemeMode(root");
    // #theme-root was where the switch went: its own background changed, the panels didn't.
    expect(effect).not.toContain('getElementById("theme-root")');
    expect(read("app/ClientLayout.tsx")).toContain("var root = document.documentElement;");
  });

  test("why <html>: the colour utilities are worked out on :root", () => {
    const css = read("styles/globals.css");
    const theme = css.slice(css.indexOf("@theme {"), css.indexOf("}", css.indexOf("@theme {")));
    expect(theme).toContain("--color-card: hsl(var(--card));");
    expect(css).toContain("@custom-variant dark (&:where(.dark, .dark *));");
  });
});

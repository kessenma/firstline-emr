// Puts a theme on the page's root element: the `dark` class and data-theme.
//
// The element must be <html> (document.documentElement), as the boot script in
// app/ClientLayout.tsx does before React loads. globals.css declares the colour utilities in
// `@theme` (`--color-card: hsl(var(--card))` …), and a custom property that refers to another
// one is worked out on the element that declares it, :root. With `dark` only on an inner element
// (#theme-root, as ThemeProvider did), that element's own background turned dark while every
// bg-card, text-foreground and border-border kept the light values until a reload put `dark` on
// <html>: dark page, near-black text, grey panels.

export type ThemeMode = "light" | "dark" | "system";

/** The parts of an element this needs (an HTMLElement, or a stand-in in tests). */
export interface ThemeTarget {
  classList: { add(name: string): void; remove(name: string): void };
  setAttribute(name: string, value: string): void;
}

/** Light or dark for a saved choice; "system" follows the operating system. */
export function resolvedTheme(mode: ThemeMode, systemPrefersDark: boolean): "light" | "dark" {
  if (mode === "dark" || mode === "light") return mode;
  return systemPrefersDark ? "dark" : "light";
}

/** Sets `dark` and data-theme on `root` for `mode`; returns what was applied. */
export function applyThemeMode(root: ThemeTarget, mode: ThemeMode, systemPrefersDark: boolean): "light" | "dark" {
  const theme = resolvedTheme(mode, systemPrefersDark);
  if (theme === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
  root.setAttribute("data-theme", theme);
  return theme;
}

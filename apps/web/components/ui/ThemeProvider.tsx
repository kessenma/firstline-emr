"use client";
/*
Usage Guide

1) Wrap page content to apply the light/dark theme

   import { ThemeProvider } from "@/components/ui/ThemeProvider"

   export default function Page() {
     return (
       <ThemeProvider>
         <div>...</div>
       </ThemeProvider>
     )
   }

   ThemeProvider sets .dark on <html> from the user's theme setting. Colours are one greyscale theme for
   every account (design-system Phase 7): the old role-* / brand-* classes that tinted
   --primary and --accent per account type are gone (role colours stay for icons and chips).

2) Style components using Tailwind token classes

   Examples:
   - backgrounds: bg-background
   - text: text-foreground
   - borders: border border-border
   - cards: bg-card text-foreground
   - primary actions: bg-primary text-primary-foreground
   - hover and selected: bg-accent text-accent-foreground (a neutral grey)

   These map to CSS variables generated from packages/shared/src/theme/semantic.ts.

3) Read tokens in JS when needed

   Use useThemeTokens() only for libraries that require raw values (charts, inline styles).
   Prefer Tailwind token classes for normal UI styling.
*/

import type { ReactNode } from "react";
import { useMemo, useEffect } from "react";
import { useUserSettings } from "@/components/user-profile/settings/UserSettingsViewModel";
import { useThemeStore } from "@/stores/useThemeStore";
import { applyThemeMode, type ThemeMode } from "@/lib/theme/applyTheme";

type ThemeProviderMode = "user" | "admin" | "neutral";

type ThemeProviderProps = {
  children: ReactNode;
  mode?: ThemeProviderMode;
  themeModeOverride?: "light" | "dark" | "system";
};

export function ThemeProvider({
  children,
  mode = "user",
  themeModeOverride,
}: ThemeProviderProps) {
  // Always call hooks at top level (can't be conditional)
  // But we can avoid using settings when mode is not "user"
  const { settings } = useUserSettings();
  const { themeMode: zustandTheme } = useThemeStore();

  // Priority: themeModeOverride > zustand store > settings (only for user mode) > default
  const themeMode =
    themeModeOverride ??
    (mode === "admin"
      ? "dark"
      : mode === "user"
        ? (zustandTheme ?? settings?.themeMode ?? "system")
        : "system");

  useEffect(() => {
    if (typeof document === "undefined") return;
    // On <html>, not on the #theme-root div below: see lib/theme/applyTheme.ts.
    const root = document.documentElement;
    const media =
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    const mode = themeMode as ThemeMode;
    applyThemeMode(root, mode, Boolean(media?.matches));
    try {
      const maxAge = 60 * 60 * 24 * 365;
      document.cookie = `themeMode=${encodeURIComponent(themeMode)}; path=/; max-age=${maxAge}`;
    } catch (e) {}
    const handler = () => applyThemeMode(root, "system", Boolean(media?.matches));
    if (media && mode === "system") media.addEventListener("change", handler);
    return () => {
      if (media && mode === "system") media.removeEventListener("change", handler);
    };
  }, [themeMode]);

  return (
    <div id="theme-root">
      {children}
    </div>
  );
}

export type ThemeTokens = {
  background: string;
  foreground: string;
  card: string;
  border: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  accent: string;
  accentForeground: string;
};

export function useThemeTokens(): ThemeTokens {
  return useMemo(() => {
    const el =
      typeof document !== "undefined"
        ? document.getElementById("theme-root") || document.documentElement
        : null;
    const get = (name: string) =>
      typeof window !== "undefined" && el
        ? getComputedStyle(el).getPropertyValue(`--${name}`).trim()
        : "";
    return {
      background: get("background"),
      foreground: get("foreground"),
      card: get("card"),
      border: get("border"),
      primary: get("primary"),
      primaryForeground: get("primary-foreground"),
      secondary: get("secondary"),
      secondaryForeground: get("secondary-foreground"),
      accent: get("accent"),
      accentForeground: get("accent-foreground"),
    };
  }, []);
}

// apps/web/components/adminDashboard/sections/organization/previewScope.ts
//
// CSS variables for one Appearance preview panel (design-system plan D9, Phase 5b). Everything
// is set on the panel's own element, so nothing outside the preview changes.
//
// Tailwind 4 resolves `--color-primary: hsl(var(--primary))` once, at :root (globals.css
// @theme), so a box can't restyle its children by setting `--primary` alone: the panel also
// re-declares every `--color-*` against its own values. Each panel carries its mode's full set of
// Firstline colours (webTheme, from the shared theme), so the light panel stays light inside the
// dark dashboard.
import type { CSSProperties } from "react"
import { webTheme } from "@firstline/shared/theme"
import { orgThemeCssVariables, type OrgTheme, type OrgThemeMode } from "@firstline/shared/org"

/** The theme colours globals.css maps into Tailwind (`@theme { --color-<key>: hsl(var(--<key>)) }`). */
export const THEME_COLOR_KEYS = [
  "border",
  "input",
  "ring",
  "background",
  "foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "destructive",
  "destructive-foreground",
  "destructive-hover",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "popover",
  "popover-foreground",
  "card",
  "card-foreground",
  "warning-text",
  "success-text",
] as const

/** Older names globals.css points at another variable (`--color-success: hsl(var(--success-text))`). */
export const THEME_COLOR_ALIASES = { success: "success-text", warning: "warning-text" } as const

/**
 * Firstline's own highlight when no secondary colour is set: a neutral grey since Phase 7 (it was
 * teal, palette.teal[500]). Patient pages use the same grey for their glow and spinners.
 */
export const FIRSTLINE_BRAND_ACCENT = "hsl(var(--border-strong))"

/**
 * Variables for one panel: Firstline's colours for `mode`, the organization's brandable keys
 * from orgTheme() on top, and Tailwind's colour variables resolved against them.
 * `--color-primary-text` (links, `intent="link"`), `--color-primary-hover` and
 * `--color-brand-accent` (highlights) are resolved here without reading an unset brand variable,
 * so a page that already carries saved organization colours (Phase 9) can't leak them in.
 */
export function previewScopeVariables(mode: OrgThemeMode, theme: OrgTheme): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [key, value] of Object.entries(webTheme[mode] as Record<string, string>)) {
    vars[`--${key}`] = value
  }
  // Every mode sets its own --destructive-text, so the light panel inside a dark dashboard keeps
  // the light red for words.
  const brand = theme[mode]
  Object.assign(vars, orgThemeCssVariables(brand))
  for (const key of THEME_COLOR_KEYS) vars[`--color-${key}`] = `hsl(var(--${key}))`
  for (const [name, key] of Object.entries(THEME_COLOR_ALIASES)) vars[`--color-${name}`] = `hsl(var(--${key}))`
  vars["--color-primary-text"] = brand.primaryText ? "hsl(var(--primary-text))" : "hsl(var(--primary))"
  // text-primary reads --text-color-primary (globals.css), resolved at :root like the rest
  vars["--text-color-primary"] = vars["--color-primary-text"]
  vars["--color-primary-hover"] = brand.primaryHover ? "hsl(var(--primary-hover))" : "hsl(var(--primary))"
  vars["--color-brand-accent"] = brand.brandAccent ? "hsl(var(--brand-accent))" : FIRSTLINE_BRAND_ACCENT
  vars["--color-brand-accent-foreground"] = brand.brandAccentForeground
    ? "hsl(var(--brand-accent-foreground))"
    : "#ffffff"
  return vars
}

/** previewScopeVariables() as a React style, with the native controls drawn for the mode. */
export function previewScopeStyle(mode: OrgThemeMode, theme: OrgTheme): CSSProperties {
  return { ...previewScopeVariables(mode, theme), colorScheme: mode } as CSSProperties
}

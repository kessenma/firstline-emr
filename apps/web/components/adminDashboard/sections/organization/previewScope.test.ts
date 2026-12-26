// apps/web/components/adminDashboard/sections/organization/previewScope.test.ts
import { describe, expect, test } from "bun:test"
import { readFileSync } from "fs"
import { join } from "path"
import { legacyWeb } from "@firstline/shared/theme"
import { orgTheme, orgThemeCssVariables } from "@firstline/shared/org"
import { FIRSTLINE_BRAND_ACCENT, THEME_COLOR_ALIASES, THEME_COLOR_KEYS, previewScopeStyle, previewScopeVariables } from "./previewScope"

const webRoot = join(import.meta.dir, "../../../..")

describe("Appearance preview scope", () => {
  test("re-declares every colour globals.css maps into Tailwind", () => {
    const css = readFileSync(join(webRoot, "styles/globals.css"), "utf8")
    const theme = css.slice(css.indexOf("@theme {"), css.indexOf("}", css.indexOf("@theme {")))
    const mapped = [...theme.matchAll(/--color-([\w-]+):\s*hsl\(var\(--([\w-]+)\)\)/g)].map((m) => `${m[1]} -> ${m[2]}`)
    const declared = [
      ...THEME_COLOR_KEYS.map((key) => `${key} -> ${key}`),
      ...Object.entries(THEME_COLOR_ALIASES).map(([name, key]) => `${name} -> ${key}`),
    ]
    expect(declared.sort()).toEqual(mapped.sort())
  })

  test("Firstline's colours for the mode, the brand keys on top, resolved inside the panel", () => {
    const theme = orgTheme("#0f766e", "#b45309")
    for (const mode of ["light", "dark"] as const) {
      const vars = previewScopeVariables(mode, theme)
      const brand = orgThemeCssVariables(theme[mode])
      expect(vars["--background"]).toBe(legacyWeb[mode].background)
      expect(vars["--muted-foreground"]).toBe(legacyWeb[mode]["muted-foreground"])
      expect(vars["--primary"]).toBe(brand["--primary"])
      expect(vars["--ring"]).toBe(brand["--ring"])
      expect(vars["--primary-text"]).toBe(brand["--primary-text"])
      // Hover and selected stay Firstline's neutral grey (B7).
      expect(vars["--accent"]).toBe(legacyWeb[mode].accent)
      for (const key of THEME_COLOR_KEYS) expect(vars[`--color-${key}`]).toBe(`hsl(var(--${key}))`)
      expect(vars["--color-success"]).toBe("hsl(var(--success-text))")
      expect(vars["--color-warning"]).toBe("hsl(var(--warning-text))")
      expect(vars["--color-primary-text"]).toBe("hsl(var(--primary-text))")
      expect(vars["--color-brand-accent"]).toBe("hsl(var(--brand-accent))")
    }
    expect(previewScopeVariables("dark", theme)["--primary-text"]).not.toBe(
      previewScopeVariables("light", theme)["--primary-text"],
    )
  })

  test("error text: each panel names its own red, so light stays light inside a dark page", () => {
    const theme = orgTheme(null, null)
    expect(previewScopeVariables("light", theme)["--destructive-text"]).toBe(legacyWeb.light.destructive)
    expect(previewScopeVariables("dark", theme)["--destructive-text"]).toBe(legacyWeb.dark["destructive-text"])
  })

  test("no colours picked: Firstline's own values, links in Firstline's primary", () => {
    const vars = previewScopeVariables("light", orgTheme(null, null))
    expect(vars["--primary"]).toBe(legacyWeb.light.primary)
    expect(vars["--ring"]).toBe(legacyWeb.light.ring)
    expect(vars["--primary-text"]).toBeUndefined()
    expect(vars["--color-primary-text"]).toBe("hsl(var(--primary))")
    expect(vars["--color-brand-accent"]).toBe(FIRSTLINE_BRAND_ACCENT)
  })

  test("only custom properties and the colour scheme: nothing that could reach outside", () => {
    const style = previewScopeStyle("dark", orgTheme("#d32f2f", null)) as Record<string, string>
    for (const key of Object.keys(style)) expect(key === "colorScheme" || key.startsWith("--")).toBe(true)
    expect(style.colorScheme).toBe("dark")
  })
})

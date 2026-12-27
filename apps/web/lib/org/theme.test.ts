// apps/web/lib/org/theme.test.ts
//
// Phase 9: organization colours on whole pages. What the root layout (staff, every page) and
// the patient layouts write, the theme version clients cache by, the profile API fields, and
// the extra logos stored beside the square one.
import { describe, expect, test } from "bun:test"
import { orgThemeCss, orgThemeResetCss } from "@firstline/shared/org"
import type { OrganizationProfileRow } from "@/db/schema"
import { profileFromRow, toPublicProfile } from "./profile"
import { logoVariantUrls, orgThemeStyles, themeVersionOf } from "./theme"
import { logoFileFor, squareLogoKeys, withLogoEntry } from "./logo"

const row = (over: Partial<OrganizationProfileRow> = {}) =>
  ({ id: 1, name: "Clinic", primaryColor: null, secondaryColor: null, brandPatientPages: false, ...over }) as OrganizationProfileRow

const SQUARE = {
  "512": "uploads/branding/aaa/512.png",
  "192": "uploads/branding/aaa/192.png",
  "180": "uploads/branding/aaa/180.png",
  "64": "uploads/branding/aaa/64.png",
}
const WIDE = { hash: "bbb", originalKey: "uploads/branding/bbb/original.png", keys: { wide: "uploads/branding/bbb/wide.png" } }
const DARK = {
  hash: "ccc",
  originalKey: "uploads/branding/ccc/original.png",
  keys: {
    "512": "uploads/branding/ccc/512.png",
    "192": "uploads/branding/ccc/192.png",
    "180": "uploads/branding/ccc/180.png",
    "64": "uploads/branding/ccc/64.png",
  },
}

describe("page CSS (root layout and patient layouts)", () => {
  test("no colours: no tag anywhere, the page stays greyscale", () => {
    const styles = orgThemeStyles(profileFromRow(row()))
    expect(styles.staff).toBe("")
    expect(styles.patient).toBe("")
  })

  test("colours set: staff pages always get them (Q9, no switch)", () => {
    for (const brandPatientPages of [false, true]) {
      const styles = orgThemeStyles(profileFromRow(row({ primaryColor: "#0f766e", secondaryColor: "#b45309", brandPatientPages })))
      expect(styles.staff).toBe(orgThemeCss("#0f766e", "#b45309"))
    }
  })

  test("patient pages: the same colours with the switch on, Firstline's values back with it off", () => {
    const on = orgThemeStyles(profileFromRow(row({ primaryColor: "#991b1b", brandPatientPages: true })))
    expect(on.patient).toBe(on.staff)
    const off = orgThemeStyles(profileFromRow(row({ primaryColor: "#991b1b", brandPatientPages: false })))
    expect(off.patient).toBe(orgThemeResetCss())
  })

  test("built once per theme version", () => {
    const a = orgThemeStyles(profileFromRow(row({ primaryColor: "#fde047" })))
    const b = orgThemeStyles(profileFromRow(row({ primaryColor: "#fde047", name: "Renamed" })))
    expect(b).toBe(a)
    const c = orgThemeStyles(profileFromRow(row({ primaryColor: "#fde048" })))
    expect(c).not.toBe(a)
  })
})

describe("GET /api/org/profile fields (Q20)", () => {
  test("themeVersion is always there and follows colours and logos", () => {
    const plain = toPublicProfile(profileFromRow(row()))
    expect(plain.themeVersion).toMatch(/^[0-9a-f]{8}$/)
    expect(plain.logoVariants).toBeUndefined()
    const teal = toPublicProfile(profileFromRow(row({ primaryColor: "#0f766e" })))
    expect(teal.themeVersion).not.toBe(plain.themeVersion)
    expect(teal.primaryColor).toBe("#0f766e")
    const withWide = profileFromRow(row({ primaryColor: "#0f766e", logoKeys: { ...SQUARE, wide: WIDE }, logoHash: "aaa" }))
    expect(themeVersionOf(withWide)).not.toBe(teal.themeVersion)
  })

  test("logoVariants lists only uploaded extra logos, with their own hash", () => {
    expect(logoVariantUrls(profileFromRow(row({ logoKeys: SQUARE, logoHash: "aaa" })))).toBeUndefined()
    const both = toPublicProfile(profileFromRow(row({ logoKeys: { ...SQUARE, wide: WIDE, dark: DARK }, logoHash: "aaa" })))
    expect(both.logoVariants?.wide).toBe("/api/org/logo/wide?v=bbb")
    expect(both.logoVariants?.dark?.["512"]).toBe("/api/org/logo/dark-512?v=ccc")
    // The square logo is unchanged by the extra entries.
    expect(both.logoUrls?.["512"]).toBe("/api/org/logo/512?v=aaa")
  })
})

describe("extra logos in logo_keys", () => {
  test("replacing the square logo keeps wide and dark; removing it keeps them too", () => {
    const keys = { ...SQUARE, wide: WIDE, dark: DARK }
    const next = withLogoEntry(keys, "square", { "512": "x/512.png" })
    expect(next).toEqual({ "512": "x/512.png", wide: WIDE, dark: DARK })
    expect(withLogoEntry(keys, "square", null)).toEqual({ wide: WIDE, dark: DARK })
  })

  test("adding and removing a variant leaves the square logo as it was; nothing left is null", () => {
    expect(withLogoEntry(SQUARE, "wide", WIDE)).toEqual({ ...SQUARE, wide: WIDE })
    expect(withLogoEntry({ ...SQUARE, wide: WIDE }, "wide", null)).toEqual(SQUARE)
    expect(withLogoEntry({ dark: DARK }, "dark", null)).toBeNull()
    expect(squareLogoKeys({ ...SQUARE, wide: WIDE })).toEqual(SQUARE)
  })

  test("served names map to stored keys only", () => {
    const keys = { ...SQUARE, wide: WIDE, dark: DARK }
    expect(logoFileFor(keys, "wide")).toEqual({ key: WIDE.keys.wide, hash: "bbb" })
    expect(logoFileFor(keys, "dark-192")).toEqual({ key: DARK.keys["192"], hash: "ccc" })
    expect(logoFileFor(keys, "dark-100")).toBeNull()
    expect(logoFileFor(keys, "512")).toBeNull()
    expect(logoFileFor(SQUARE, "wide")).toBeNull()
    expect(logoFileFor(null, "wide")).toBeNull()
  })
})

// packages/shared/src/org/orgThemePage.test.ts
//
// Phase 9: the organization theme on whole pages (staff and patient, one function), the reset
// for patient pages whose switch is off, and the theme version clients cache by.
import { describe, expect, test } from "bun:test";
import {
  contrastRatio,
  minContrast,
  ORG_THEME_PAGE_VARS,
  ORG_THEME_SURFACES,
  orgTheme,
  orgThemeCss,
  orgThemeResetCss,
  orgThemeVersion,
} from "./colors";

/** The colours the Phase 9 proof uses: the demo's teal, a dark red, a pale yellow. */
const PROOF_COLORS = { teal: "#0f766e", darkRed: "#991b1b", paleYellow: "#fde047" } as const;

describe("orgThemeCss (staff and patient pages)", () => {
  test("no tag without colours; only #rrggbb gets in", () => {
    expect(orgThemeCss(null, null)).toBe("");
    expect(orgThemeCss("", "")).toBe("");
    expect(orgThemeCss("red", "#12345")).toBe("");
    expect(orgThemeCss("#0f766e</style><script>", null)).toBe("");
  });

  test("a secondary colour alone writes only the highlight keys", () => {
    const css = orgThemeCss(null, "#b45309");
    expect(css).toContain("--brand-accent:");
    expect(css).toContain("--org-secondary:");
    expect(css).not.toContain("--primary:");
    expect(css).not.toContain("--ring:");
  });

  test("light on :root, dark on :root.dark and .dark (the theme's own classes)", () => {
    const css = orgThemeCss("#0f766e", "#b45309");
    const [light, dark] = css.split(":root.dark,.dark");
    expect(light.startsWith(":root{")).toBe(true);
    expect(dark.startsWith("{")).toBe(true);
    // Dark lightens the teal for the dark page, so the two differ.
    expect(light).not.toBe(dark);
  });

  test("never touches hover/selected (accent) or status colours", () => {
    for (const hex of Object.values(PROOF_COLORS)) {
      const css = orgThemeCss(hex, hex);
      for (const forbidden of ["--accent:", "--destructive", "--success", "--warning", "--error", "--muted"]) {
        expect(css).not.toContain(forbidden);
      }
    }
  });

  test("writes only the listed page variables", () => {
    const css = orgThemeCss("#0f766e", "#b45309");
    const names = [...css.matchAll(/(--[\w-]+):/g)].map((m) => m[1]);
    for (const name of names) expect(ORG_THEME_PAGE_VARS).toContain(name);
  });
});

describe("contrast of the proof colours, both modes", () => {
  for (const [name, hex] of Object.entries(PROOF_COLORS)) {
    test(`${name}: label on primary >= 4.5, links >= 4.5, fills and ring >= 3 on every surface`, () => {
      const theme = orgTheme(hex, hex);
      for (const mode of ["light", "dark"] as const) {
        const c = theme[mode];
        const surfaces = ORG_THEME_SURFACES[mode];
        expect(contrastRatio(c.primaryForeground!, c.primary!)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.primaryForeground!, c.primaryHover!)).toBeGreaterThanOrEqual(
          contrastRatio(c.primaryForeground!, c.primary!),
        );
        expect(minContrast(c.primaryText!, surfaces)).toBeGreaterThanOrEqual(4.5);
        expect(minContrast(c.primary!, surfaces)).toBeGreaterThanOrEqual(3);
        expect(minContrast(c.ring!, surfaces)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(c.brandAccentForeground!, c.brandAccent!)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  test("the pale yellow is darkened in light mode and says so; the dark red is lightened in dark", () => {
    const yellow = orgTheme(PROOF_COLORS.paleYellow, null);
    expect(yellow.adjusted.some((a) => a.mode === "light" && a.key === "primary")).toBe(true);
    expect(yellow.light.primary).not.toBe(PROOF_COLORS.paleYellow);
    expect(yellow.dark.primary).toBe(PROOF_COLORS.paleYellow);
    expect(yellow.dark.primaryForeground).toBe("#000000");
    const red = orgTheme(PROOF_COLORS.darkRed, null);
    expect(red.light.primary).toBe(PROOF_COLORS.darkRed);
    expect(red.adjusted.some((a) => a.mode === "dark" && a.key === "primaryText")).toBe(true);
  });
});

describe("orgThemeResetCss (patient pages with their switch off)", () => {
  test("puts every page variable back to the theme's value", () => {
    const css = orgThemeResetCss();
    expect(css.startsWith(":root,:root.dark,.dark{")).toBe(true);
    for (const name of ORG_THEME_PAGE_VARS) expect(css).toContain(`${name}:revert-layer;`);
  });
});

describe("orgThemeVersion (Q20)", () => {
  const base = { primaryColor: "#0f766e", secondaryColor: "#b45309", logoHashes: ["abc123", null, null] };

  test("same inputs, same version; case of the hex does not matter", () => {
    expect(orgThemeVersion(base)).toBe(orgThemeVersion({ ...base, primaryColor: "#0F766E" }));
    expect(orgThemeVersion(base)).toMatch(/^[0-9a-f]{8}$/);
  });

  test("changes with either colour, any logo, or a colour cleared", () => {
    const v = orgThemeVersion(base);
    expect(orgThemeVersion({ ...base, primaryColor: "#991b1b" })).not.toBe(v);
    expect(orgThemeVersion({ ...base, secondaryColor: null })).not.toBe(v);
    expect(orgThemeVersion({ ...base, logoHashes: ["abc123", "wide01", null] })).not.toBe(v);
    expect(orgThemeVersion({ ...base, logoHashes: ["abc123", null, "dark01"] })).not.toBe(v);
    expect(orgThemeVersion({ ...base, logoHashes: [null, null, null] })).not.toBe(v);
  });

  test("an invalid colour counts as no colour", () => {
    expect(orgThemeVersion({ primaryColor: "teal", secondaryColor: null })).toBe(
      orgThemeVersion({ primaryColor: null, secondaryColor: null }),
    );
  });
});

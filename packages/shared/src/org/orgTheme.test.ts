// packages/shared/src/org/orgTheme.test.ts
//
// orgTheme(): brandable keys per mode with fixed contrast floors, what it adjusted, and the
// near-status-colour warnings (design-system plan D9, Phase 5b).
import { describe, expect, test } from "bun:test";
import {
  brandCss,
  contrastRatio,
  deltaE2000,
  deltaE2000Lab,
  minContrast,
  NEAR_STATUS_DISTANCE,
  ORG_STATUS_COLORS,
  ORG_THEME_CSS_VARS,
  ORG_THEME_FLOORS,
  ORG_THEME_KEYS,
  ORG_THEME_MODES,
  ORG_THEME_SURFACES,
  orgTheme,
  orgThemeCssVariables,
  hslToRgb,
  rgbToHex,
  type OrgTheme,
} from "./colors";
import { darkTheme, lightTheme } from "../theme/semantic";
import { webTheme } from "../theme/webTheme";

const SAMPLES = {
  demoTeal: "#0f766e",
  paleYellow: "#fef08a",
  nearRed: "#d32f2f",
  navy: "#1e3a8a",
  white: "#ffffff",
  black: "#000000",
} as const;

/** Every floor, both modes. Returns the failures as readable strings (empty = all good). */
function floorFailures(t: OrgTheme, label: string): string[] {
  const out: string[] = [];
  for (const mode of ORG_THEME_MODES) {
    const c = t[mode];
    const surfaces = ORG_THEME_SURFACES[mode];
    const need = (ok: boolean, what: string) => {
      if (!ok) out.push(`${label} ${mode}: ${what}`);
    };
    if (c.primary) {
      need(minContrast(c.primary, surfaces) >= ORG_THEME_FLOORS.primary, `primary ${c.primary}`);
      need(minContrast(c.primaryText!, surfaces) >= ORG_THEME_FLOORS.primaryText, `primaryText ${c.primaryText}`);
      need(minContrast(c.ring!, surfaces) >= ORG_THEME_FLOORS.ring, `ring ${c.ring}`);
      need(contrastRatio(c.primaryForeground!, c.primary) >= 4.5, `label on fill ${c.primary}`);
      need(contrastRatio(c.primaryForeground!, c.primaryHover!) >= 4.5, `label on hover ${c.primaryHover}`);
      need(
        contrastRatio(c.primaryForeground!, c.primaryHover!) >= contrastRatio(c.primaryForeground!, c.primary),
        `hover reads worse than the fill ${c.primary}`,
      );
    }
    if (c.brandAccent) {
      need(minContrast(c.brandAccent, surfaces) >= ORG_THEME_FLOORS.brandAccent, `brandAccent ${c.brandAccent}`);
      need(contrastRatio(c.brandAccentForeground!, c.brandAccent) >= 4.5, `label on accent ${c.brandAccent}`);
    }
  }
  return out;
}

describe("orgTheme", () => {
  test("nothing picked: no keys, nothing adjusted, no warnings", () => {
    expect(orgTheme(null, null)).toEqual({ light: {}, dark: {}, adjusted: [], warnings: [] });
    expect(orgTheme("teal", "#12")).toEqual({ light: {}, dark: {}, adjusted: [], warnings: [] });
  });

  test("only brandable keys, each mode", () => {
    const t = orgTheme(SAMPLES.demoTeal, "#b45309");
    for (const mode of ORG_THEME_MODES) {
      expect(Object.keys(t[mode]).sort()).toEqual([...ORG_THEME_KEYS].sort());
    }
    const onlyPrimary = orgTheme(SAMPLES.navy, null);
    expect(onlyPrimary.light.brandAccent).toBeUndefined();
    expect(onlyPrimary.light.primary).toBe(SAMPLES.navy);
  });

  test("samples: every floor holds in light and dark", () => {
    for (const [name, hex] of Object.entries(SAMPLES)) {
      expect(floorFailures(orgTheme(hex, hex), name)).toEqual([]);
    }
  });

  test("a grid of colours: every floor holds in light and dark", () => {
    const failures: string[] = [];
    let n = 0;
    for (let h = 0; h < 360; h += 20) {
      for (const s of [100, 60, 25, 0]) {
        for (let l = 0; l <= 100; l += 5) {
          const hex = rgbToHex(hslToRgb({ h, s, l }));
          failures.push(...floorFailures(orgTheme(hex, hex), hex));
          n++;
        }
      }
    }
    expect(n).toBe(18 * 4 * 21);
    expect(failures).toEqual([]);
  });

  test("demo teal: kept as picked, except links in dark mode", () => {
    const t = orgTheme(SAMPLES.demoTeal, null);
    expect(t.light.primary).toBe("#0f766e");
    expect(t.light.primaryText).toBe("#0f766e");
    expect(t.dark.primary).toBe("#0f766e");
    expect(t.adjusted).toEqual([
      { key: "primaryText", mode: "dark", from: "#0f766e", to: t.dark.primaryText!, ratio: 4.71, fromRatio: 3.5, floor: 4.5 },
    ]);
    expect(t.light.primaryForeground).toBe("#ffffff");
  });

  test("pale yellow: darkened for light mode only, black label", () => {
    const t = orgTheme(SAMPLES.paleYellow, null);
    const light = t.adjusted.filter((a) => a.mode === "light").map((a) => a.key).sort();
    expect(light).toEqual(["primary", "primaryText", "ring"]);
    expect(t.adjusted.filter((a) => a.mode === "dark")).toEqual([]);
    expect(t.dark.primary).toBe("#fef08a");
    expect(t.dark.primaryForeground).toBe("#000000");
    for (const a of t.adjusted) {
      expect(a.fromRatio).toBeLessThan(a.floor);
      expect(a.ratio).toBeGreaterThanOrEqual(a.floor);
    }
  });

  test("navy: lightened for dark mode only", () => {
    const t = orgTheme(SAMPLES.navy, null);
    expect(t.adjusted.every((a) => a.mode === "dark")).toBe(true);
    expect(t.adjusted.map((a) => a.key).sort()).toEqual(["primary", "primaryText", "ring"]);
    expect(t.light.primary).toBe(SAMPLES.navy);
  });

  test("white and black: grey where they would vanish", () => {
    const w = orgTheme(SAMPLES.white, null);
    expect(w.adjusted.every((a) => a.mode === "light")).toBe(true);
    expect(w.light.primary).not.toBe("#ffffff");
    expect(w.dark.primary).toBe("#ffffff");
    expect(w.dark.primaryForeground).toBe("#000000");
    const b = orgTheme(SAMPLES.black, null);
    expect(b.adjusted.every((a) => a.mode === "dark")).toBe(true);
    expect(b.light.primary).toBe("#000000");
  });

  test("secondary goes to brandAccent, never to accent", () => {
    const t = orgTheme(null, "#fef08a");
    expect(t.light.brandAccent).not.toBe("#fef08a");
    expect(t.adjusted.map((a) => `${a.mode}.${a.key}`)).toEqual(["light.brandAccent"]);
    const vars = orgThemeCssVariables(orgTheme(SAMPLES.demoTeal, "#b45309").light);
    expect(Object.keys(vars).sort()).toEqual(Object.values(ORG_THEME_CSS_VARS).sort());
    expect(Object.keys(vars)).not.toContain("--accent");
    expect(vars["--primary"]).toBe("175.3 77.4% 26.1%");
  });
});

describe("near a status colour (Q18)", () => {
  test("CIEDE2000 matches Sharma, Wu and Dalal's reference pairs", () => {
    const pairs: [number[], number[], number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 0, 0], [50, -1, 2], 2.3669],
      [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
      [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
      [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
    ];
    for (const [a, b, expected] of pairs) {
      const d = deltaE2000Lab({ L: a[0], a: a[1], b: a[2] }, { L: b[0], a: b[1], b: b[2] });
      expect(Math.abs(d - expected)).toBeLessThan(1e-4);
    }
    expect(deltaE2000("#123456", "#123456")).toBe(0);
  });

  test("status colours come from the shared tokens", () => {
    const hexes = ORG_STATUS_COLORS.map((s) => s.hex);
    expect(hexes).toContain(lightTheme.destructive); // #dc2626, the web's red 600
    expect(hexes).toContain(lightTheme.success); // green 700 since Phase 7 (was a teal)
    expect(hexes).toContain(darkTheme.successText);
    expect(hexes).not.toContain("#00696c"); // the old teal "green"
    expect(webTheme.light.card).toBe("0 0% 100%"); // the white light surface
  });

  test("a near-red warns about the error colour; the distance is below the limit", () => {
    const t = orgTheme(SAMPLES.nearRed, null);
    expect(t.warnings.map((w) => `${w.color}:${w.status}`)).toEqual(["primary:error"]);
    expect(t.warnings[0].distance).toBeLessThan(NEAR_STATUS_DISTANCE);
    expect(orgTheme("#c0392b", null).warnings.map((w) => w.status)).toEqual(["error"]);
    // Pale pink is far from red as picked, but light mode darkens it into the error red.
    expect(orgTheme("#fca5a5", null).warnings.map((w) => w.status)).toEqual(["error"]);
    expect(orgTheme(null, SAMPLES.nearRed).warnings.map((w) => w.color)).toEqual(["secondary"]);
  });

  test("a green warns about success; teal no longer does (Q29)", () => {
    expect(orgTheme("#22c55e", null).warnings.map((w) => w.status)).toEqual(["success"]);
    expect(orgTheme("#16a34a", null).warnings.map((w) => w.status)).toEqual(["success"]);
    // Success is a real green now, so the demo's teal and Firstline's old teal are not near it.
    expect(orgTheme(SAMPLES.demoTeal, null).warnings).toEqual([]);
    expect(orgTheme("#359d98", null).warnings).toEqual([]);
  });

  test("no warning for navy, pale yellow, white, black, orange, purple", () => {
    for (const hex of [SAMPLES.navy, SAMPLES.paleYellow, SAMPLES.white, SAMPLES.black, "#ea580c", "#7c3aed"]) {
      expect(`${hex}: ${orgTheme(hex, hex).warnings.length}`).toBe(`${hex}: 0`);
    }
  });
});

describe("patient pages are unchanged in Phase 5b", () => {
  // brandCss() output taken from origin/typography/all before orgTheme() was added.
  test("brandCss output is byte for byte what it was", () => {
    expect(brandCss("#0f766e", "#b45309")).toBe(
      ":root{--primary:175.3 77.4% 26.1%;--primary-foreground:0 0% 100%;--ring:175.3 77.4% 26.1%;--org-primary:#0f766e;--accent:26 90.5% 37.1%;--accent-foreground:0 0% 100%;--org-secondary:#b45309;}:root.dark{--primary:175.3 77.4% 26.1%;--primary-foreground:0 0% 100%;--ring:175.3 77.4% 26.1%;--org-primary:#0f766e;--accent:26 90.5% 37.1%;--accent-foreground:0 0% 100%;--org-secondary:#b45309;}",
    );
    expect(brandCss("#fef08a", null)).toBe(
      ":root{--primary:52.8 98.3% 76.9%;--primary-foreground:0 0% 0%;--ring:52.8 98.3% 76.9%;--org-primary:#fef08a;}:root.dark{--primary:52.8 98.3% 76.9%;--primary-foreground:0 0% 0%;--ring:52.8 98.3% 76.9%;--org-primary:#fef08a;}",
    );
    expect(brandCss("#1e3a8a", "#ffffff")).toBe(
      ":root{--primary:224.4 64.3% 32.9%;--primary-foreground:0 0% 100%;--ring:224.4 64.3% 32.9%;--org-primary:#1e3a8a;--accent:0 0% 100%;--accent-foreground:0 0% 0%;--org-secondary:#ffffff;}:root.dark{--primary:224.7 64.1% 48%;--primary-foreground:0 0% 100%;--ring:224.7 64.1% 48%;--org-primary:#2c54c9;--accent:0 0% 100%;--accent-foreground:0 0% 0%;--org-secondary:#ffffff;}",
    );
  });
});

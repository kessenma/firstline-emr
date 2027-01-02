// packages/shared/src/org/colors.ts
//
// Organization colors: the admin picks a primary and a secondary color; the
// rest is computed so text on a brand color is always readable (plan D11).
// The web app's theme variables are "H S% L%" triplets (shadcn style, used as
// hsl(var(--primary))), so that is what orgThemeCss() produces.

import { palette } from "../theme/palette";
import { darkTheme, lightTheme } from "../theme/semantic";

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}

/** "#ABC" / "abcdef" / " #AbCdEf " → "#abcdef"; null when not a color. */
export function normalizeHex(value: string): string | null {
  let v = value.trim().toLowerCase();
  if (!v.startsWith("#")) v = `#${v}`;
  if (/^#[0-9a-f]{3}$/.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return HEX_COLOR.test(v) ? v : null;
}

export type Rgb = { r: number; g: number; b: number };
export type Hsl = { h: number; s: number; l: number };

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const h = (x: number) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const sn = s / 100, ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255 };
}

/** WCAG 2 relative luminance. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2 contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const WHITE = "#ffffff";
export const BLACK = "#000000";

/** Text color for a brand-colored background: whichever of white and black contrasts more. */
export function readableTextOn(background: string): string {
  return contrastRatio(background, WHITE) >= contrastRatio(background, BLACK) ? WHITE : BLACK;
}

/** WCAG asks 3:1 for UI elements (buttons, focus rings, links' surroundings). */
export const UI_CONTRAST = 3;

/**
 * Move a color's lightness (keeping hue and saturation) until it reaches
 * `target` contrast against `against`. Returns the closest color found.
 */
export function adjustForContrast(hex: string, against: string, target = UI_CONTRAST): string {
  if (contrastRatio(hex, against) >= target) return hex;
  const hsl = rgbToHsl(hexToRgb(hex));
  const darker = relativeLuminance(against) > 0.5;
  let best = hex;
  for (let step = 1; step <= 100; step++) {
    const l = darker ? hsl.l - step : hsl.l + step;
    if (l < 0 || l > 100) break;
    const candidate = rgbToHex(hslToRgb({ ...hsl, l }));
    best = candidate;
    if (contrastRatio(candidate, against) >= target) return candidate;
  }
  return best;
}

/** Page backgrounds the theme uses (lightTheme / darkTheme `background`, light and dark). */
export const LIGHT_BACKGROUND = lightTheme.background.toLowerCase();
export const DARK_BACKGROUND = darkTheme.background.toLowerCase();

export interface ContrastWarning {
  color: "primary" | "secondary";
  mode: "light" | "dark";
  ratio: number;
  /** A shade that reaches 3:1. */
  suggestion: string;
}

/** Warnings shown in the color editor. Never blocks saving. */
export function contrastWarnings(primary: string | null, secondary: string | null): ContrastWarning[] {
  const out: ContrastWarning[] = [];
  const check = (color: "primary" | "secondary", hex: string | null) => {
    if (!hex) return;
    const ratio = contrastRatio(hex, LIGHT_BACKGROUND);
    if (ratio < UI_CONTRAST) {
      out.push({
        color,
        mode: "light",
        ratio: Math.round(ratio * 100) / 100,
        suggestion: adjustForContrast(hex, LIGHT_BACKGROUND),
      });
    }
  };
  check("primary", primary);
  check("secondary", secondary);
  return out;
}

function hslTriplet(hex: string): string {
  const { h, s, l } = rgbToHsl(hexToRgb(hex));
  const r = (x: number) => Math.round(x * 10) / 10;
  return `${r(h)} ${r(s)}% ${r(l)}%`;
}

export interface BrandVariables {
  light: Record<string, string>;
  dark: Record<string, string>;
}

// brandVariables() / brandCss() (patient pages until Phase 9, wrote the secondary colour into
// `--accent` and floored everything at 3:1) are gone: orgThemeCss() below serves staff and
// patient pages alike.

// ── orgTheme: the brandable colours, per mode, with fixed contrast floors ────────────────
//
// Design-system plan D9 (docs/features/design-system/README.md). Built for the admin
// Appearance preview (Phase 5b); since Phase 9 staff pages, patient pages and the phone all
// use it (orgThemeCss() below on the web, createTheme(mode, brand) on the phone).
//
// What it fixed compared with the old brandVariables():
// - Only brandable keys. Nothing is written into `accent`, which is the neutral hover and
//   selected grey of ghost/outline buttons and menus (finding B7).
// - Text in the brand colour (`primaryText`: links, small text) gets 4.5:1, not 3:1 (B8), in
//   light AND dark mode, on every surface of that mode (page and card).
// - Every colour it had to move is listed in `adjusted`, so the editor can say what changed.
// - Colours close to a status colour (error red, success green) are listed in `warnings`.

export type OrgThemeMode = "light" | "dark";
export const ORG_THEME_MODES: readonly OrgThemeMode[] = ["light", "dark"];

/** The keys an organization's colours may change. Everything else stays Firstline's. */
export const ORG_THEME_KEYS = [
  "primary",
  "primaryHover",
  "primaryForeground",
  "primaryText",
  "ring",
  "brandAccent",
  "brandAccentForeground",
] as const;
export type OrgThemeKey = (typeof ORG_THEME_KEYS)[number];

/** One mode's brand colours (#rrggbb). A key is absent when its colour wasn't picked. */
export type OrgThemeColors = Partial<Record<OrgThemeKey, string>>;

/** WCAG 2 asks 4.5:1 for normal-size text. */
export const TEXT_CONTRAST = 4.5;

/** Floors per key, against every surface of the mode. Fixed: admins can't change them. */
export const ORG_THEME_FLOORS = {
  /** Button fills: their edge must show on the page (non-text, 3:1). */
  primary: UI_CONTRAST,
  /** Links and text drawn in the brand colour. */
  primaryText: TEXT_CONTRAST,
  /** Focus ring around controls. */
  ring: UI_CONTRAST,
  /** Highlights, progress bars, the patient page glow (non-text). */
  brandAccent: UI_CONTRAST,
} as const satisfies Partial<Record<OrgThemeKey, number>>;

/**
 * Surfaces brand colours sit on, per mode: the web page background and card, and the phone's
 * card in dark mode (#0F0F0F, a shade lighter than the page). Light cards are white on both.
 */
export const ORG_THEME_SURFACES: Record<OrgThemeMode, readonly string[]> = {
  light: [LIGHT_BACKGROUND, WHITE],
  dark: [DARK_BACKGROUND, darkTheme.surface.toLowerCase()],
};

/** How far the label is pushed from the fill on hover, in HSL lightness points. */
export const ORG_THEME_HOVER_STEP = 6;

export interface OrgThemeAdjustment {
  key: keyof typeof ORG_THEME_FLOORS;
  mode: OrgThemeMode;
  /** The colour the admin picked. */
  from: string;
  /** The colour used instead. */
  to: string;
  /** Contrast of `to` on the mode's weakest surface. */
  ratio: number;
  /** Contrast the picked colour had there. */
  fromRatio: number;
  floor: number;
}

export type OrgStatusKind = "error" | "success";

/** A status colour Firstline uses with fixed meaning (shared tokens). */
export interface OrgStatusColor {
  status: OrgStatusKind;
  mode: OrgThemeMode;
  hex: string;
  /** Where it shows, for the editor and tests. */
  use: string;
}

/**
 * Status colours a brand colour must not be mistaken for (Q18), straight from the shared theme.
 * Since Phase 7 success is a real green (Q29, Q30): a teal brand colour is no longer near it.
 */
export const ORG_STATUS_COLORS: readonly OrgStatusColor[] = [
  { status: "error", mode: "light", hex: lightTheme.destructive, use: "error buttons, badges and the error colour" },
  { status: "error", mode: "light", hex: lightTheme.errorText, use: "red words" },
  { status: "error", mode: "dark", hex: darkTheme.destructive, use: "error buttons, dark" },
  { status: "error", mode: "dark", hex: darkTheme.error, use: "the error colour, dark" },
  { status: "error", mode: "dark", hex: darkTheme.errorText, use: "red words, dark" },
  { status: "success", mode: "light", hex: lightTheme.success, use: "success fills and icons" },
  { status: "success", mode: "light", hex: lightTheme.successText, use: "success words" },
  { status: "success", mode: "light", hex: "#22c55e", use: "stable status (green 500)" },
  { status: "success", mode: "dark", hex: darkTheme.success, use: "success fills and icons, dark" },
  { status: "success", mode: "dark", hex: darkTheme.successText, use: "success words, dark" },
];

/**
 * CIEDE2000 colour difference under which a brand colour counts as "near" a status colour.
 * About 1 is the smallest difference people notice side by side; under 10 two colours read as
 * the same hue family at a glance (a red and a slightly different red). Measured examples are
 * in org.test.ts.
 */
export const NEAR_STATUS_DISTANCE = 10;

/**
 * Preset organization colours, for a client without a colour wheel (the phone's Appearance
 * section, admin parity M6d; the web has the browser's colour input). Mid-dark steps of
 * Firstline's palette that read on white and on the dark theme; the reds and greens that look
 * like the error and success colours are left out. orgTheme() still adjusts any that needs it.
 */
export const ORG_COLOR_PRESETS: readonly string[] = [
  palette.teal[600],
  palette.teal[800],
  palette.easternBlue[600],
  palette.blue[600],
  palette.cello[700],
  palette.cello[900],
  palette.navy[700],
  palette.navy[900],
  palette.yellow[700],
  palette.yellow[900],
  palette.grey[900],
];

export interface OrgThemeWarning {
  color: "primary" | "secondary";
  status: OrgStatusKind;
  /** The status colour it is close to. */
  statusColor: string;
  /** The brand-side colour that is close (the picked colour or one derived from it). */
  value: string;
  /** Mode of the status colour. */
  mode: OrgThemeMode;
  /** CIEDE2000 distance; smaller is closer. */
  distance: number;
}

export interface OrgTheme {
  light: OrgThemeColors;
  dark: OrgThemeColors;
  adjusted: OrgThemeAdjustment[];
  warnings: OrgThemeWarning[];
}

type Lab = { L: number; a: number; b: number };

/** sRGB hex → CIE L*a*b* (D65). */
export function hexToLab(hex: string): Lab {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
  const y = R * 0.2126729 + G * 0.7151522 + B * 0.072175;
  const z = (R * 0.0193339 + G * 0.119192 + B * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** CIEDE2000 colour difference of two L*a*b* colours (Sharma, Wu, Dalal 2005). */
export function deltaE2000Lab(c1: Lab, c2: Lab): number {
  const rad = Math.PI / 180;
  const pow7 = (v: number) => Math.pow(v, 7);
  const C1 = Math.hypot(c1.a, c1.b);
  const C2 = Math.hypot(c2.a, c2.b);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(pow7(Cbar) / (pow7(Cbar) + pow7(25))));
  const a1 = (1 + G) * c1.a;
  const a2 = (1 + G) * c2.a;
  const C1p = Math.hypot(a1, c1.b);
  const C2p = Math.hypot(a2, c2.b);
  const hue = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1 = hue(c1.b, a1);
  const h2 = hue(c2.b, a2);
  const dL = c2.L - c1.L;
  const dC = C2p - C1p;
  let dh = 0;
  if (C1p * C2p !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh * rad) / 2);
  const Lbar = (c1.L + c2.L) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbar = h1 + h2;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1 - h2) > 180) hbar = h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
    else hbar = (h1 + h2) / 2;
  }
  const T =
    1 -
    0.17 * Math.cos((hbar - 30) * rad) +
    0.24 * Math.cos(2 * hbar * rad) +
    0.32 * Math.cos((3 * hbar + 6) * rad) -
    0.2 * Math.cos((4 * hbar - 63) * rad);
  const dTheta = 30 * Math.exp(-Math.pow((hbar - 275) / 25, 2));
  const Rc = 2 * Math.sqrt(pow7(Cbarp) / (pow7(Cbarp) + pow7(25)));
  const Sl = 1 + (0.015 * Math.pow(Lbar - 50, 2)) / Math.sqrt(20 + Math.pow(Lbar - 50, 2));
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    Math.pow(dL / Sl, 2) + Math.pow(dC / Sc, 2) + Math.pow(dH / Sh, 2) + Rt * (dC / Sc) * (dH / Sh),
  );
}

/** CIEDE2000 distance of two hex colours. */
export function deltaE2000(a: string, b: string): number {
  return deltaE2000Lab(hexToLab(a), hexToLab(b));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Lowest contrast of a colour over a set of surfaces. */
export function minContrast(hex: string, surfaces: readonly string[]): number {
  return Math.min(...surfaces.map((s) => contrastRatio(hex, s)));
}

/** Move lightness until the colour reaches `floor` on every surface (all light or all dark). */
function reachOn(hex: string, surfaces: readonly string[], floor: number): string {
  let out = hex;
  for (let i = 0; i < 4; i++) {
    const worst = surfaces.reduce((w, s) => (contrastRatio(out, s) < contrastRatio(out, w) ? s : w));
    if (contrastRatio(out, worst) >= floor) return out;
    out = adjustForContrast(out, worst, floor);
  }
  return out;
}

/** Hover fill: pushed away from its label, so the label never reads worse under the pointer. */
function hoverShade(fill: string, label: string): string {
  const hsl = rgbToHsl(hexToRgb(fill));
  const l = label === WHITE
    ? Math.max(0, hsl.l - ORG_THEME_HOVER_STEP)
    : Math.min(100, hsl.l + ORG_THEME_HOVER_STEP);
  return rgbToHex(hslToRgb({ ...hsl, l }));
}

/**
 * The organization's colours as theme values, light and dark (plan D9). `primary` and
 * `secondary` are the admin's picks (`#rrggbb`, anything else counts as not picked). Keys of
 * a colour that wasn't picked are left out, so Firstline's own value applies.
 */
export function orgTheme(primary: string | null, secondary: string | null): OrgTheme {
  const p = primary && isHexColor(primary) ? primary.toLowerCase() : null;
  const s = secondary && isHexColor(secondary) ? secondary.toLowerCase() : null;
  const out: OrgTheme = { light: {}, dark: {}, adjusted: [], warnings: [] };

  const floored = (key: keyof typeof ORG_THEME_FLOORS, mode: OrgThemeMode, from: string): string => {
    const surfaces = ORG_THEME_SURFACES[mode];
    const floor = ORG_THEME_FLOORS[key];
    const to = reachOn(from, surfaces, floor);
    if (to !== from) {
      out.adjusted.push({
        key,
        mode,
        from,
        to,
        ratio: round2(minContrast(to, surfaces)),
        fromRatio: round2(minContrast(from, surfaces)),
        floor,
      });
    }
    return to;
  };

  for (const mode of ORG_THEME_MODES) {
    const colors = out[mode];
    if (p) {
      const fill = floored("primary", mode, p);
      const label = readableTextOn(fill);
      colors.primary = fill;
      colors.primaryForeground = label;
      colors.primaryHover = hoverShade(fill, label);
      colors.primaryText = floored("primaryText", mode, p);
      colors.ring = floored("ring", mode, p);
    }
    if (s) {
      const accent = floored("brandAccent", mode, s);
      colors.brandAccent = accent;
      colors.brandAccentForeground = readableTextOn(accent);
    }
  }

  // Near a status colour (Q18): the pick itself against every status colour, and what each
  // mode draws from it against that mode's status colours. Closest one per colour and status.
  const nearest = new Map<string, OrgThemeWarning>();
  const check = (color: "primary" | "secondary", value: string, mode: OrgThemeMode | null) => {
    for (const st of ORG_STATUS_COLORS) {
      if (mode && st.mode !== mode) continue;
      const distance = round2(deltaE2000(value, st.hex));
      if (distance >= NEAR_STATUS_DISTANCE) continue;
      const id = `${color}:${st.status}`;
      const seen = nearest.get(id);
      if (!seen || distance < seen.distance) {
        nearest.set(id, { color, status: st.status, statusColor: st.hex, value, mode: st.mode, distance });
      }
    }
  };
  if (p) {
    check("primary", p, null);
    for (const mode of ORG_THEME_MODES) {
      check("primary", out[mode].primary!, mode);
      check("primary", out[mode].primaryText!, mode);
    }
  }
  if (s) {
    check("secondary", s, null);
    for (const mode of ORG_THEME_MODES) check("secondary", out[mode].brandAccent!, mode);
  }
  out.warnings = [...nearest.values()].sort((a, b) => a.distance - b.distance);
  return out;
}

/** CSS variable names for each brandable key (web; values are HSL triplets like the theme's). */
export const ORG_THEME_CSS_VARS: Record<OrgThemeKey, string> = {
  primary: "--primary",
  primaryHover: "--primary-hover",
  primaryForeground: "--primary-foreground",
  primaryText: "--primary-text",
  ring: "--ring",
  brandAccent: "--brand-accent",
  brandAccentForeground: "--brand-accent-foreground",
};

/** One mode of orgTheme() as web theme variables ("H S% L%" triplets). */
export function orgThemeCssVariables(colors: OrgThemeColors): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const key of ORG_THEME_KEYS) {
    const hex = colors[key];
    if (hex) vars[ORG_THEME_CSS_VARS[key]] = hslTriplet(hex);
  }
  return vars;
}

// ── Organization theme on whole pages (Phase 9): staff and patient pages, one function ──────
//
// orgThemeCss() is what the web app puts in a <style> tag: the brand keys of orgTheme() as
// theme variables for light (:root) and dark (.dark, the class the theme uses), plus
// --org-primary / --org-secondary as plain colours for places that keep a Firstline default
// when unset (`var(--org-secondary, hsl(var(--border-strong)))`). Unlayered, so it wins over the
// generated theme in @layer base. Never `--accent`: hover and selected stay grey (B7).

/** Plain-colour variables (not triplets) for each mode: the fill and the highlight. */
function orgPlainVariables(colors: OrgThemeColors): Record<string, string> {
  const vars: Record<string, string> = {};
  if (colors.primary) vars["--org-primary"] = colors.primary;
  if (colors.brandAccent) vars["--org-secondary"] = colors.brandAccent;
  return vars;
}

const cssBody = (vars: Record<string, string>) =>
  Object.entries(vars).map(([k, v]) => `${k}:${v};`).join("");

/** Light and dark variables of an organization's colours. Empty objects when nothing is picked. */
export function orgThemePageVariables(theme: OrgTheme): BrandVariables {
  return {
    light: { ...orgThemeCssVariables(theme.light), ...orgPlainVariables(theme.light) },
    dark: { ...orgThemeCssVariables(theme.dark), ...orgPlainVariables(theme.dark) },
  };
}

/**
 * The stylesheet for a page with the organization's colours, or "" when none is picked (so no
 * tag is written and the page stays Firstline's greyscale). `#rrggbb` values only: anything
 * else counts as not picked, so nothing but validated colours reaches the CSS.
 */
export function orgThemeCss(primary: string | null, secondary: string | null): string {
  const { light, dark } = orgThemePageVariables(orgTheme(primary, secondary));
  if (Object.keys(light).length === 0) return "";
  return `:root{${cssBody(light)}}:root.dark,.dark{${cssBody(dark)}}`;
}

/** Every variable orgThemeCss() may write. */
export const ORG_THEME_PAGE_VARS: readonly string[] = [
  ...ORG_THEME_KEYS.map((key) => ORG_THEME_CSS_VARS[key]),
  "--org-primary",
  "--org-secondary",
];

/**
 * Undo orgThemeCss() for one part of the site (patient pages while their switch is off): every
 * brand variable goes back to what the generated theme says (`revert-layer` = the value from
 * @layer base, or unset for variables the theme doesn't define). Placed after the staff tag in
 * the document, so it wins with the same selectors.
 */
export function orgThemeResetCss(): string {
  const body = ORG_THEME_PAGE_VARS.map((name) => `${name}:revert-layer;`).join("");
  return `:root,:root.dark,.dark{${body}}`;
}

/**
 * Bumped when the way colours are derived changes, so caches keyed by themeVersion() (web CSS,
 * phones) rebuild even when the picks are the same.
 */
export const ORG_THEME_ALGORITHM = 1;

export interface OrgThemeVersionInput {
  primaryColor: string | null;
  secondaryColor: string | null;
  /** Hashes of the logos (square, wide, dark), so a new logo also counts as a new theme. */
  logoHashes?: readonly (string | null | undefined)[];
}

/**
 * A short version of everything an organization's look depends on (Q20): the two colours, the
 * logos and the derivation rules. Equal inputs give equal versions on every server and app, so
 * a client compares it with its cached copy and rebuilds only when it changed. FNV-1a, 8 hex
 * digits: a cache key, not a secret.
 */
export function orgThemeVersion(input: OrgThemeVersionInput): string {
  const norm = (v: string | null | undefined) => (v && isHexColor(v) ? v.toLowerCase() : "");
  const logos = (input.logoHashes ?? []).map((h) => h ?? "").join(",");
  const text = `${ORG_THEME_ALGORITHM}|${norm(input.primaryColor)}|${norm(input.secondaryColor)}|${logos}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

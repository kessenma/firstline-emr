// packages/shared/src/org/colors.ts
//
// Organization colors: the admin picks a primary and a secondary color; the
// rest is computed so text on a brand color is always readable (plan D11).
// The web app's theme variables are "H S% L%" triplets (shadcn style, used as
// hsl(var(--primary))), so that is what brandCssVariables() produces.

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

/** Page backgrounds the theme uses (globals.css --background, light and dark). */
export const LIGHT_BACKGROUND = "#fffaf5";
export const DARK_BACKGROUND = "#0a0a0a";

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

/**
 * Theme variables for the organization's colors, light and dark: the theme's
 * HSL triplets (--primary, --accent...) plus --org-primary / --org-secondary
 * as plain colors, for places that keep a Firstline default when unset
 * (`var(--org-secondary, #359d98)`). In dark mode
 * the colors are lightened just enough to stand out on the dark background.
 */
export function brandVariables(primary: string | null, secondary: string | null): BrandVariables {
  const light: Record<string, string> = {};
  const dark: Record<string, string> = {};
  if (primary) {
    const darkPrimary = adjustForContrast(primary, DARK_BACKGROUND);
    light["--primary"] = hslTriplet(primary);
    light["--primary-foreground"] = hslTriplet(readableTextOn(primary));
    light["--ring"] = hslTriplet(primary);
    light["--org-primary"] = primary;
    dark["--primary"] = hslTriplet(darkPrimary);
    dark["--primary-foreground"] = hslTriplet(readableTextOn(darkPrimary));
    dark["--ring"] = hslTriplet(darkPrimary);
    dark["--org-primary"] = darkPrimary;
  }
  if (secondary) {
    const darkSecondary = adjustForContrast(secondary, DARK_BACKGROUND);
    light["--accent"] = hslTriplet(secondary);
    light["--accent-foreground"] = hslTriplet(readableTextOn(secondary));
    light["--org-secondary"] = secondary;
    dark["--accent"] = hslTriplet(darkSecondary);
    dark["--accent-foreground"] = hslTriplet(readableTextOn(darkSecondary));
    dark["--org-secondary"] = darkSecondary;
  }
  return { light, dark };
}

/**
 * A stylesheet setting the variables. Unlayered, so it wins over the theme's
 * @layer base values; `:root.dark` outranks `:root` for dark mode.
 */
export function brandCss(primary: string | null, secondary: string | null): string {
  const { light, dark } = brandVariables(
    primary && isHexColor(primary) ? primary : null,
    secondary && isHexColor(secondary) ? secondary : null,
  );
  const body = (vars: Record<string, string>) =>
    Object.entries(vars).map(([k, v]) => `${k}:${v};`).join("");
  if (Object.keys(light).length === 0) return "";
  return `:root{${body(light)}}:root.dark{${body(dark)}}`;
}

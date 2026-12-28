// The web, site and docs colour variables, derived from the one shared theme (semantic.ts).
//
// - `webTheme` = the shadcn variables (`--background`, `--primary`, ...) the web app and the
//   marketing site read, as HSL triplets because Tailwind's @theme and 72 `hsl(var(--x))` uses
//   wrap them in `hsl()`. Written into apps/web/styles/theme.generated.css and
//   apps/site/styles/theme.generated.css.
// - `docsTheme` = the docs site's fumadocs colours (`--color-fd-<key>`), as hex. Written into
//   apps/docs/app/theme.generated.css.
//
// Both are views of lightTheme/darkTheme: change a colour in semantic.ts, never here.

import { darkTheme, lightTheme, type SemanticColorKey, type SemanticTheme } from './semantic';

/** "#0a0a0a" → "0 0% 3.9%" (one decimal, the way the web wrote its variables by hand). */
export function hexToHslTriplet(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  const one = (x: number) => String(Math.round(x * 10) / 10);
  return `${one(h)} ${one(s * 100)}% ${one(l * 100)}%`;
}

/**
 * Web variable name → the semantic key it shows. Order is the order they are written in.
 * `destructive-text` is the red for words (light too now; before Phase 7 only dark had one).
 */
export const WEB_THEME_VARS = {
  background: 'background',
  foreground: 'text',
  card: 'surface',
  'card-foreground': 'text',
  popover: 'surface',
  'popover-foreground': 'text',
  primary: 'primary',
  'primary-foreground': 'primaryForeground',
  secondary: 'secondary',
  'secondary-foreground': 'secondaryForeground',
  muted: 'muted',
  'muted-foreground': 'textSecondary',
  accent: 'accent',
  'accent-foreground': 'accentForeground',
  destructive: 'destructive',
  'destructive-foreground': 'destructiveForeground',
  'destructive-hover': 'destructiveHover',
  'destructive-text': 'errorText',
  'warning-text': 'warningText',
  'success-text': 'successText',
  border: 'border',
  input: 'input',
  'border-strong': 'borderStrong',
  ring: 'ring',
} as const satisfies Record<string, SemanticColorKey>;

export type WebThemeVar = keyof typeof WEB_THEME_VARS;

function webVars(theme: SemanticTheme): Record<WebThemeVar, string> {
  const out = {} as Record<WebThemeVar, string>;
  for (const [name, key] of Object.entries(WEB_THEME_VARS) as [WebThemeVar, SemanticColorKey][]) {
    out[name] = hexToHslTriplet(theme[key]);
  }
  return out;
}

/** The web and site CSS variables per mode (HSL triplets), plus the corner radius in light. */
export const webTheme = {
  light: { ...webVars(lightTheme), radius: '0.5rem' },
  dark: webVars(darkTheme),
} as const;

/** fumadocs `--color-fd-<name>` → semantic key. */
export const DOCS_THEME_VARS = {
  background: 'background',
  foreground: 'text',
  muted: 'muted',
  'muted-foreground': 'textSecondary',
  popover: 'surface',
  'popover-foreground': 'text',
  card: 'surface',
  'card-foreground': 'text',
  border: 'border',
  primary: 'primary',
  'primary-foreground': 'primaryForeground',
  secondary: 'secondary',
  'secondary-foreground': 'secondaryForeground',
  accent: 'accent',
  'accent-foreground': 'accentForeground',
  ring: 'ring',
} as const satisfies Record<string, SemanticColorKey>;

export type DocsThemeVar = keyof typeof DOCS_THEME_VARS;

function docsVars(theme: SemanticTheme): Record<DocsThemeVar, string> {
  const out = {} as Record<DocsThemeVar, string>;
  for (const [name, key] of Object.entries(DOCS_THEME_VARS) as [DocsThemeVar, SemanticColorKey][]) {
    out[name] = theme[key].toLowerCase();
  }
  return out;
}

/** The docs site's fumadocs colours per mode (hex). */
export const docsTheme = {
  light: docsVars(lightTheme),
  dark: docsVars(darkTheme),
} as const;

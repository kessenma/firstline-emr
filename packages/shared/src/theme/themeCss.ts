/**
 * Builds the CSS files generated from @firstline/shared/theme. Pure: returns the files as
 * strings keyed by their path from the repo root. scripts/generate-theme-css.ts writes them;
 * src/theme/themeCss.test.ts checks the committed copies are current.
 *
 * - apps/web/styles/generated-palette.css   palette and role colours (@theme)
 * - apps/site/styles/generated-palette.css  the same file for the marketing site
 * - apps/web/styles/theme.generated.css     :root / .dark semantic variables (webTheme, from
 *                                           lightTheme/darkTheme), the button variables
 *                                           (buttonsCss.ts) and the text role utilities in
 *                                           @theme (typeRolesCss.ts)
 * - apps/site/styles/theme.generated.css    the same :root / .dark colour variables for the site
 * - apps/research/styles/{generated-palette,theme.generated}.css  the site's two files again,
 *                                           for the research site
 * - apps/docs/app/theme.generated.css       fumadocs --color-fd-* colours (docsTheme) and the
 *                                           docs reading roles (docsReadingCss.ts)
 * - apps/{web,site,research}/styles/fonts.generated.css, apps/docs/app/fonts.generated.css
 *                                           --font-sans / --font-mono (fontCss.ts)
 */

import { palette } from './palette';
import { roleColors } from './roles';
import { docsTheme, webTheme } from './webTheme';
import { typeRoles, type TypeSpec } from './typography';
import { buildFontFiles } from './fontCss';
import { webButtonCss } from './buttonsCss';
import { webRolesWithoutUtility, webTextRolesCss } from './typeRolesCss';
import { webPrintCss } from './printType';
import { docsReadingCss } from './docsReadingCss';

const HEADER = '/* AUTO-GENERATED from @firstline/shared/theme — do not edit manually */';
const RUN = '/* Run: pnpm --filter @firstline/shared generate:css */';

// Map palette keys to CSS names (camelCase → kebab-case)
const paletteNameMap: Record<string, string> = {
  teal: 'teal',
  blue: 'blue',
  red: 'red',
  navy: 'navy',
  easternBlue: 'eastern-blue',
  cello: 'cello',
  orange: 'orange',
  yellow: 'yellow',
  green: 'green',
  grey: 'grey',
};

// Map role keys to CSS role token names
const roleShadeMap: Record<string, string> = {
  primary: 'primary',
  light: 'light',
  dark: 'dark',
  lightest: 'lightest',
  darkest: 'darkest',
};

function findPaletteVar(hex: string): string | null {
  for (const [key, shades] of Object.entries(palette)) {
    const cssName = paletteNameMap[key] || key;
    for (const [shade, value] of Object.entries(shades)) {
      if (value.toLowerCase() === hex.toLowerCase()) {
        return `--color-${cssName}-${shade}`;
      }
    }
  }
  return null;
}

/**
 * The palette file. Since Phase 7 it no longer redefines Tailwind's `white` and `black` (they
 * were cream and navy-black, so every `bg-white` was cream): `bg-white` is white again.
 */
export function paletteCss(): string {
  const lines: string[] = [
    HEADER,
    '/* Source: packages/shared/src/theme/palette.ts */',
    RUN,
    '',
    '@theme {',
  ];

  // Palette colors
  for (const [key, shades] of Object.entries(palette)) {
    const cssName = paletteNameMap[key] || key;
    lines.push('');
    for (const [shade, hex] of Object.entries(shades)) {
      lines.push(`  --color-${cssName}-${shade}: ${hex};`);
    }
  }

  // Role tokens (reference palette variables)
  lines.push('');
  for (const [role, colors] of Object.entries(roleColors)) {
    for (const [shade, hex] of Object.entries(colors)) {
      const cssShade = roleShadeMap[shade] || shade;
      const varRef = findPaletteVar(hex);
      if (varRef) {
        lines.push(`  --color-${role}-${cssShade}: var(${varRef});`);
      } else {
        lines.push(`  --color-${role}-${cssShade}: ${hex};`);
      }
    }
  }

  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const trimNumber = (n: number) => String(Number(n.toFixed(4)));

/** Tailwind 4 shaped text variables for one role: size, line height, weight, tracking. */
function textRoleVars(role: string, spec: TypeSpec): string[] {
  const name = `--text-${kebab(role)}`;
  const size = spec.fontSize;
  const lines = [
    typeof size === 'number' ? `${name}: ${trimNumber(size / 16)}rem;` : `${name}: ${size};`,
  ];
  if (spec.lineHeight !== undefined && typeof size === 'number') {
    lines.push(`${name}--line-height: calc(${spec.lineHeight} / ${size});`);
  }
  if (spec.fontWeight !== undefined) lines.push(`${name}--font-weight: ${spec.fontWeight};`);
  if (spec.letterSpacing !== undefined) {
    lines.push(`${name}--letter-spacing: ${spec.letterSpacing};`);
  }
  return lines;
}

/** The web app's :root / .dark theme variables. */
export function webThemeCss(): string {
  const indent = (s: string) => `    ${s}`;
  const vars = (set: Record<string, string>) =>
    Object.entries(set).map(([key, value]) => indent(`--${key}: ${value};`));

  // The text roles live in @theme (typeRolesCss.ts) since Phase 3; only the roles without a
  // utility stay here as plain variables.
  const roleLines: string[] = [];
  for (const role of webRolesWithoutUtility) {
    roleLines.push(...textRoleVars(role, typeRoles[role].web).map(indent));
  }

  return [
    HEADER,
    '/* Source: packages/shared/src/theme/semantic.ts (lightTheme / darkTheme through webTheme.ts) and typography.ts (typeRoles) */',
    RUN,
    '',
    '@layer base {',
    '  :root {',
    ...vars(webTheme.light),
    '',
    '    /* Text roles without a text-<role> utility (button labels follow --button-label-*). */',
    ...roleLines,
    '  }',
    '',
    '  .dark {',
    '    /* Native controls (date/time picker icons, scrollbars, autofill) draw for a dark page;',
    '       without this the calendar and clock icons were dark grey on the dark inputs. */',
    '    color-scheme: dark;',
    '',
    ...vars(webTheme.dark),
    '  }',
    '}',
    '',
  ].join('\n');
}

/**
 * The marketing site's :root / .dark colour variables: the same values as the web app (Phase 7;
 * before, the site kept a hand-made fork of the web's old values, T3).
 */
export function siteThemeCss(): string {
  const indent = (s: string) => `    ${s}`;
  const vars = (set: Record<string, string>) =>
    Object.entries(set).map(([key, value]) => indent(`--${key}: ${value};`));
  return [
    HEADER,
    '/* Source: packages/shared/src/theme/semantic.ts (lightTheme / darkTheme through webTheme.ts) */',
    RUN,
    '',
    '@layer base {',
    '  :root {',
    ...vars(webTheme.light),
    '  }',
    '',
    '  .dark {',
    '    color-scheme: dark;',
    '',
    ...vars(webTheme.dark),
    '  }',
    '}',
    '',
  ].join('\n');
}

/** The docs site's fumadocs colours. */
export function docsThemeCss(): string {
  const vars = (set: Record<string, string>) =>
    Object.entries(set).map(([key, value]) => `  --color-fd-${key}: ${value};`);
  // fumadocs' neutral preset gives the dark sidebar its own greys; keep it on the page's.
  const sidebar = {
    muted: docsTheme.dark.muted,
    secondary: docsTheme.dark.secondary,
    'muted-foreground': docsTheme.dark['muted-foreground'],
  };

  return [
    HEADER,
    '/* Source: packages/shared/src/theme/semantic.ts (lightTheme / darkTheme through webTheme.ts) */',
    RUN,
    '/* A copy on purpose: the docs app has no workspace dependencies (apps/docs/CLAUDE.md). */',
    '',
    '@theme {',
    ...vars(docsTheme.light),
    '}',
    '',
    '.dark {',
    ...vars(docsTheme.dark),
    '}',
    '',
    '.dark #nd-sidebar {',
    ...vars(sidebar),
    '}',
    '',
  ].join('\n');
}

/** Every generated file, keyed by its path from the repo root. */
export function buildThemeFiles(): Record<string, string> {
  const palette = paletteCss();
  return {
    'apps/web/styles/generated-palette.css': palette,
    'apps/site/styles/generated-palette.css': palette,
    'apps/research/styles/generated-palette.css': palette,
    'apps/web/styles/theme.generated.css': `${webThemeCss()}\n${webButtonCss()}\n${webTextRolesCss()}`,
    // The site's colour variables, the web's values (Phase 7)
    'apps/site/styles/theme.generated.css': siteThemeCss(),
    // The research site (research.firstline.care) uses the site's colours, light and dark
    'apps/research/styles/theme.generated.css': siteThemeCss(),
    // Docs colours, then the docs reading roles (docsReadingCss.ts, Phase 8)
    'apps/docs/app/theme.generated.css': `${docsThemeCss()}\n${docsReadingCss()}`,
    // Font variables per app (fontCss.ts, Phase 2)
    ...buildFontFiles(),
    // Print roles in pt for HTML print (printType.ts, Phase 10)
    'apps/web/styles/print.generated.css': webPrintCss(),
  };
}

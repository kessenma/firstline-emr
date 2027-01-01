/**
 * Font variables for each web app (Phase 2 of docs/features/design-system/README.md).
 *
 * One file per app, generated next to its other theme CSS:
 *   apps/web/styles/fonts.generated.css, apps/site/styles/fonts.generated.css,
 *   apps/docs/app/fonts.generated.css, apps/research/styles/fonts.generated.css
 *
 * Each holds an `@theme` block with `--font-sans` and `--font-mono`, built from
 * fontFamilyTokens (typography.ts) and the roles the app loads
 * (assets/fonts/font-roles.json). Tailwind 4 then applies `--font-sans` and its
 * `--font-sans--font-feature-settings` to <html>, and `--font-mono` to code/pre/kbd.
 * A stack keeps only the next/font variables the app sets, because an undefined var()
 * makes the whole font-family invalid.
 */

import { fontRoles, rolesForApp, type FontApp, type FontRoleName } from './fontRoles';
import { fontFamilyTokens, fontFeatureTokens, type FontRole } from './typography';

const HEADER = '/* AUTO-GENERATED from @firstline/shared/theme — do not edit manually */';
const RUN = '/* Run: pnpm --filter @firstline/shared generate:css */';

/** Where each app keeps its generated font CSS. */
export const fontCssPaths: Record<FontApp, string> = {
  web: 'apps/web/styles/fonts.generated.css',
  site: 'apps/site/styles/fonts.generated.css',
  docs: 'apps/docs/app/fonts.generated.css',
  research: 'apps/research/styles/fonts.generated.css',
};

/** Which shared role gives each CSS family role its file. */
const familyRoleFile: Record<FontRole, FontRoleName> = {
  sans: 'sans',
  mono: 'mono',
};

/** The font stack for one role in one app, with only the variables that app sets. */
export function appFontStack(app: FontApp, role: FontRole): string {
  const loaded = new Set(rolesForApp(app).map(([, spec]) => spec.cssVariable));
  const known = new Set(Object.values(fontRoles.roles).map((spec) => spec.cssVariable));
  return fontFamilyTokens.web[role]
    .filter((entry) => {
      const m = /^var\((--[\w-]+)\)$/.exec(entry);
      if (!m) return true;
      if (!known.has(m[1])) throw new Error(`fontFamilyTokens names ${m[1]}, which no font role sets`);
      return loaded.has(m[1]);
    })
    .join(', ');
}

/** The roles (sans / mono) whose file this app loads. */
export function appFamilyRoles(app: FontApp): FontRole[] {
  const names = new Set(rolesForApp(app).map(([name]) => name));
  return (Object.keys(familyRoleFile) as FontRole[]).filter((role) => names.has(familyRoleFile[role]));
}

export function fontThemeCss(app: FontApp): string {
  const lines: string[] = [];
  for (const role of appFamilyRoles(app)) {
    lines.push(`  --font-${role}: ${appFontStack(app, role)};`);
    const features = fontFeatureTokens[role];
    if (features) lines.push(`  --font-${role}--font-feature-settings: ${features};`);
  }
  const files = rolesForApp(app)
    .map(([, spec]) => `${spec.cssVariable} (${spec.file})`)
    .join(', ');
  return [
    HEADER,
    '/* Source: packages/shared/src/theme/typography.ts (fontFamilyTokens, fontFeatureTokens)',
    '   and packages/shared/assets/fonts/font-roles.json */',
    RUN,
    `/* next/font/local in app/fonts/index.ts sets: ${files} */`,
    '',
    '@theme {',
    ...lines,
    '}',
    '',
  ].join('\n');
}

/** Every generated font file, keyed by its path from the repo root. */
export function buildFontFiles(): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(fontCssPaths) as FontApp[]).map((app) => [fontCssPaths[app], fontThemeCss(app)]),
  );
}

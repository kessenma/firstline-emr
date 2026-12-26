/**
 * The reading section of apps/docs/app/theme.generated.css (design-system plan D4 docs column,
 * Phase 8): the docs' text roles from `typeRoles[role].docs` as plain custom properties, plus
 * the reading measure. `apps/docs/app/global.css` applies them to the Fumadocs prose (h1 = display,
 * h2 = sectionTitle, h3 = cardTitle, body, caption, overline labels, inline code).
 *
 * Plain `:root` variables, not `@theme`: the docs don't need `text-<role>` utilities, and the
 * values stay in one place for whoever tunes the prose. The docs app copies this file (no
 * workspace dependency, apps/docs/CLAUDE.md).
 *
 * Kept apart from themeCss.ts so other generator sections merge cleanly.
 */

import { typeRoles, type TypeRoleName, type TypeSpec } from './typography';

/** Docs roles written as variables, in this order. */
export const docsReadingRoles = [
  'display',
  'sectionTitle',
  'cardTitle',
  'body',
  'caption',
  'overline',
  'code',
] as const satisfies readonly TypeRoleName[];

/**
 * Reading measures and the docs-only numbers that are not a role.
 * - `measure`: paragraphs, lists and callout text (~80 characters of Inter at 16 px). Tables,
 *   code blocks and figures keep the full column.
 * - `captionMeasure`: figure and screenshot captions.
 * - `displayNarrow`: the page title under 640 px, where 36 px would wrap most titles.
 * - `codeMin`: the smallest inline code or file path (0.875em of 13-14 px table text).
 */
export const docsReading = {
  measure: '38rem',
  captionMeasure: '36rem',
  displayNarrow: { fontSize: 28, lineHeight: 34 },
  codeMin: '12px',
} as const;

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const trimNumber = (n: number) => String(Number(n.toFixed(4)));
const rem = (px: number) => `${trimNumber(px / 16)}rem`;

/** `--docs-<role>-size`, `-line-height`, `-weight`, `-tracking` for one docs role. */
export function docsRoleVariables(role: string, spec: TypeSpec): [string, string][] {
  const name = `--docs-${kebab(role)}`;
  const size = spec.fontSize;
  const vars: [string, string][] = [[`${name}-size`, typeof size === 'number' ? rem(size) : size]];
  if (spec.lineHeight !== undefined && typeof size === 'number') {
    vars.push([`${name}-line-height`, `calc(${spec.lineHeight} / ${size})`]);
  }
  if (spec.fontWeight !== undefined) vars.push([`${name}-weight`, String(spec.fontWeight)]);
  if (spec.letterSpacing !== undefined) vars.push([`${name}-tracking`, spec.letterSpacing]);
  return vars;
}

/** The section appended to the docs theme file. */
export function docsReadingCss(): string {
  const lines = [
    '/* Reading roles (typeRoles docs numbers, plan D4 docs column, Phase 8), applied to the prose',
    '   in global.css: h1 = display, h2 = section-title, h3 = card-title. */',
    ':root {',
  ];
  for (const role of docsReadingRoles) {
    const spec = typeRoles[role].docs;
    if (!spec) throw new Error(`typeRoles.${role} has no docs numbers`);
    for (const [name, value] of docsRoleVariables(role, spec)) lines.push(`  ${name}: ${value};`);
  }
  const narrow = docsReading.displayNarrow;
  lines.push(
    `  --docs-display-narrow-size: ${rem(narrow.fontSize)};`,
    `  --docs-display-narrow-line-height: calc(${narrow.lineHeight} / ${narrow.fontSize});`,
    `  --docs-code-min: ${docsReading.codeMin};`,
    `  --docs-measure: ${docsReading.measure};`,
    `  --docs-caption-measure: ${docsReading.captionMeasure};`,
    '}',
    '',
  );
  return lines.join('\n');
}

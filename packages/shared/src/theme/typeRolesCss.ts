/**
 * The text role section of apps/web/styles/theme.generated.css (design-system plan D4, D5,
 * Phase 3): every web role in `typeRoles` as a Tailwind 4 `--text-<role>` theme variable with
 * its `--line-height`, `--letter-spacing` and `--font-weight` sub-properties, so Tailwind makes
 * `text-page-title`, `text-body`, `text-caption`... utilities that set all four at once.
 *
 * What a `--text-*` variable can't carry goes into a base-layer rule per role (mostly
 * `:where`, zero specificity), so any utility on the element still wins: uppercase for `overline`, tabular
 * figures for `value` and `code`, the mono face for `code`, `text-wrap-style: balance` on
 * headings and `pretty` on paragraphs and reading text. The longhand `text-wrap-style` is used
 * on purpose: the `text-wrap` shorthand would also reset `text-wrap-mode` and undo a `nowrap`
 * inherited from a truncating parent.
 *
 * Kept apart from themeCss.ts so other generator sections (fonts, buttons, colours) merge
 * cleanly.
 */

import { typeRoles, type TypeRoleName, type TypeSpec } from './typography';

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const trimNumber = (n: number) => String(Number(n.toFixed(4)));

/**
 * Roles that are NOT turned into utilities. Button labels follow the Button's own size
 * variables (`--button-label-*`, plan D8); `typeRoles.button` is settled in Phase 5d.
 */
export const webRolesWithoutUtility: readonly TypeRoleName[] = ['button'];

/** The roles that get a `text-<role>` utility on web, in `typeRoles` order. */
export const webTextRoles = (Object.keys(typeRoles) as TypeRoleName[]).filter(
  (role) => !webRolesWithoutUtility.includes(role),
);

/** `pageTitle` -> `text-page-title`: the class a role is written with on web. */
export function webTextRoleClass(role: TypeRoleName): string {
  return `text-${kebab(role)}`;
}

/** Tailwind 4 shaped text variables for one role: size, line height, weight, tracking. */
export function textRoleVariables(role: string, spec: TypeSpec): [string, string][] {
  const name = `--text-${kebab(role)}`;
  const size = spec.fontSize;
  const vars: [string, string][] = [
    [name, typeof size === 'number' ? `${trimNumber(size / 16)}rem` : size],
  ];
  if (spec.lineHeight !== undefined && typeof size === 'number') {
    vars.push([`${name}--line-height`, `calc(${spec.lineHeight} / ${size})`]);
  }
  if (spec.fontWeight !== undefined) vars.push([`${name}--font-weight`, String(spec.fontWeight)]);
  if (spec.letterSpacing !== undefined) vars.push([`${name}--letter-spacing`, spec.letterSpacing]);
  return vars;
}

/** Roles drawn as headings: balanced line breaks, no lone word on the last line. */
const HEADING_ROLES: readonly TypeRoleName[] = ['display', 'pageTitle', 'sectionTitle', 'cardTitle'];
/** Running text: `pretty` avoids a single short word on the last line. */
const PARAGRAPH_ROLES: readonly TypeRoleName[] = ['reading'];

const where = (selectors: string[]) => `:where(${selectors.join(', ')})`;
const roleSelectors = (roles: readonly TypeRoleName[]) => roles.map((r) => `.${webTextRoleClass(r)}`);

/** The base rules for what a `--text-*` variable can't hold, as `[selector, declarations]`. */
export function textRoleBaseRules(): [string, string[]][] {
  const rules: [string, string[]][] = [
    [where(['h1', 'h2', 'h3', 'h4', ...roleSelectors(HEADING_ROLES)]), ['text-wrap-style: balance;']],
    [where(['p', ...roleSelectors(PARAGRAPH_ROLES)]), ['text-wrap-style: pretty;']],
  ];
  const web = (r: TypeRoleName): TypeSpec => typeRoles[r].web;
  const upper = webTextRoles.filter((r) => web(r).textTransform === 'uppercase');
  if (upper.length) rules.push([where(roleSelectors(upper)), ['text-transform: uppercase;']]);
  const tabular = webTextRoles.filter((r) => web(r).tabularNums || web(r).family === 'mono');
  if (tabular.length) rules.push([where(roleSelectors(tabular)), ['font-variant-numeric: tabular-nums;']]);
  const mono = webTextRoles.filter((r) => web(r).family === 'mono');
  if (mono.length) {
    // Geist Mono, with the slashed zero in codes and record numbers (plan D3). A plain class
    // selector, not :where(): preflight's `code { font-feature-settings: ... }` sits in the
    // same base layer and would win over zero specificity. Utilities still win (later layer).
    rules.push([roleSelectors(mono).join(', '), ['font-family: var(--font-mono);', 'font-feature-settings: "zero";']]);
  }
  return rules;
}

/** The section appended to the web theme file. */
export function webTextRolesCss(): string {
  const lines = [
    '/* Text roles (typeRoles web numbers, plan D4/D5): each becomes a text-<role> utility that',
    '   sets size, line height, weight and tracking (text-page-title, text-body, text-caption...). */',
    '@theme {',
  ];
  for (const role of webTextRoles) {
    for (const [name, value] of textRoleVariables(role, typeRoles[role].web)) {
      lines.push(`  ${name}: ${value};`);
    }
  }
  lines.push('}', '');
  lines.push(
    '/* What the --text-* variables cannot carry. Zero specificity: any utility on the element wins. */',
    '@layer base {',
  );
  for (const [selector, decls] of textRoleBaseRules()) {
    lines.push(`  ${selector} {`, ...decls.map((d) => `    ${d}`), '  }');
  }
  lines.push('}', '');
  return lines.join('\n');
}

// The text role utilities (design-system Phase 3): every web role in typeRoles becomes a
// Tailwind 4 `--text-<role>` theme variable with its sub-properties, names don't collide with
// Tailwind's own sizes or with colour tokens, and the base rules carry what a variable can't.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { buildThemeFiles } from './themeCss';
import {
  textRoleBaseRules,
  textRoleVariables,
  webRolesWithoutUtility,
  webTextRoleClass,
  webTextRoles,
  webTextRolesCss,
} from './typeRolesCss';
import { tailwindTextScale, typeRoles, type TypeRoleName } from './typography';

const repo = resolve(import.meta.dir, '../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const webTheme = buildThemeFiles()['apps/web/styles/theme.generated.css'];

/** The body of the first `@theme { ... }` block after the text roles comment. */
function roleThemeBlock(css: string): string {
  const start = css.indexOf('@theme {', css.indexOf('/* Text roles (typeRoles web numbers'));
  return css.slice(start, css.indexOf('}', start));
}

describe('text role utilities', () => {
  test('every role but button gets a utility, in typeRoles order', () => {
    expect(webTextRoles).toEqual(
      (Object.keys(typeRoles) as TypeRoleName[]).filter((r) => r !== 'button'),
    );
    expect(webRolesWithoutUtility).toEqual(['button']);
  });

  test('the classes the brief names exist', () => {
    expect(webTextRoles.map(webTextRoleClass)).toEqual([
      'text-display',
      'text-page-title',
      'text-section-title',
      'text-card-title',
      'text-body',
      'text-body-strong',
      'text-reading',
      'text-label',
      'text-caption',
      'text-overline',
      'text-value',
      'text-code',
    ]);
  });

  test('each role is in @theme with size, line height, weight and tracking from typeRoles', () => {
    const block = roleThemeBlock(webTheme);
    for (const role of webTextRoles) {
      const spec = typeRoles[role].web;
      const vars = Object.fromEntries(textRoleVariables(role, spec));
      const name = `--${webTextRoleClass(role)}`;
      expect(vars[name]).toBe(`${(spec.fontSize as number) / 16}rem`);
      expect(vars[`${name}--line-height`]).toBe(`calc(${spec.lineHeight} / ${spec.fontSize})`);
      expect(vars[`${name}--font-weight`]).toBe(String(spec.fontWeight));
      if ('letterSpacing' in spec) expect(vars[`${name}--letter-spacing`]).toBe(spec.letterSpacing);
      for (const [key, value] of Object.entries(vars)) expect(block).toContain(`  ${key}: ${value};`);
    }
  });

  test('line heights are whole pixels (no multipliers that round differently per browser)', () => {
    for (const role of webTextRoles) {
      expect(Number.isInteger(typeRoles[role].web.lineHeight)).toBe(true);
    }
  });

  test('the roles left :root (only the button role stays there as plain variables)', () => {
    const root = webTheme.slice(webTheme.indexOf(':root {'), webTheme.indexOf('.dark {'));
    for (const role of webTextRoles) expect(root).not.toContain(`--${webTextRoleClass(role)}:`);
    expect(root).toContain('--text-button: 0.875rem;');
  });

  test("no role name is one of Tailwind's sizes, so text-sm, text-base... are unchanged", () => {
    const tailwindNames = new Set([...Object.keys(tailwindTextScale), '5xl', '6xl', '7xl', '8xl', '9xl']);
    for (const role of webTextRoles) {
      expect(tailwindNames.has(webTextRoleClass(role).slice('text-'.length))).toBe(false);
    }
  });

  test('no role name is a colour token (text-<x> would be ambiguous)', () => {
    const css = [
      read('apps/web/styles/globals.css'),
      read('apps/web/styles/generated-palette.css'),
      webTheme,
    ].join('\n');
    const colours = new Set([...css.matchAll(/--color-([\w-]+):/g)].map((m) => m[1]));
    for (const role of webTextRoles) {
      expect(colours.has(webTextRoleClass(role).slice('text-'.length))).toBe(false);
    }
  });

  test('base rules: balanced headings, pretty paragraphs, caps overline, tabular values, mono code', () => {
    const rules = Object.fromEntries(textRoleBaseRules().map(([sel, decls]) => [sel, decls.join(' ')]));
    const find = (needle: string) => Object.entries(rules).find(([sel]) => sel.includes(needle));
    expect(find('.text-page-title')?.[1]).toBe('text-wrap-style: balance;');
    expect(find('h1')?.[0]).toContain('h2');
    expect(find('.text-reading')?.[1]).toBe('text-wrap-style: pretty;');
    expect(find('.text-overline')?.[1]).toBe('text-transform: uppercase;');
    expect(find('.text-value')?.[1]).toBe('font-variant-numeric: tabular-nums;');
    expect(find('.text-value')?.[0]).toContain('.text-code');
    const mono = Object.entries(rules).find(([sel, decls]) => sel === '.text-code' && decls.includes('font-mono'));
    expect(mono?.[1]).toContain('font-feature-settings: "zero";');
  });

  test('the longhand text-wrap-style is used, never the shorthand (keeps an inherited nowrap)', () => {
    expect(webTextRolesCss()).not.toMatch(/\btext-wrap:/);
  });

  test('the web theme file carries the section once', () => {
    expect(webTheme.split('/* Text roles (typeRoles web numbers').length).toBe(2);
    expect(read('apps/web/styles/theme.generated.css')).toBe(webTheme);
  });
});

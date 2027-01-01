// The generated CSS files are current, the generated colour variables are the shared theme
// (semantic.ts through webTheme.ts), and the apps read the generated files instead of copies.
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { darkTheme, lightTheme } from './semantic';
import { buildThemeFiles } from './themeCss';
import { DOCS_THEME_VARS, WEB_THEME_VARS, docsTheme, hexToHslTriplet, webTheme } from './webTheme';

const repo = resolve(import.meta.dir, '../../../..');
const shared = resolve(import.meta.dir, '../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
// The variables main wrote by hand (taken from main a8003ae6), to check none went missing.
const fixture = JSON.parse(readFileSync(join(import.meta.dir, '__fixtures__/legacy-css.main.json'), 'utf8'));

describe('generated theme CSS', () => {
  const files = buildThemeFiles();

  test('writes the expected files (theme, palette, fonts)', () => {
    expect(Object.keys(files).sort()).toEqual([
      'apps/docs/app/fonts.generated.css',
      'apps/docs/app/theme.generated.css',
      'apps/research/styles/fonts.generated.css',
      'apps/research/styles/generated-palette.css',
      'apps/research/styles/theme.generated.css',
      'apps/site/styles/fonts.generated.css',
      'apps/site/styles/generated-palette.css',
      'apps/site/styles/theme.generated.css',
      'apps/web/styles/fonts.generated.css',
      'apps/web/styles/generated-palette.css',
      'apps/web/styles/print.generated.css',
      'apps/web/styles/theme.generated.css',
    ]);
  });

  test('the committed files are current (generator run into a temp dir)', () => {
    const out = mkdtempSync(join(tmpdir(), 'theme-css-'));
    const run = Bun.spawnSync([process.execPath, 'scripts/generate-theme-css.ts', '--out-dir', out], {
      cwd: shared,
    });
    expect(run.exitCode).toBe(0);
    const stale = Object.keys(files).filter(
      (path) => readFileSync(join(out, path), 'utf8') !== read(path),
    );
    if (stale.length) {
      console.error(`Out of date: ${stale.join(', ')}. Run: pnpm --filter @firstline/shared generate:css`);
    }
    expect(stale).toEqual([]);
  });

  test('the site gets the same palette file as the web app', () => {
    expect(read('apps/site/styles/generated-palette.css')).toBe(
      read('apps/web/styles/generated-palette.css'),
    );
  });

  test('the palette no longer redefines Tailwind white and black (T6)', () => {
    expect(files['apps/web/styles/generated-palette.css']).not.toMatch(/--color-(white|black):/);
  });
});

describe('generated colour variables are the shared theme', () => {
  const modes = [['light', lightTheme], ['dark', darkTheme]] as const;

  test('every web variable is its semantic colour as an HSL triplet', () => {
    for (const [mode, theme] of modes) {
      for (const [name, key] of Object.entries(WEB_THEME_VARS)) {
        const value = webTheme[mode][name as keyof typeof WEB_THEME_VARS];
        expect([mode, name, value]).toEqual([mode, name, hexToHslTriplet(theme[key])]);
      }
    }
  });

  test('web keeps every variable main had, minus the dead chart-* and sidebar-* (T11)', () => {
    for (const mode of ['light', 'dark'] as const) {
      const dead = /^(chart-|sidebar-)/;
      const missing = Object.keys(fixture.web[mode]).filter((k) => !dead.test(k) && !(k in webTheme[mode]));
      expect(missing).toEqual([]);
    }
  });

  test('web :root and .dark are written from webTheme; .dark keeps color-scheme: dark', () => {
    const css = buildThemeFiles()['apps/web/styles/theme.generated.css'];
    const dark = css.slice(css.indexOf('  .dark {'));
    expect(dark).toMatch(/color-scheme:\s*dark;/);
    expect(css).toContain(`--background: ${webTheme.light.background};`);
    expect(dark).toContain(`--background: ${webTheme.dark.background};`);
    expect(css).not.toMatch(/--(chart|sidebar)-/);
  });

  test('the site :root and .dark carry the same colour values as the web app', () => {
    const css = buildThemeFiles()['apps/site/styles/theme.generated.css'];
    const dark = css.slice(css.indexOf('  .dark {'));
    for (const [name, value] of Object.entries(webTheme.light)) expect(css).toContain(`--${name}: ${value};`);
    for (const [name, value] of Object.entries(webTheme.dark)) expect(dark).toContain(`--${name}: ${value};`);
  });

  test('docs --color-fd-* values come from the shared theme (light, dark, dark sidebar)', () => {
    for (const [mode, theme] of modes) {
      for (const [name, key] of Object.entries(DOCS_THEME_VARS)) {
        expect(docsTheme[mode][name as keyof typeof DOCS_THEME_VARS]).toBe(theme[key].toLowerCase());
      }
    }
    const css = buildThemeFiles()['apps/docs/app/theme.generated.css'];
    const sidebar = css.slice(css.indexOf('.dark #nd-sidebar {'));
    expect(sidebar).toContain(`--color-fd-muted: ${docsTheme.dark.muted};`);
    // Every docs colour main had is still written.
    expect(Object.keys(fixture.docs.light).filter((k) => !(k in docsTheme.light))).toEqual([]);
  });
});

describe('apps read the generated files instead of copies', () => {
  const themeKeys = new Set([
    ...Object.keys(webTheme.light),
    ...Object.keys(webTheme.dark),
    ...Object.keys(fixture.web.dark),
  ]);
  const ownThemeVars = (css: string) => [
    ...new Set([...css.matchAll(/^\s*--([\w-]+):/gm)].map((m) => m[1]).filter((k) => themeKeys.has(k))),
  ];

  test('web globals.css imports theme.generated.css and declares no theme colours itself', () => {
    const css = read('apps/web/styles/globals.css');
    expect(css).toContain("@import './theme.generated.css';");
    expect(css).toContain("@import './generated-palette.css';");
    // The role-* and brand-* classes that set --primary / --accent are gone (T7, Q12).
    expect(ownThemeVars(css)).toEqual([]);
  });

  test('site globals.css imports the generated palette and theme, and declares no theme colours', () => {
    const css = read('apps/site/styles/globals.css');
    expect(css).toContain("@import './generated-palette.css';");
    expect(css).toContain("@import './theme.generated.css';");
    expect(ownThemeVars(css)).toEqual([]);
  });

  test('research globals.css imports the generated palette and theme, and declares no theme colours', () => {
    const css = read('apps/research/styles/globals.css');
    expect(css).toContain("@import './generated-palette.css';");
    expect(css).toContain("@import './theme.generated.css';");
    expect(ownThemeVars(css)).toEqual([]);
  });

  test('docs global.css imports theme.generated.css and declares no --color-fd-* itself', () => {
    const css = read('apps/docs/app/global.css');
    expect(css).toContain("@import './theme.generated.css';");
    expect(css).not.toMatch(/^\s*--color-fd-[\w-]+:/m);
  });
});

// The generated CSS files are current, and the generated variables are the values main had
// written by hand (fixture __fixtures__/legacy-css.main.json, taken from main a8003ae6).
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { legacyDocs, legacyWeb } from './semantic';
import { buildThemeFiles } from './themeCss';

const repo = resolve(import.meta.dir, '../../../..');
const shared = resolve(import.meta.dir, '../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const fixture = JSON.parse(readFileSync(join(import.meta.dir, '__fixtures__/legacy-css.main.json'), 'utf8'));

describe('generated theme CSS', () => {
  const files = buildThemeFiles();

  test('writes the expected files (theme, palette, fonts)', () => {
    expect(Object.keys(files).sort()).toEqual([
      'apps/docs/app/fonts.generated.css',
      'apps/docs/app/theme.generated.css',
      'apps/site/styles/fonts.generated.css',
      'apps/site/styles/generated-palette.css',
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
});

describe('generated values equal what main wrote by hand', () => {
  // Variables added after main, each by a later phase (none of them is read by an old class).
  const addedSinceMain = ['warning-text', 'success-text', 'border-strong'];
  const withoutAdded = (set: Record<string, string>) =>
    Object.fromEntries(Object.entries(set).filter(([key]) => !addedSinceMain.includes(key)));

  test('web :root and .dark variables', () => {
    expect(withoutAdded({ ...legacyWeb.light })).toEqual(fixture.web.light);
    expect(withoutAdded({ ...legacyWeb.dark })).toEqual(fixture.web.dark);
  });

  test('the only web variables added since main are the listed ones', () => {
    for (const mode of ['light', 'dark'] as const) {
      const added = Object.keys(legacyWeb[mode]).filter((key) => !(key in fixture.web[mode]));
      expect(added).toEqual(addedSinceMain);
    }
  });

  test('web .dark keeps color-scheme: dark', () => {
    const css = buildThemeFiles()['apps/web/styles/theme.generated.css'];
    const dark = css.slice(css.indexOf('  .dark {'));
    expect(dark).toMatch(/color-scheme:\s*dark;/);
  });

  test('docs --color-fd-* values (light, dark, dark sidebar)', () => {
    expect({ ...legacyDocs.light }).toEqual(fixture.docs.light);
    expect({ ...legacyDocs.dark }).toEqual(fixture.docs.dark);
    expect({ ...legacyDocs.darkSidebar }).toEqual(fixture.docs.darkSidebar);
  });
});

describe('apps read the generated files instead of copies', () => {
  test('web globals.css imports theme.generated.css and declares no theme colours itself', () => {
    const css = read('apps/web/styles/globals.css');
    expect(css).toContain("@import './theme.generated.css';");
    expect(css).toContain("@import './generated-palette.css';");
    // Only the (dead, Q12) role and brand classes still set --primary / --accent.
    const own = [...css.matchAll(/^\s*--([\w-]+):/gm)].map((m) => m[1]);
    const themeKeys = new Set([...Object.keys(legacyWeb.light), ...Object.keys(legacyWeb.dark)]);
    expect([...new Set(own.filter((k) => themeKeys.has(k)))].sort()).toEqual(['accent', 'primary']);
  });

  test('docs global.css imports theme.generated.css and declares no --color-fd-* itself', () => {
    const css = read('apps/docs/app/global.css');
    expect(css).toContain("@import './theme.generated.css';");
    expect(css).not.toMatch(/^\s*--color-fd-[\w-]+:/m);
  });

  test('site globals.css imports the generated palette', () => {
    expect(read('apps/site/styles/globals.css')).toContain("@import './generated-palette.css';");
  });
});

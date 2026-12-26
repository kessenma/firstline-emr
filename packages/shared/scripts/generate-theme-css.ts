/**
 * Writes every CSS file generated from @firstline/shared/theme (list in src/theme/themeCss.ts):
 * the palette for web and site, the web theme variables and the docs colours.
 *
 * Run: pnpm --filter @firstline/shared generate:css
 *      (or `bun scripts/generate-theme-css.ts --out-dir <dir>` to write the same files under
 *      another folder, which the "generated files are current" test does)
 * Turbo caches this — only re-runs when packages/shared/src/theme/** changes.
 */

import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { buildThemeFiles } from '../src/theme/themeCss';

const here = dirname(fileURLToPath(import.meta.url));
const outFlag = process.argv.indexOf('--out-dir');
const root = outFlag > 0 ? resolve(process.argv[outFlag + 1]) : resolve(here, '../../..');

for (const [path, css] of Object.entries(buildThemeFiles())) {
  const target = resolve(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, css, 'utf-8');
  console.log(`Generated ${target}`);
}

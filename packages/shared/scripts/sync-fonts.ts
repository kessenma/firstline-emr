/**
 * Copies the shared font files into each app (plan D2, Phase 2).
 *
 *   pnpm --filter @firstline/shared sync:fonts           copy role files, delete strays
 *   pnpm --filter @firstline/shared sync:fonts --check   only report; exit 1 if anything differs
 *
 * Roles and target folders: packages/shared/assets/fonts/font-roles.json. Each app's folder
 * gets its roles' font files and licence texts; font files there that no role names are
 * deleted (only font files and `*.LICENSE.txt`, only in those folders). Nothing else is
 * written for the web apps: their app/fonts/index.ts names the files for next/font/local,
 * and src/theme/fontSync.test.ts checks the copies, the strays and those index.ts files.
 *
 * TODO(Phase 6, phone fonts): add the static Inter / Geist Mono instances to apps/mobile
 * (iOS Resources group + UIAppFonts, Android assets/fonts) and write fonts.generated.ts with
 * the PostScript names read from the files.
 */

import { copyFileSync, mkdirSync, unlinkSync } from 'fs';
import { dirname, relative } from 'path';
import { planFontSync, repoRoot } from './fontSync';

const check = process.argv.includes('--check');
const plan = planFontSync();

for (const c of plan.copy) {
  console.log(`${check ? 'would copy' : 'copy'}   ${c.file} -> ${relative(repoRoot, c.to)}`);
  if (!check) {
    mkdirSync(dirname(c.to), { recursive: true });
    copyFileSync(c.from, c.to);
  }
}
for (const r of plan.remove) {
  console.log(`${check ? 'would delete' : 'delete'} ${relative(repoRoot, r.path)}`);
  if (!check) unlinkSync(r.path);
}

if (plan.copy.length === 0 && plan.remove.length === 0) {
  console.log('Fonts in sync.');
} else if (check) {
  console.log('Fonts out of sync: run pnpm --filter @firstline/shared sync:fonts');
  process.exit(1);
}

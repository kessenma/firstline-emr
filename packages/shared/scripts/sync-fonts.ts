/**
 * Copies the shared font files into each app (plan D2, Phases 2 and 6).
 *
 *   pnpm --filter @firstline/shared sync:fonts           copy role files, delete strays
 *   pnpm --filter @firstline/shared sync:fonts --check   only report; exit 1 if anything differs
 *
 * Roles and target folders: packages/shared/assets/fonts/font-roles.json.
 *
 * Web apps (Phase 2): each app's folder gets its roles' font files and licence texts; font
 * files there that no role names are deleted (only font files and `*.LICENSE.txt`, only in
 * those folders). Their app/fonts/index.ts names the files for next/font/local, and
 * src/theme/fontSync.test.ts checks the copies, the strays and those index.ts files.
 *
 * Phone (Phase 6, scripts/nativeFontSync.ts): the static Inter / Geist Mono files go to the
 * iOS and Android font folders (strays there deleted), the Xcode project lists them in a
 * `Fonts` group and the app target's Resources phase, both Info plists get `UIAppFonts`, and
 * src/theme/fonts.generated.ts gets the PostScript names read from the files.
 * src/theme/nativeFontSync.test.ts checks all of it.
 */

import { copyFileSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { dirname, join, relative } from 'path';
import { planFontSync, repoRoot } from './fontSync';
import { planNativeFontSync } from './nativeFontSync';

const check = process.argv.includes('--check');
const plan = planFontSync();
const phone = planNativeFontSync();

const copies = [...plan.copy, ...phone.copy];
const removals = [...plan.remove, ...phone.remove];

for (const c of copies) {
  console.log(`${check ? 'would copy' : 'copy'}   ${c.file} -> ${relative(repoRoot, c.to)}`);
  if (!check) {
    mkdirSync(dirname(c.to), { recursive: true });
    copyFileSync(c.from, c.to);
  }
}
for (const r of removals) {
  console.log(`${check ? 'would delete' : 'delete'} ${relative(repoRoot, r.path)}`);
  if (!check) unlinkSync(r.path);
}
for (const w of phone.write) {
  console.log(`${check ? 'would write' : 'write'}  ${w.path}`);
  if (!check) writeFileSync(join(repoRoot, w.path), w.content);
}

if (copies.length === 0 && removals.length === 0 && phone.write.length === 0) {
  console.log('Fonts in sync.');
} else if (check) {
  console.log('Fonts out of sync: run pnpm --filter @firstline/shared sync:fonts');
  process.exit(1);
}

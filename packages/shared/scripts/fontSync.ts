/**
 * What sync-fonts.ts has to do so every app folder holds exactly its roles' files.
 *
 * planFontSync() compares by content hash: `copy` lists files missing or different in an
 * app folder, `remove` lists font files (and licence texts named like ours) that no role
 * gives that app. Only the folders in font-roles.json `appFolders` are looked at, and only
 * files with a font extension or the `.LICENSE.txt` suffix are ever removed (README.md and
 * index.ts stay). Used by sync-fonts.ts and src/theme/fontSync.test.ts.
 */

import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, extname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { filesForApp, fontRoles, type FontApp } from '../src/theme/fontRoles';

const here = dirname(fileURLToPath(import.meta.url));

/** Repository root. */
export const repoRoot = resolve(here, '../../..');

/** packages/shared/assets/fonts */
export const fontAssetsDir = resolve(here, '../assets/fonts');

const FONT_EXTS = new Set(['.woff2', '.woff', '.ttf', '.otf', '.eot']);

/** A file the sync manages (and may delete when no role names it). */
export function isManagedFontFile(name: string): boolean {
  return FONT_EXTS.has(extname(name).toLowerCase()) || name.endsWith('.LICENSE.txt');
}

export function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export interface FontSyncPlan {
  copy: { app: FontApp; file: string; from: string; to: string }[];
  remove: { app: FontApp; file: string; path: string }[];
}

export function planFontSync(root: string = repoRoot): FontSyncPlan {
  const plan: FontSyncPlan = { copy: [], remove: [] };
  for (const [app, folder] of Object.entries(fontRoles.appFolders) as [FontApp, string][]) {
    const dir = join(root, folder);
    const wanted = new Set(filesForApp(app));
    for (const file of wanted) {
      const from = join(fontAssetsDir, file);
      const to = join(dir, file);
      if (!existsSync(to) || sha256(from) !== sha256(to)) plan.copy.push({ app, file, from, to });
    }
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (isManagedFontFile(file) && !wanted.has(file)) {
        plan.remove.push({ app, file, path: join(dir, file) });
      }
    }
  }
  return plan;
}

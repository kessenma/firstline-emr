// Copies the installer into public/ so the static export serves it at
// https://firstline.care/install.sh. scripts/install/install.sh is the only
// copy in git; public/install.sh and its checksum are generated (gitignored).
//
// Runs before `next dev` and `next build` (see package.json). Fails the build
// when the script is missing, so the site never ships without it.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const siteDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(siteDir, '..', '..', 'scripts', 'install', 'install.sh');
const target = join(siteDir, 'public', 'install.sh');

if (!existsSync(source)) {
  console.error(`copy-installer: ${source} not found. In Docker, copy scripts/install into the build stage.`);
  process.exit(1);
}

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);

const sha256 = createHash('sha256').update(readFileSync(target)).digest('hex');
// Same format as `sha256sum install.sh`, so `sha256sum -c install.sh.sha256` works.
writeFileSync(`${target}.sha256`, `${sha256}  install.sh\n`);

console.log(`copy-installer: public/install.sh (sha256 ${sha256.slice(0, 12)}…)`);

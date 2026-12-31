// Text textures for the lo-fi drafts (art/drafts/lofi.py, scenes two-glasses and two-printers).
// Blender can't shape Arabic, so the text is drawn here as PNGs and shown on planes.
//
//   SHARP_DIR=~/.cache/firstline-art node art/drafts/textures.mjs
//
// Writes art/.renders/textures/*.png. Needs sharp, as art/encode.mjs does.

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const sharpDir = (process.env.SHARP_DIR ?? join(os.homedir(), '.cache/firstline-art')).replace(/^~/, os.homedir());
const sharp = createRequire(join(resolve(sharpDir), 'node_modules', 'noop.js'))('sharp');
const out = join(here, '..', '.renders', 'textures');
mkdirSync(out, { recursive: true });

// Fonts: Geeza Pro ships with macOS and shapes Arabic; Helvetica Neue for English.
const AR = "'Geeza Pro', 'Noto Sans Arabic', sans-serif";
const EN = "'Helvetica Neue', 'Inter', sans-serif";
const INK = '#204f4f';

const svg = (w, h, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);

const textures = {
  // The face of an Arabic intake form: title, age, complaint. Right-aligned (RTL).
  'form-ar': svg(
    900,
    1200,
    `
    <rect x="70" y="80" width="420" height="70" rx="35" fill="#4db4ad"/>
    <text x="820" y="135" text-anchor="end" font-family="${AR}" font-size="58" font-weight="bold" fill="${INK}">استمارة</text>
    <text x="820" y="300" text-anchor="end" font-family="${AR}" font-size="46" fill="#5b6b70">العمر</text>
    <rect x="80" y="330" width="740" height="110" rx="26" fill="#d5f2ee"/>
    <text x="790" y="405" text-anchor="end" font-family="${AR}" font-size="54" fill="${INK}">٥٤</text>
    <text x="820" y="550" text-anchor="end" font-family="${AR}" font-size="46" fill="#5b6b70">الشكوى</text>
    <rect x="80" y="580" width="740" height="250" rx="26" fill="#d5f2ee"/>
    <text x="790" y="665" text-anchor="end" font-family="${AR}" font-size="54" fill="${INK}">ألم في الصدر</text>
    <text x="790" y="760" text-anchor="end" font-family="${AR}" font-size="54" fill="${INK}">مع تعرق</text>
    <rect x="80" y="960" width="340" height="110" rx="55" fill="#359d98"/>
  `,
  ),
  // What each lens of the glasses "reads".
  'lens-ar': svg(
    600,
    260,
    `<text x="300" y="165" text-anchor="middle" font-family="${AR}" font-size="96" font-weight="bold" fill="${INK}">ألم في الصدر</text>`,
  ),
  'lens-en': svg(
    600,
    260,
    `<text x="300" y="160" text-anchor="middle" font-family="${EN}" font-size="92" font-weight="bold" fill="${INK}">chest pain</text>`,
  ),
  // The printed result: a heart and the specialty.
  'paper-cardiology': svg(
    600,
    700,
    `
    <rect width="600" height="700" fill="#fbfaf7"/>
    <path transform="translate(300 260) scale(7)" fill="#ea7f83"
      d="M0 12 C-14 2 -18 -6 -12 -12 C-7 -17 -2 -14 0 -10 C2 -14 7 -17 12 -12 C18 -6 14 2 0 12 Z"/>
    <text x="300" y="520" text-anchor="middle" font-family="${EN}" font-size="76" font-weight="bold" fill="${INK}">Cardiology</text>
  `,
  ),
};

for (const [name, buf] of Object.entries(textures)) {
  await sharp(buf, { density: 72 }).png().toFile(join(out, `${name}.png`));
  console.log(`textures/${name}.png`);
}

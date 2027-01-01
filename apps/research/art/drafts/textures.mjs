// Textures for the lo-fi drafts: text for art/drafts/lofi.py (two-glasses, two-printers) and the
// lens circuit for art/drafts/lofi3.py.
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

// A faint circuit pattern inside the AI magnifying glass's lens (art/drafts/lofi3.py, variant c):
// traces with right-angle bends and round pads, clipped to a circle. One per model colour.
function circuit(color) {
  const traces = [
    'M60 300 H200 L250 250 H360',
    'M90 380 H230 L290 320 H420 L470 270',
    'M300 60 V170 L350 220 V300',
    'M220 90 V190 L180 230 H110',
    'M520 250 H420 L380 290 V400 L330 450 H250',
    'M400 120 L450 170 V230',
    'M150 470 L210 410 H280',
    'M470 420 L420 470 V530',
  ];
  const pads = [
    [360, 250], [470, 270], [350, 300], [110, 230], [250, 450], [450, 230], [280, 410], [420, 530],
    [60, 300], [90, 380], [300, 60], [220, 90], [520, 250], [400, 120], [150, 470], [470, 420],
  ];
  return svg(
    600,
    600,
    `<defs><clipPath id="c"><circle cx="300" cy="300" r="290"/></clipPath></defs>
    <g clip-path="url(#c)" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" opacity="0.85">
      ${traces.map((d) => `<path d="${d}"/>`).join('')}
      ${pads.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="${color}" stroke="none"/>`).join('')}
      <rect x="250" y="250" width="100" height="100" rx="12" fill="${color}" stroke="none"/>
    </g>`,
  );
}
textures['lens-circuit-teal'] = circuit('#236261');
textures['lens-circuit-coral'] = circuit('#a92c31');

for (const [name, buf] of Object.entries(textures)) {
  await sharp(buf, { density: 72 }).png().toFile(join(out, `${name}.png`));
  console.log(`textures/${name}.png`);
}

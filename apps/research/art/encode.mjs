// Turns the PNG renders in art/.renders/ into the AVIF and WebP files the site ships
// (public/images/<name>-<width>.avif|webp), each under the size budget in README.md.
//
//   node art/encode.mjs                      # every PNG in art/.renders/
//   node art/encode.mjs hero-clay            # one scene
//
// Needs sharp, which is not a dependency of the site (it would add a native binary to the
// Docker build). Install it once somewhere else and point SHARP_DIR at that folder:
//   npm i --prefix ~/.cache/firstline-art sharp@0.34.5
//   SHARP_DIR=~/.cache/firstline-art node art/encode.mjs

import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const sharpDir = (process.env.SHARP_DIR ?? join(os.homedir(), '.cache/firstline-art')).replace(/^~/, os.homedir());
const require = createRequire(join(resolve(sharpDir), 'node_modules', 'noop.js'));
const sharp = require('sharp');

const renders = join(here, '.renders');
const outDir = join(here, '..', 'public', 'images');

// Size budget per file, in bytes (README.md, "Size budget").
const WIDTHS = [
  { width: 800, budget: 60_000 },
  { width: 1600, budget: 120_000 },
];

// Clean up the alpha channel of a transparent render before encoding:
// - fade it out over the last few percent of each edge, so a soft shadow that runs off the
//   frame doesn't end in a hard line on the page;
// - pull near-zero alpha down to zero (the faint noise a shadow catcher leaves everywhere), which AVIF
//   would otherwise turn into visible rectangles on a light background.
const EDGE_FADE = 0.07; // share of width/height
const ALPHA_FLOOR = 8; // of 255

async function cleanAlpha(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const fx = W * EDGE_FADE;
  const fy = H * EDGE_FADE;
  const smooth = (t) => (t >= 1 ? 1 : t * t * (3 - 2 * t));
  for (let y = 0; y < H; y++) {
    const ky = smooth(Math.min(y, H - 1 - y) / fy);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4 + 3;
      const a = data[i] * ky * smooth(Math.min(x, W - 1 - x) / fx);
      // a ramp, not a cut: alpha at the floor becomes 0 and 255 stays 255
      data[i] = Math.round(Math.max(0, ((a - ALPHA_FLOOR) * 255) / (255 - ALPHA_FLOOR)));
    }
  }
  return sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
}

async function fit(input, width, format, budget) {
  // Lower the quality in steps until the file fits the budget.
  for (let q = format === 'avif' ? 65 : 80; q >= 25; q -= 5) {
    const img = sharp(input).resize({ width });
    const buf =
      format === 'avif'
        ? await img.avif({ quality: q, effort: 6, chromaSubsampling: '4:2:0' }).toBuffer()
        : await img.webp({ quality: q, alphaQuality: 80, effort: 6, smartSubsample: true }).toBuffer();
    if (buf.length <= budget) return { buf, q };
  }
  throw new Error(`${input} at ${width}px does not fit ${budget} bytes as ${format}`);
}

const only = process.argv.slice(2);
const names = readdirSync(renders)
  .filter((f) => f.endsWith('.png'))
  .map((f) => f.slice(0, -4))
  .filter((n) => only.length === 0 || only.includes(n));

mkdirSync(outDir, { recursive: true });
for (const name of names) {
  const file = join(renders, `${name}.png`);
  const meta = await sharp(file).metadata();
  const input = meta.hasAlpha ? await cleanAlpha(file) : file;
  for (const { width, budget } of WIDTHS) {
    if (meta.width < width) throw new Error(`${name}.png is ${meta.width}px wide; render it at ${width}px or more`);
    for (const format of ['avif', 'webp']) {
      const { buf, q } = await fit(input, width, format, budget);
      const out = join(outDir, `${name}-${width}.${format}`);
      writeFileSync(out, buf);
      const height = Math.round((meta.height * width) / meta.width);
      console.log(`${name}-${width}.${format}  ${width}x${height}  q${q}  ${(statSync(out).size / 1024).toFixed(1)} KB`);
    }
  }
}

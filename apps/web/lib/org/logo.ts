// apps/web/lib/org/logo.ts
//
// Logo upload: one square image (a 1024 x 1024 PNG is suggested). sharp
// decodes it (so anything that isn't really an image is refused), drops its
// metadata, pads it to a square and makes fixed PNG sizes. Files live in
// object storage under branding/{hash}/ (plan D10).

import crypto from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { LOGO_SIZES, rgbToHex, rgbToHsl } from "@firstline/shared/org";
import { storageService } from "@/lib/storage";
import type { OrgLogoKeys } from "@/db/schema";

export const MAX_LOGO_BYTES = 5 * 1024 * 1024;
export const MIN_LOGO_SIDE = 256;
export const ACCEPTED_FORMATS = ["png", "jpeg", "webp"] as const;
/** Generated sizes are small PNGs; anything bigger in storage is not ours. */
export const MAX_SERVED_BYTES = 2 * 1024 * 1024;

export class LogoError extends Error {}

export interface ProcessedLogo {
  hash: string;
  original: Buffer;
  sizes: Record<(typeof LOGO_SIZES)[number], Buffer>;
  width: number;
  height: number;
  /** True when the upload wasn't square and was padded. */
  padded: boolean;
  suggestedColors: string[];
}

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

export async function processLogo(input: Buffer): Promise<ProcessedLogo> {
  if (input.length > MAX_LOGO_BYTES) throw new LogoError("The file is bigger than 5 MB.");
  let meta: Metadata;
  try {
    // limitInputPixels guards against decompression bombs (a tiny file that
    // expands to gigabytes of pixels).
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw new LogoError("That file isn't an image we can read. Use a PNG, JPEG or WebP.");
  }
  if (meta.format === "svg") {
    throw new LogoError("SVG files aren't accepted. Export your logo as a PNG (1024 x 1024 works best).");
  }
  if (!meta.format || !(ACCEPTED_FORMATS as readonly string[]).includes(meta.format)) {
    throw new LogoError("Use a PNG, JPEG or WebP image.");
  }
  // EXIF orientation swaps width and height for orientations 5-8.
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = (rotated ? meta.height : meta.width) ?? 0;
  const height = (rotated ? meta.width : meta.height) ?? 0;
  if (Math.min(width, height) < MIN_LOGO_SIDE) {
    throw new LogoError(`The image is ${width} x ${height}. Use at least ${MIN_LOGO_SIDE} x ${MIN_LOGO_SIDE} (1024 x 1024 works best).`);
  }

  const base = () => sharp(input, { limitInputPixels: 40_000_000 }).rotate();
  const side = Math.min(Math.max(width, height), 2048);
  const original = await base()
    .resize(side, side, { fit: "contain", background: TRANSPARENT, withoutEnlargement: false })
    .png()
    .toBuffer();

  const sizes = {} as ProcessedLogo["sizes"];
  for (const size of LOGO_SIZES) {
    sizes[size] = await sharp(original)
      .resize(size, size, { fit: "contain", background: TRANSPARENT })
      .png({ compressionLevel: 9 })
      .toBuffer();
  }

  return {
    hash: crypto.createHash("sha256").update(input).digest("hex").slice(0, 12),
    original,
    sizes,
    width,
    height,
    padded: width !== height,
    suggestedColors: await suggestColors(sizes[64]),
  };
}

/**
 * Up to five distinct, saturated colors from the logo, most common first.
 * Transparent, near-white, near-black and grey pixels are skipped.
 */
export async function suggestColors(png: Buffer, max = 5): Promise<string[]> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const { s, l } = rgbToHsl({ r, g, b });
    if (l > 92 || l < 8 || s < 18) continue;
    const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
    const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bucket.n++;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  }
  const colors = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .map((b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n }));
  const picked: { r: number; g: number; b: number }[] = [];
  for (const c of colors) {
    // Skip colors close to one already picked.
    if (picked.some((p) => Math.abs(p.r - c.r) + Math.abs(p.g - c.g) + Math.abs(p.b - c.b) < 60)) continue;
    picked.push(c);
    if (picked.length >= max) break;
  }
  return picked.map(rgbToHex);
}

export interface StoredLogo {
  originalKey: string;
  keys: OrgLogoKeys;
  hash: string;
}

export async function storeLogo(logo: ProcessedLogo): Promise<StoredLogo> {
  const basePath = `branding/${logo.hash}`;
  const put = (file: Buffer, fileName: string) =>
    storageService.upload({ file, fileName, contentType: "image/png", basePath });
  const original = await put(logo.original, "original.png");
  const keys: OrgLogoKeys = {};
  for (const size of LOGO_SIZES) {
    keys[`${size}`] = (await put(logo.sizes[size], `${size}.png`)).filePath;
  }
  return { originalKey: original.filePath, keys, hash: logo.hash };
}

/** Delete a logo's folder (all sizes and their thumbnails). Never throws. */
export async function deleteLogoObjects(originalKey: string | null, keys: OrgLogoKeys | null): Promise<void> {
  const any = originalKey ?? Object.values(keys ?? {})[0];
  if (!any) return;
  const prefix = any.slice(0, any.lastIndexOf("/") + 1);
  if (!prefix.includes("/branding/")) return;
  try {
    await storageService.deleteByPrefix(prefix);
  } catch (error) {
    console.error("[org] Could not delete old logo files:", error);
  }
}

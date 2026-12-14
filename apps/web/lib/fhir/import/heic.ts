// lib/fhir/import/heic.ts
//
// iPhone photos (HEIC/HEIF) from OpenEMR become JPEG patient files (Q104): patient files take
// JPEG, and browsers can't show HEIC. The import and the pull both run the import's plan step,
// which converts a document's inline HEIC before mapping it (convertHeicAttachments), so the
// rest of the import sees a JPEG.
//
//   - Decoding: libheif-js (libheif with its HEVC decoder built to WebAssembly; no native parts,
//     so it runs the same under Node and Bun on any platform). sharp's prebuilt libvips can't
//     decode HEVC-coded HEIC. Encoding: jpeg-js (plain JavaScript).
//   - One decoder per plan step (createHeicConverter), dropped afterwards: its WebAssembly memory
//     grows to the largest photo and is only given back when the instance goes.
//   - The primary image, with its stored rotation applied (libheif does it). Metadata isn't
//     carried over (no location, no camera details).
//   - A photo that can't be decoded, or is larger than MAX_HEIC_PIXELS, stays HEIC: the mapper
//     then leaves it out with its own reason (file_heic_not_converted).

import type { Attachment, DocumentReference } from "fhir/r4";
import { IMPORTED_FILE_MAX_BYTES } from "./files";

/** Extension on an attachment the plan step converted; the mapper counts it in the report. */
export const CONVERTED_FROM_URL = "urn:firstline:converted-from";

/** JPEG quality of a converted photo (jpeg-js scale, 1-100). */
export const HEIC_JPEG_QUALITY = 90;

/** Largest photo converted (pixels): 50 MP covers iPhones' 48 MP photos; memory stays bounded. */
export const MAX_HEIC_PIXELS = 50_000_000;

const HEIF_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs", "mif1", "msf1"]);
const AV1_BRANDS = new Set(["avif", "avis"]);

/**
 * Whether the bytes are a HEIC/HEIF image: an ISO-BMFF `ftyp` box whose brands name HEIF.
 * AVIF uses the same container (and `mif1`), but isn't HEIC: left out.
 */
export function isHeic(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(4, 8) !== "ftyp") return false;
  const boxSize = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  const end = Math.min(bytes.length, boxSize >= 16 ? boxSize : 16);
  const brands = [text(8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(text(at, at + 4));
  if (brands.some((b) => AV1_BRANDS.has(b))) return false;
  return brands.some((b) => HEIF_BRANDS.has(b));
}

export interface HeicConverter {
  /** The photo as a JPEG; throws when it can't be decoded or is too large. */
  toJpeg(bytes: Uint8Array): Promise<Uint8Array>;
}

/* The parts of libheif-js used here (its own typings describe only the raw module). */
interface HeifImage {
  get_width(): number;
  get_height(): number;
  display(
    target: { data: Uint8ClampedArray; width: number; height: number },
    done: (result: { data: Uint8ClampedArray } | null) => void,
  ): void;
  free(): void;
}
interface LibHeif {
  ready?: Promise<unknown>;
  HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[]; decoder: { delete(): void } };
}

/** A converter with its own decoder, loaded on first use. */
export function createHeicConverter(): HeicConverter {
  let lib: Promise<LibHeif> | null = null;
  const load = () =>
    (lib ??= import("libheif-js/libheif-wasm/libheif-bundle.js").then(async (m) => {
      const factory = ((m as { default?: unknown }).default ?? m) as () => LibHeif;
      const instance = factory();
      await instance.ready;
      return instance;
    }));

  return {
    async toJpeg(bytes) {
      if (!isHeic(bytes)) throw new Error("not a HEIC image");
      const heif = await load();
      const decoder = new heif.HeifDecoder();
      const images = decoder.decode(bytes);
      try {
        const image = images[0];
        if (!image) throw new Error("no image in the file");
        const width = image.get_width();
        const height = image.get_height();
        if (!(width > 0 && height > 0) || width * height > MAX_HEIC_PIXELS) throw new Error("image too large");
        const rgba = await new Promise<Uint8ClampedArray>((resolve, reject) =>
          image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (out) =>
            out ? resolve(out.data) : reject(new Error("could not decode the image")),
          ),
        );
        const jpegJs = await import("jpeg-js");
        const encode = jpegJs.encode ?? (jpegJs as unknown as { default: typeof jpegJs }).default.encode;
        const jpeg = encode({ data: rgba, width, height }, HEIC_JPEG_QUALITY).data;
        return new Uint8Array(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
      } finally {
        for (const image of images) image.free();
        decoder.decoder.delete();
      }
    },
  };
}

/** A file name with a HEIC/HEIF extension, renamed to .jpg. */
export function jpegName(name: string | undefined): string | undefined {
  return name?.replace(/\.(heic|heif)$/i, ".jpg");
}

/**
 * Converts every inline HEIC attachment of a document to JPEG in place (data, contentType,
 * size, title) and marks it with CONVERTED_FROM_URL. Returns how many were converted and how
 * many couldn't be (those stay as they were). Only the first bytes are decoded to recognise a
 * photo, so other documents cost next to nothing.
 */
export async function convertHeicAttachments(
  doc: DocumentReference,
  converter: HeicConverter,
): Promise<{ converted: number; failed: number }> {
  const out = { converted: 0, failed: 0 };
  for (const content of doc.content ?? []) {
    const a: Attachment | undefined = content.attachment;
    if (!a?.data) continue;
    if (!isHeic(Buffer.from(a.data.slice(0, 64), "base64"))) continue;
    const bytes = Buffer.from(a.data, "base64");
    // Too large to be a patient file whatever its type: the mapper says so.
    if (bytes.byteLength > IMPORTED_FILE_MAX_BYTES) continue;
    try {
      const jpeg = await converter.toJpeg(bytes);
      a.data = Buffer.from(jpeg).toString("base64");
      a.contentType = "image/jpeg";
      a.size = jpeg.byteLength;
      delete a.hash;
      const title = jpegName(a.title);
      if (title) a.title = title;
      a.extension = [
        ...(a.extension ?? []).filter((e) => e.url !== CONVERTED_FROM_URL),
        { url: CONVERTED_FROM_URL, valueCode: "image/heic" },
      ];
      out.converted++;
    } catch {
      out.failed++;
    }
  }
  return out;
}

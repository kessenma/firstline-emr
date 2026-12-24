// apps/web/lib/testing/fileBytes.ts
//
// Made-up file openings for tests: the first bytes of a format, written as hex
// pairs and quoted text, so a test names a file type without carrying a file.

/** Bytes from hex pairs and quoted text: bytes("ff d8 ff", "'JFIF'"). */
export function bytes(...parts: string[]): Uint8Array {
  const out: number[] = [];
  for (const part of parts) {
    if (part.startsWith("'")) {
      for (const ch of part.slice(1, -1)) out.push(ch.charCodeAt(0));
    } else {
      for (const pair of part.split(/\s+/).filter(Boolean)) out.push(parseInt(pair, 16));
    }
  }
  return new Uint8Array(out);
}

/** The opening of an ISO media file with this brand. */
export const iso = (brand: string) => bytes("00 00 00 1c", "'ftyp'", `'${brand}'`, "00 00 02 00", "'isomiso2'");
export const pad = (start: Uint8Array, length = 64) => {
  const out = new Uint8Array(Math.max(length, start.length));
  out.set(start);
  return out;
};

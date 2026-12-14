// lib/codes/bundle.ts
//
// The bundled copies in data/codes/: `#` comment lines (attribution, source, checksums), then
// `code<TAB>display`, one code per line. Pure: no database, no file system.

import type { ParsedCodeFile, ParsedConcept } from "./parse";

/**
 * Reads a bundle. `normalize` returns the stored form of a code, or null when the text is not a
 * code of this list (the line is reported in `badLines`, so a damaged file loads nothing).
 */
export function parseBundleTsv(
  text: string,
  normalize: (code: string) => string | null,
): ParsedCodeFile {
  const concepts: ParsedConcept[] = [];
  const badLines: number[] = [];
  const seen = new Set<string>();
  text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const line = raw.replace(/\s+$/, "");
      if (!line || line.startsWith("#")) return;
      const tab = line.indexOf("\t");
      const code = tab > 0 ? normalize(line.slice(0, tab)) : null;
      const display = tab > 0 ? line.slice(tab + 1).trim() : "";
      if (!code || !display) {
        if (badLines.length < 20) badLines.push(i + 1);
        return;
      }
      if (seen.has(code)) return;
      seen.add(code);
      concepts.push({ code, display });
    });
  return { format: "tsv", concepts, skippedHeaders: 0, badLines };
}

/** True when the text looks like a bundle (first data line has a tab). */
export function looksLikeBundle(text: string): boolean {
  for (const line of text.split(/\r?\n/, 50)) {
    if (!line.trim() || line.startsWith("#")) continue;
    return line.includes("\t");
  }
  return false;
}

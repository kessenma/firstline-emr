// lib/fhir/text.ts
//
// Small text helpers. Lengths are counted in Unicode code points, the way OpenEMR's utf8mb4
// columns count characters, and a cut never splits a character (an emoji or a surrogate pair).

/** Trimmed text, or undefined when missing or blank. */
export function clean(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = String(value).trim();
  return trimmed === "" ? undefined : trimmed;
}

/** Trimmed text, or null when missing or blank (for database-shaped output). */
export function cleanOrNull(value: string | null | undefined): string | null {
  return clean(value) ?? null;
}

/** Number of code points (characters) in `text`. */
export function codePointLength(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

export interface CutText {
  /** At most `max` characters. Equal to the input when it already fits. */
  head: string;
  /** What was cut off, with leading whitespace removed; "" when nothing was cut. */
  rest: string;
}

export interface CutOptions {
  /**
   * Prefer to cut at a space when one falls in the last fifth of the allowed length, so a word
   * isn't split. Default true.
   */
  wordBoundary?: boolean;
  /** Appended to `head` when something was cut, counted inside `max` (e.g. "…"). */
  ellipsis?: string;
}

/**
 * Cuts `text` to at most `max` characters and returns the rest, so nothing is lost: the caller
 * puts `rest` somewhere else (e.g. a title cut to 255 with the full text in a note).
 */
export function cutText(text: string, max: number, options: CutOptions = {}): CutText {
  if (!Number.isInteger(max) || max < 1) throw new Error("cutText: max must be a positive integer");
  const chars = Array.from(text);
  if (chars.length <= max) return { head: text, rest: "" };

  const ellipsis = options.ellipsis ?? "";
  const ellipsisLength = codePointLength(ellipsis);
  if (ellipsisLength >= max) throw new Error("cutText: ellipsis is longer than max");
  const room = max - ellipsisLength;

  let cut = room;
  if (options.wordBoundary !== false) {
    const floor = Math.floor(room * 0.8);
    for (let i = room; i > floor; i--) {
      if (/\s/.test(chars[i] ?? "")) {
        cut = i;
        break;
      }
    }
  }
  const head = chars.slice(0, cut).join("").trimEnd() + ellipsis;
  const rest = chars.slice(cut).join("").trimStart();
  return { head, rest };
}

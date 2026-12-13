// apps/mobile/src/utils/textScale.ts
// Limits for the system text size on text that would otherwise break or crowd the screen at the
// largest accessibility sizes (an iPhone SE is 375 pt wide). Pure; tested in
// __tests__/textScale.test.ts. Used as `maxFontSizeMultiplier` on <Text> / <TextInput>.

/**
 * Largest text scale for fixed chrome that stays on screen above scrolling content (chart
 * header and tabs, the patient list's header). Uncapped, the accessibility sizes made it fill
 * most of an iPhone SE screen; at 2x it still grows to about Accessibility Medium and wraps.
 */
export const CHROME_MAX_FONT_SCALE = 2;

/**
 * Width of one character of a bold heading, as a share of its font size. Inter Bold averages
 * about 0.6 em per letter; the extra margin covers wide letters (m, w) and rounding.
 */
const BOLD_EM_PER_CHAR = 0.66;

/** The longest whitespace-separated word of a text. */
export function longestWord(text: string): string {
  return text
    .split(/\s+/)
    .reduce((longest, w) => (w.length > longest.length ? w : longest), '');
}

/**
 * The largest text scale at which the longest word of `text` still fits on one line of
 * `width` points at `fontSize`, so headings wrap between words instead of mid-word
 * ("Demograp / hics"). Never below 1 (the app's own size), never above `cap`.
 */
export function wordFitFontScale(
  text: string,
  fontSize: number,
  width: number,
  cap: number = Number.POSITIVE_INFINITY,
): number {
  const word = longestWord(text);
  if (!word || fontSize <= 0 || width <= 0) return Math.max(1, Math.min(cap, 1));
  const fit = width / (word.length * fontSize * BOLD_EM_PER_CHAR);
  const scale = Math.floor(fit * 100) / 100;
  return Math.max(1, Math.min(cap, scale));
}

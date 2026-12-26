// apps/mobile/src/utils/textScale.ts
// Limits for the system text size on text that would otherwise break or crowd the screen at the
// largest accessibility sizes (an iPhone SE is 375 pt wide). Pure; tested in
// __tests__/textScale.test.ts. Used as `maxFontSizeMultiplier` on <Text> / <TextInput>.

/**
 * Largest text scale for fixed chrome that stays on screen above scrolling content (chart
 * header and tabs, the patient list's header). 1.35 is iOS's largest standard size (Extra
 * Extra Extra Large): chrome follows the standard sizes and stops there, content below keeps
 * growing. At 2x the chart's stacked chrome left about one line of messages at Accessibility
 * Large and 15 % of the screen at the largest size (audit M1, plan Q10).
 */
export const CHROME_MAX_FONT_SCALE = 1.35;

/**
 * From this text scale on, side-by-side layouts (a label next to its value, badges next to a
 * name) stack instead. iOS reports 1.35 for the largest standard size and about 1.79 for the
 * first accessibility size; on an iPhone SE those rows leave a few letters per line by then.
 */
export const STACK_FONT_SCALE = 1.5;

/**
 * Lines a name may take in a list (patient, clinician, hospital, specialty): one at the
 * default text size or smaller, all of them once the person has chosen bigger text, so a name
 * is never cut to "Huda…" for someone who needs large type (plan Q11). Clinical text
 * (allergies, drugs, doses, diagnoses, chief complaint) never gets a line limit.
 */
export function nameLines(fontScale: number): number | undefined {
  return fontScale > 1 ? undefined : 1;
}

/** Whether side-by-side rows should stack at this text scale (see STACK_FONT_SCALE). */
export function stacksAtFontScale(fontScale: number): boolean {
  return fontScale >= STACK_FONT_SCALE;
}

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

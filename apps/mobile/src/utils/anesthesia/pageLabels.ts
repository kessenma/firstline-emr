// apps/mobile/src/utils/anesthesia/pageLabels.ts
// The names in the left column of the phone's sideways page (PageView.tsx): "Ketamine (mg)",
// "Made-up drug drip", "SpO2 (%)".
//
// A name that ends in its unit is drawn in two parts side by side, so a long name cannot hide
// what its numbers are counted in. At the largest text that leaves the name too little room: a
// short one-word name was broken inside the word ("Propofo" over "l") although the row could
// simply have been taller. So the page asks the phone how it laid the name out, and this file
// says what to do with the answer:
//
//   - the name was broken inside a word, or cut short: it needs room. The unit goes under the
//     name, the name gets the whole width of the column and as many lines as it takes, and the
//     row grows to hold them. A name then wraps between its words; only a single word that is
//     longer than the column still breaks, and nothing is ever cut.
//   - otherwise the row is drawn as it always was.
//
// Nothing here reads a dose, a rate or a time, and no row is moved or coloured. Pure: no React
// Native imports. Tested in __tests__/anesthesiaPageLabels.test.ts.

export interface LabelParts {
  /** "Ketamine": the row's name without its unit. */
  name: string;
  /** "(mg)", or null for a name that does not end in a unit (a drip's row, "Marks"). */
  unit: string | null;
}

/** A label that ends in its unit, "Ketamine (mg)", as its two parts. */
export function labelParts(label: string): LabelParts {
  const at = label.endsWith(')') ? label.lastIndexOf(' (') : -1;
  return at <= 0 ? { name: label, unit: null } : { name: label.slice(0, at), unit: label.slice(at + 1) };
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);
/** After these a line may end inside what is typed as one word: "co-amoxiclav", "mcg/kg". */
const endsAPart = (c: string | undefined) => c === '-' || c === '/';

/**
 * Where each drawn line ends in the text, or null when the lines are not this text's (the phone
 * answered for another text, or changed it): then nothing is concluded.
 */
function lineEnds(text: string, lines: readonly string[]): number[] | null {
  const ends: number[] = [];
  let at = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') continue;
    const from = text.indexOf(line, at);
    // Only spaces may lie between two lines.
    if (from === -1 || text.slice(at, from).trim() !== '') return null;
    at = from + line.length;
    ends.push(at);
  }
  return ends;
}

/**
 * True when a line ends inside a word: "Propofo" then "l". `lines` are the lines as the phone
 * drew them (a Text's onTextLayout). A line that ends at a space, a hyphen or a slash ends
 * between words.
 */
export function breaksInsideAWord(text: string, lines: readonly string[]): boolean {
  const ends = lineEnds(text, lines);
  if (!ends) return false;
  return ends.slice(0, -1).some((end) => end < text.length && !isSpace(text[end - 1]) && !isSpace(text[end]) && !endsAPart(text[end - 1]));
}

/** True when the drawn lines stop before the text does: the name was cut short. */
export function cutShort(text: string, lines: readonly string[]): boolean {
  const ends = lineEnds(text, lines);
  if (!ends || ends.length === 0) return false;
  return text.slice(ends[ends.length - 1]).trim() !== '';
}

/** The name needs room: it was broken inside a word or cut short. Never true for an empty answer. */
export function labelNeedsRoom(name: string, lines: readonly string[]): boolean {
  return lines.length > 0 && (breaksInsideAWord(name, lines) || cutShort(name, lines));
}

/** Points kept free above and below a name that was given room. */
export const LABEL_ROW_PAD = 8;

/**
 * How tall a row is: what it always was (`rowHeight`), or, for a name that was given room, as
 * tall as the name was measured (`labelHeight`, null while not measured) plus the pad. A row
 * never gets shorter than it was.
 */
export function labelRowHeight(rowHeight: number, labelHeight: number | null | undefined): number {
  if (labelHeight === null || labelHeight === undefined || !Number.isFinite(labelHeight) || labelHeight <= 0) return rowHeight;
  return Math.max(rowHeight, Math.ceil(labelHeight) + LABEL_ROW_PAD);
}

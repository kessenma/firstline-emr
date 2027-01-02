// packages/shared/src/medgemma/visit-notes/checks.ts
//
// Checks made by code after the model, before a draft is shown
// (docs/features/medgemma/visit-notes.md, V6 and V7):
//
// - Sides: the transcript names a side (after any spoken correction) and the draft names none,
//   or the draft names a side the transcript never kept. The spike's MedGemma left out which wrist
//   twice; a flag, not a fix.
// - ICD-10-CM: each suggestion is looked up in a code list (the phone's offline list, or the
//   server's full one); codes not on it are dropped, the rest get the list's official title. In
//   the spike about half the model's codes didn't exist.
//
// English side words only: an Arabic-only mention (يمين/يسار) isn't seen. Pure.

import type { DraftSentence, Icd10Guess } from './answer';
import type { PromptSegment } from './prompt';

export type Side = 'left' | 'right';

const BODY_PARTS =
  'arm|arms|ankle|ankles|breast|buttock|calf|cheek|chest|ear|ears|elbow|eye|eyes|finger|fingers|' +
  'flank|foot|feet|forearm|groin|hand|hands|heel|hip|hips|jaw|kidney|knee|knees|kneecap|leg|legs|' +
  'lung|shin|shoulder|side|thigh|thumb|tibia|toe|toes|wrist|wrists';
// "left wrist", "right big toe", "left lower leg", "left-sided"; "on the left", "to the right";
// "than the left".
const SIDE_NEAR_PART = new RegExp(`\\b(left|right)(?:[\\s-]+[a-z]+){0,2}?[\\s-]+(?:${BODY_PARTS})\\b`, 'gi');
const SIDED = /\b(left|right)-sided\b/gi;
const ON_THE_SIDE = /\b(?:on|to|at) the (left|right)\b/gi;
// The other side named without its body part: "the right knee is more swollen than the left".
const THAN_THE_SIDE = /\b(?:than|and|or|with) the (left|right)\b/gi;
// A spoken correction: "the right wrist, sorry, no, the left".
const CORRECTION = /\b(?:sorry|i mean|i meant|actually|correction)\b|\bno,/gi;

interface Mention {
  side: Side;
  at: number;
}

function mentions(text: string): Mention[] {
  const out: Mention[] = [];
  for (const re of [SIDE_NEAR_PART, SIDED, ON_THE_SIDE, THAN_THE_SIDE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) out.push({ side: m[1].toLowerCase() as Side, at: m.index });
  }
  return out;
}

/**
 * The sides one piece of text keeps: when a correction follows a side and another side comes
 * after the correction, the earlier ones are dropped.
 */
export function sidesIn(text: string): Side[] {
  const found = mentions(text);
  if (found.length === 0) return [];
  CORRECTION.lastIndex = 0;
  let lastCorrection = -1;
  let m: RegExpExecArray | null;
  while ((m = CORRECTION.exec(text))) lastCorrection = m.index;
  const after = found.filter((f) => f.at > lastCorrection);
  const kept = lastCorrection >= 0 && after.length > 0 ? after : found;
  return [...new Set(kept.map((f) => f.side))];
}

export type SideFlag =
  /** The transcript names a side and the draft names none. */
  | { kind: 'side_missing'; transcriptSides: Side[] }
  /** The draft names a side the transcript doesn't keep (after corrections). */
  | { kind: 'side_not_in_transcript'; side: Side; transcriptSides: Side[] };

export function checkSides(segments: readonly PromptSegment[], sentences: readonly DraftSentence[]): SideFlag[] {
  const said = new Set<Side>();
  for (const s of segments) for (const side of sidesIn(s.text)) said.add(side);
  const drafted = new Set<Side>();
  for (const s of sentences) for (const side of sidesIn(s.text)) drafted.add(side);
  const transcriptSides = [...said].sort();
  const flags: SideFlag[] = [];
  if (said.size > 0 && drafted.size === 0) flags.push({ kind: 'side_missing', transcriptSides });
  for (const side of [...drafted].sort()) {
    if (!said.has(side)) flags.push({ kind: 'side_not_in_transcript', side, transcriptSides });
  }
  return flags;
}

/** "e119", " E11.9 " → "E11.9"; anything that can't be an ICD-10-CM code → null. */
export function normalizeIcd10Code(raw: string): string | null {
  const compact = raw.toUpperCase().replace(/[\s.]/g, '');
  if (!/^[A-Z][0-9][0-9A-Z]{1,5}$/.test(compact)) return null;
  return compact.length > 3 ? `${compact.slice(0, 3)}.${compact.slice(3)}` : compact;
}

/** Looks a dotted code up in a list: its official title, or null when the list hasn't it. */
export type Icd10Lookup = (code: string) => string | null;

/**
 * A lookup over `CODE<TAB>title` lines: the phone's lists (ICD10CM_COMMON, ICD10CM_EXTRA) and the
 * server's icd10cm-2027.tsv have that shape.
 */
export function icd10LookupFromLines(lines: Iterable<string>): Icd10Lookup {
  const map = new Map<string, string>();
  for (const line of lines) {
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const code = normalizeIcd10Code(line.slice(0, tab));
    if (code) map.set(code, line.slice(tab + 1).trim());
  }
  return (code) => map.get(normalizeIcd10Code(code) ?? '') ?? null;
}

export interface Icd10Suggestion {
  code: string;
  /** The list's official title, never the model's description. */
  title: string;
}

/** Suggestions kept (on the list, official title, no repeats) and the codes dropped. */
export function checkIcd10Suggestions(
  guesses: readonly Icd10Guess[],
  lookup: Icd10Lookup,
): { kept: Icd10Suggestion[]; dropped: string[] } {
  const kept: Icd10Suggestion[] = [];
  const dropped: string[] = [];
  for (const g of guesses) {
    const code = normalizeIcd10Code(g.code);
    const title = code ? lookup(code) : null;
    if (!code || !title) dropped.push(g.code);
    else if (!kept.some((k) => k.code === code)) kept.push({ code, title });
  }
  return { kept, dropped };
}

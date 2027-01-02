// packages/shared/src/medgemma/visit-notes/answer.ts
//
// Reading the model's answers (docs/features/medgemma/visit-notes.md, V5 and V6): each sentence
// ends in its transcript line numbers, "Stop ibuprofen. [7]". The numbers are split off and kept
// with the sentence so the clinician can check where it came from; numbers outside the
// transcript are dropped and counted. Pure.

import {
  VISIT_NOTE_ICD10_MAX,
  VISIT_NOTE_NOT_STARTED_MAX,
  VISIT_NOTE_SECTIONS,
  VISIT_NOTE_SECTION_MAX,
  type VisitNoteSection,
} from './prompt';

/** One sentence of the draft, with the 1-based transcript lines it cites (possibly none). */
export interface DraftSentence {
  text: string;
  lines: number[];
}

export interface Icd10Guess {
  code: string;
  description: string;
}

export interface VisitNoteAnswer {
  sections: Record<VisitNoteSection, DraftSentence[]>;
  /** As the model gave them: unchecked (see checkIcd10Suggestions). */
  icd10: Icd10Guess[];
  /** Line numbers the model cited that aren't in the transcript (dropped from `lines`). */
  badLineRefs: number;
}

const TRAILING_LINES = /\s*[[(]\s*(?:lines?\s*)?(\d+(?:\s*[-–,;]\s*\d+)*)\s*[\])]\s*\.?\s*$/i;
const MAX_LINES_PER_SENTENCE = 8;

/**
 * "Stop ibuprofen. [7]" → { text: "Stop ibuprofen.", lines: [7] }. Ranges ("[4-6]") expand,
 * duplicates go, numbers outside 1..segmentCount are dropped and counted in `bad`.
 */
export function splitSentenceLines(raw: string, segmentCount: number): { sentence: DraftSentence; bad: number } {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  const m = TRAILING_LINES.exec(trimmed);
  if (!m) return { sentence: { text: trimmed, lines: [] }, bad: 0 };
  let text = trimmed.slice(0, m.index).trim();
  if (text && !/[.!?]$/.test(text)) text += '.';
  const cited: number[] = [];
  for (const part of m[1].split(/\s*[,;]\s*/)) {
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      if (b >= a && b - a < MAX_LINES_PER_SENTENCE) for (let n = a; n <= b; n++) cited.push(n);
      else cited.push(a, b);
    } else if (part) {
      cited.push(Number(part));
    }
  }
  const lines: number[] = [];
  let bad = 0;
  for (const n of cited) {
    if (!Number.isInteger(n) || n < 1 || n > segmentCount) bad++;
    else if (!lines.includes(n)) lines.push(n);
  }
  return { sentence: { text, lines: lines.slice(0, MAX_LINES_PER_SENTENCE) }, bad };
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

function parseJsonObject(raw: string): Record<string, unknown> | null {
  // The schema forces bare JSON; a fenced answer (no schema) is read too, for the eval script.
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The note answer, or null when it isn't the JSON object the schema asks for. */
export function readVisitNoteAnswer(raw: string, segmentCount: number): VisitNoteAnswer | null {
  const obj = parseJsonObject(raw);
  if (!obj) return null;
  let badLineRefs = 0;
  const sections = {} as Record<VisitNoteSection, DraftSentence[]>;
  for (const section of VISIT_NOTE_SECTIONS) {
    sections[section] = strings(obj[section])
      .slice(0, VISIT_NOTE_SECTION_MAX[section])
      .map((s) => {
        const { sentence, bad } = splitSentenceLines(s, segmentCount);
        badLineRefs += bad;
        return sentence;
      })
      .filter((s) => s.text !== '');
  }
  const icd10: Icd10Guess[] = (Array.isArray(obj.icd10) ? obj.icd10 : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      code: typeof x.code === 'string' ? x.code.trim() : '',
      description: typeof x.description === 'string' ? x.description.trim() : '',
    }))
    .filter((x) => x.code !== '')
    .slice(0, VISIT_NOTE_ICD10_MAX);
  return { sections, icd10, badLineRefs };
}

/** The "discussed, not started" answer, or null when it isn't the JSON object asked for. */
export function readNotStartedAnswer(raw: string, segmentCount: number): DraftSentence[] | null {
  const obj = parseJsonObject(raw);
  if (!obj) return null;
  // Greedy decoding can repeat one item word for word (spike T2): repeats go.
  const seen = new Set<string>();
  return strings(obj.notStarted)
    .slice(0, VISIT_NOTE_NOT_STARTED_MAX)
    .map((s) => splitSentenceLines(s, segmentCount).sentence)
    .filter((s) => {
      const key = s.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (key === '' || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

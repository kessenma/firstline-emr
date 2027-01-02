// packages/shared/src/medgemma/visit-notes/eval.ts
//
// Scoring a draft against a made-up visit's expectations (fixtures/*.json), the same way the
// spike did (spikes/visit-notes-on-phone/run.py, score): groups of patterns the draft must carry
// (every pattern of a group) and groups it must not (any pattern of a group). A guide for
// comparing prompt changes, not a clinical review. Used by the tests and by
// packages/shared/scripts/visit-notes-eval.ts. Pure.

import type { DraftedNoteInfo, TranscriptSegment } from '../../patient/note-types';

export interface VisitNoteFixture {
  id: string;
  title: string;
  /** The setting line given to the model. */
  setting: string;
  notes: string;
  expect: {
    /** Each inner list: all of these patterns (case-insensitive) somewhere in the draft. */
    must: string[][];
    /** Each inner list: none of these patterns in the draft. */
    must_not: string[][];
  };
  segments: TranscriptSegment[];
}

export interface VisitNoteScore {
  mustFound: number;
  mustTotal: number;
  /** Groups of must-not patterns the draft hit: something invented or wrong. */
  mustNotHits: number;
  missing: string[][];
  wrong: string[][];
}

/** The draft's text as scored: every sentence and every "not started" item, lower case. */
export function draftScoringText(drafted: Pick<DraftedNoteInfo, 'sentences' | 'notStarted'>): string {
  return [...drafted.sentences, ...drafted.notStarted].map((s) => s.text).join(' ').toLowerCase();
}

export function scoreVisitNote(expect: VisitNoteFixture['expect'], text: string): VisitNoteScore {
  const found = (p: string) => new RegExp(p, 'i').test(text);
  const missing = expect.must.filter((group) => !group.every(found));
  const wrong = expect.must_not.filter((group) => group.some(found));
  return {
    mustFound: expect.must.length - missing.length,
    mustTotal: expect.must.length,
    mustNotHits: wrong.length,
    missing,
    wrong,
  };
}

// packages/shared/src/medgemma/visit-notes/draft.ts
// Docs: https://docs.firstline.care/admin/visit-notes/
//
// From the model's two answers to the content of an unpublished SOAP note
// (docs/features/medgemma/visit-notes.md, V4, V6, V7, V10). The section texts are plain lines the
// clinician edits as usual; `drafted` keeps each sentence's transcript lines, the "not started"
// list, the checked ICD-10-CM suggestions (none selected) and the flags. Pure: the phone calls
// this after its runtime answered, the server reads `drafted` for the draft's record.

import type { DraftedNoteInfo, SubjectiveNoteContent } from '../../patient/note-types';
import type { DraftSentence, VisitNoteAnswer } from './answer';
import { checkIcd10Suggestions, checkSides, type Icd10Lookup } from './checks';
import { VISIT_NOTE_PROMPT_VERSION, VISIT_NOTE_SECTIONS, type PromptSegment } from './prompt';
import { sha256Hex } from './sha256';

/**
 * sha-256 of who said what, in order (timings left out, so a re-timed transcript keeps its
 * fingerprint). The draft and its record carry it; a changed transcript is a new draft.
 */
export function transcriptFingerprint(segments: readonly PromptSegment[]): string {
  return sha256Hex(JSON.stringify(segments.map((s) => [s.speaker, s.text])));
}

/** The line a "not started" item gets at the end of the plan text. */
export const NOT_STARTED_PREFIX = 'Not started: ';

export interface BuildVisitNoteDraftInput {
  answer: VisitNoteAnswer;
  /** The second request's items; null when it failed (the draft still stands). */
  notStarted: DraftSentence[] | null;
  segments: readonly PromptSegment[];
  icd10Lookup: Icd10Lookup;
  model: string;
  modelSha256: string | null;
  patientCallNoteId: string;
  madeAt: string;
  durationMs: number | null;
}

const lines = (sentences: readonly DraftSentence[]): string => sentences.map((s) => s.text).join('\n');

export function buildVisitNoteDraft(input: BuildVisitNoteDraftInput): SubjectiveNoteContent & { drafted: DraftedNoteInfo } {
  const { answer, segments } = input;
  const notStarted = input.notStarted ?? [];
  const sentences = VISIT_NOTE_SECTIONS.flatMap((section) =>
    answer.sections[section].map((s) => ({ section, text: s.text, lines: s.lines })),
  );
  const icd = checkIcd10Suggestions(answer.icd10, input.icd10Lookup);
  const plan = [lines(answer.sections.plan), ...notStarted.map((s) => NOT_STARTED_PREFIX + s.text)]
    .filter((x) => x !== '')
    .join('\n');
  return {
    subjective: lines(answer.sections.subjective),
    objective: lines(answer.sections.objective),
    assessment: lines(answer.sections.assessment),
    plan,
    icd10Codes: [],
    drafted: {
      by: 'medgemma',
      model: input.model,
      modelSha256: input.modelSha256,
      runsOn: 'phone',
      patientCallNoteId: input.patientCallNoteId,
      transcriptFingerprint: transcriptFingerprint(segments),
      promptVersion: VISIT_NOTE_PROMPT_VERSION,
      madeAt: input.madeAt,
      durationMs: input.durationMs,
      sentences,
      notStarted: notStarted.map((s) => ({ text: s.text, lines: s.lines })),
      icd10Suggestions: icd.kept,
      icd10Dropped: icd.dropped,
      flags: checkSides(segments, [...sentences, ...notStarted]),
    },
  };
}

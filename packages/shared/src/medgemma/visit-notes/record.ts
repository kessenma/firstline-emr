// packages/shared/src/medgemma/visit-notes/record.ts
//
// The record of each draft (docs/features/medgemma/visit-notes.md, V10, like README D8): one
// `medgemma_suggestions` row with request "visit_note", written by the server when a drafted note
// arrives, and its outcome when a person publishes or deletes it. No transcript or note text in
// the row. Pure: the server's note routes call these.

import type { DraftedNoteInfo, SubjectiveNoteContent } from '../../patient/note-types';
import { NOT_STARTED_PREFIX } from './draft';
import { VISIT_NOTE_SECTIONS } from './prompt';

export const VISIT_NOTE_REQUEST = 'visit_note';

/** The drafted block of a note's content, when it is one MedGemma drafted; otherwise null. */
export function draftedInfoOf(content: unknown): DraftedNoteInfo | null {
  if (!content || typeof content !== 'object') return null;
  const d = (content as { drafted?: unknown }).drafted;
  if (!d || typeof d !== 'object') return null;
  const x = d as Partial<DraftedNoteInfo>;
  if (x.by !== 'medgemma' || typeof x.transcriptFingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(x.transcriptFingerprint)) {
    return null;
  }
  if (typeof x.model !== 'string' || typeof x.patientCallNoteId !== 'string') return null;
  return x as DraftedNoteInfo;
}

/** The section texts exactly as the model's draft made them (buildVisitNoteDraft). */
export function draftedSectionTexts(d: Pick<DraftedNoteInfo, 'sentences' | 'notStarted'>): Record<(typeof VISIT_NOTE_SECTIONS)[number], string> {
  const out = { subjective: '', objective: '', assessment: '', plan: '' };
  for (const section of VISIT_NOTE_SECTIONS) {
    const lines = d.sentences.filter((s) => s.section === section).map((s) => s.text);
    if (section === 'plan') lines.push(...d.notStarted.map((s) => NOT_STARTED_PREFIX + s.text));
    out[section] = lines.join('\n');
  }
  return out;
}

const norm = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

/**
 * A published draft: "taken" when the four sections read as drafted (white space aside), else
 * "changed". Picking ICD-10 codes doesn't count as a change.
 */
export function visitNoteOutcome(content: Partial<SubjectiveNoteContent>, d: DraftedNoteInfo): 'taken' | 'changed' {
  const drafted = draftedSectionTexts(d);
  return VISIT_NOTE_SECTIONS.every((s) => norm(content[s]) === norm(drafted[s])) ? 'taken' : 'changed';
}

/** The row's fields from a drafted note (server adds ids, demo space and times). */
export function visitNoteRecordFields(d: DraftedNoteInfo): {
  request: typeof VISIT_NOTE_REQUEST;
  fingerprint: string;
  state: 'suggested';
  suggestions: string[];
  reason: string | null;
  model: string;
  runsOn: 'phone';
  source: 'phone';
  durationMs: number | null;
} {
  return {
    request: VISIT_NOTE_REQUEST,
    fingerprint: d.transcriptFingerprint,
    state: 'suggested',
    suggestions: d.icd10Suggestions.map((c) => c.code).slice(0, 3),
    // Flags only ("side_missing"), never text from the note.
    reason: d.flags.length ? d.flags.map((f) => f.kind).join(',') : null,
    model: (d.modelSha256 ? `${d.model}@${d.modelSha256.slice(0, 12)}` : d.model).slice(0, 200),
    runsOn: 'phone',
    source: 'phone',
    durationMs: typeof d.durationMs === 'number' && Number.isFinite(d.durationMs) ? Math.round(d.durationMs) : null,
  };
}

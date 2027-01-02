// packages/shared/src/medgemma/visit-notes/gate.ts
//
// Whether a Patient Call note offers "Draft SOAP note", and why not
// (docs/features/medgemma/visit-notes.md, V3, V8, V11, V12; edge cases). Pure: the phone passes
// what it knows about itself, the server's switch and the note.

import type { PatientCallNoteContent } from '../../patient/note-types';
import type { MedGemmaServerInfo } from '../serverInfo';

export interface VisitNoteGateInput {
  note: Pick<PatientCallNoteContent, 'draftNoteConsent' | 'languageSupported' | 'segments'>;
  info: MedGemmaServerInfo | null | undefined;
  platform: 'ios' | 'android' | 'web';
  /** The build carries the on-device engine (D1: test builds). */
  engineInBuild: boolean;
  /** 8 GB or more (D1's phoneCanRunMedGemma). */
  phoneSupported: boolean;
  /** The approved model file is on this phone. */
  modelReady: boolean;
  /** A draft made from this call note already exists (its note id), or null. */
  existingDraftNoteId: string | null;
  /** A draft job for this call note is running or queued. */
  jobRunning: boolean;
}

export type VisitNoteGate =
  /** Nothing shown. */
  | { kind: 'hidden'; why: 'switched_off' | 'platform' | 'no_engine' | 'no_consent' | 'language' | 'empty' }
  /** Shown disabled with the reason and the docs link (README D4). */
  | { kind: 'greyed'; why: 'phone_too_small' | 'no_model' }
  | { kind: 'running' }
  | { kind: 'open_existing'; noteId: string }
  | { kind: 'ready' };

/** The docs page a greyed button links to. */
export const VISIT_NOTES_DOCS_PATH = '/admin/visit-notes/';

export function visitNoteGate(i: VisitNoteGateInput): VisitNoteGate {
  if (!i.info || i.info.hidden || i.info.visitNotes !== true) return { kind: 'hidden', why: 'switched_off' };
  // iPhone first (Phase 1); Android with the Android release (Phase 4).
  if (i.platform !== 'ios') return { kind: 'hidden', why: 'platform' };
  if (!i.engineInBuild) return { kind: 'hidden', why: 'no_engine' };
  // Only an answer to the wording that mentions a draft allows one (V11): calls from before the
  // switch, and patients who joined without notes, get no button.
  if (i.note.draftNoteConsent !== true) return { kind: 'hidden', why: 'no_consent' };
  // A transcript already marked unreliable is not drafted from.
  if (!i.note.languageSupported) return { kind: 'hidden', why: 'language' };
  if (!i.note.segments || i.note.segments.length === 0) return { kind: 'hidden', why: 'empty' };
  if (i.existingDraftNoteId) return { kind: 'open_existing', noteId: i.existingDraftNoteId };
  if (i.jobRunning) return { kind: 'running' };
  if (!i.phoneSupported) return { kind: 'greyed', why: 'phone_too_small' };
  if (!i.modelReady) return { kind: 'greyed', why: 'no_model' };
  return { kind: 'ready' };
}

/** The line under a greyed button. */
export function visitNoteGreyedLine(why: 'phone_too_small' | 'no_model'): string {
  return why === 'phone_too_small'
    ? 'Needs a phone with 8 GB of memory or more'
    : 'Needs MedGemma on this phone: Profile → MedGemma on this phone';
}

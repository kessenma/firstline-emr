// apps/mobile/src/utils/medgemma/triageSuggestion.ts
//
// MedGemma's specialty suggestion on the phone (docs/features/medgemma/triage-specialty.md, How it
// shows; the web's apps/web/components/medgemma/TriageSuggestion.tsx). Pure: what a card or the
// specialty sheet shows for one patient, and how the server's answer is read.
//
// The rule is the web's: nothing while the admin hid MedGemma, switched the request off, or the
// model does not do it; nothing until the patient's specialty can be picked (telehealth: after
// the priority) and while it has one; the greyed line when no model is connected. The phone
// shows the full line in the specialty sheet (as the web's narrow-screen drawer does) and only
// what someone can act on in a card (a suggestion, or "needs a person"), so a list of patients
// waiting for the next batch does not repeat the same line on every card.

import {
  medgemmaButtonState,
  type MedGemmaServerInfo,
  type TriageSpecialtySuggestionView,
} from '@firstline/shared/medgemma';

/** Where the line is drawn. */
export type SuggestionPlace = 'card' | 'sheet';

export type SuggestionShows =
  | { kind: 'nothing' }
  | { kind: 'greyed' }
  | { kind: 'suggested'; unsure: boolean; names: Array<{ name: string; reason: string | null; noClinician: boolean }> }
  | { kind: 'needsPerson'; why: 'too_thin' | 'not_sure' }
  | { kind: 'waiting'; nextRunAt: string | null; suggestNow: boolean };

export interface SuggestionInput {
  info: MedGemmaServerInfo | null | undefined;
  view: TriageSpecialtySuggestionView | undefined;
  /** The specialty can be changed now (gate passed, the right person). */
  editable: boolean;
  hasSpecialty: boolean;
  /** Whether an approved clinician holds a name; unknown (no list yet) counts as yes. */
  hasClinician: (name: string) => boolean;
  place: SuggestionPlace;
}

const NOTHING: SuggestionShows = { kind: 'nothing' };

/** What to draw for one patient. */
export function suggestionShows(p: SuggestionInput): SuggestionShows {
  const state = medgemmaButtonState(p.info, 'triage_specialty');
  if (state === 'hidden' || state === 'off' || state === 'later') return NOTHING;
  if (!p.editable || p.hasSpecialty) return NOTHING;
  if (state === 'greyed') return p.place === 'sheet' ? { kind: 'greyed' } : NOTHING;
  const v = p.view;
  if (!v) return NOTHING;
  if (v.state === 'suggested') {
    if (v.suggestions.length === 0) return NOTHING;
    return {
      kind: 'suggested',
      unsure: v.unsure,
      names: v.suggestions.map((name, i) => ({
        name,
        reason: i === 0 && v.reason ? v.reason : null,
        noClinician: !p.hasClinician(name),
      })),
    };
  }
  if (v.state === 'needs_person') return { kind: 'needsPerson', why: v.why };
  if (p.place === 'card') return NOTHING;
  return { kind: 'waiting', nextRunAt: p.info?.nextRunAt ?? null, suggestNow: p.info?.suggestNow === true };
}

/** Whether the request is on, so the phone asks the server at all. */
export const suggestionsWanted = (info: MedGemmaServerInfo | null | undefined): boolean =>
  medgemmaButtonState(info, 'triage_specialty') === 'on';

const isView = (v: unknown): v is TriageSpecialtySuggestionView => {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  if (typeof o.patientId !== 'string') return false;
  if (o.state === 'none') return true;
  if (o.state === 'needs_person') return o.why === 'too_thin' || o.why === 'not_sure';
  if (o.state === 'suggested') {
    return Array.isArray(o.suggestions) && o.suggestions.every((s) => typeof s === 'string') && typeof o.unsure === 'boolean';
  }
  return false;
};

/** One suggestion read with care (Suggest now's `suggestion`), or none for the patient. */
export function readSuggestion(body: unknown, patientId: string): TriageSpecialtySuggestionView {
  return isView(body) && body.patientId === patientId ? withReason(body) : { patientId, state: 'none' };
}

const withReason = (v: TriageSpecialtySuggestionView): TriageSpecialtySuggestionView =>
  v.state === 'suggested' ? { ...v, reason: typeof v.reason === 'string' ? v.reason : '' } : v;

/**
 * GET /api/medgemma/triage-specialty's answer: one view per id asked, `none` for an id the
 * server left out (no suggestion yet, or a chart this person may not open).
 */
export function readSuggestions(body: unknown, ids: readonly string[]): Map<string, TriageSpecialtySuggestionView> {
  const list = body && typeof body === 'object' ? (body as { suggestions?: unknown }).suggestions : undefined;
  const byId = new Map<string, TriageSpecialtySuggestionView>();
  if (Array.isArray(list)) for (const v of list) if (isView(v)) byId.set(v.patientId, withReason(v));
  return new Map(ids.map((id) => [id, byId.get(id) ?? { patientId: id, state: 'none' as const }]));
}

/** The patients' ids in requests of at most `size` (the server reads 100 a request). */
export function idChunks(ids: readonly string[], size = 100): string[][] {
  const unique = [...new Set(ids)];
  const out: string[][] = [];
  for (let i = 0; i < unique.length; i += size) out.push(unique.slice(i, i + size));
  return out;
}

/** The clock time of the next batch, as the phone shows times (24 h, no locale digits). */
export function batchClock(iso: string): string | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

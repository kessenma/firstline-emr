// apps/mobile/src/utils/anesthesia/handoffForm.ts
// After the case (round 2 of the plan, D8): what the "where did the patient go" form holds and
// how it is read. Pure.
//
// Nothing is chosen for the person: no place, no receiver. The places are the mission's list
// (the built-in draft list while the mission has none). Who took over is optional: a patient who
// went home has nobody. A receiver's role is kept as typed; it is a label and never a right.
import { HANDOFF_LIMITS, type MissionDestination, type StaffPick } from '@firstline/shared/anesthesia';
import type { HandoffValue } from './rows';

export interface HandoffDraft {
  /** The key of the place chosen, or null. */
  wentTo: string | null;
  note: string;
  /** An account from the staff directory, or a typed name. */
  receiver: StaffPick | null;
  role: string;
}

export function emptyHandoffDraft(): HandoffDraft {
  return { wentTo: null, note: '', receiver: null, role: '' };
}

/** True once anything was entered: the form then asks before it is left. */
export function handoffDraftTouched(draft: HandoffDraft): boolean {
  return draft.wentTo !== null || draft.note.trim() !== '' || (draft.receiver?.name.trim() ?? '') !== '' || draft.role.trim() !== '';
}

const tooLong = (label: string, max: number) => `${label} can be at most ${max} characters.`;

export function readHandoffDraft(
  draft: HandoffDraft,
  destinations: readonly MissionDestination[],
): { ok: true; value: HandoffValue } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const place = destinations.find((d) => d.key === draft.wentTo) ?? null;
  if (!place) errors.push('Say where the patient went.');
  const note = draft.note.trim();
  if (note.length > HANDOFF_LIMITS.noteMax) errors.push(tooLong('The note', HANDOFF_LIMITS.noteMax));
  const name = draft.receiver?.name.trim() ?? '';
  if (name.length > HANDOFF_LIMITS.nameMax) errors.push(tooLong('The name', HANDOFF_LIMITS.nameMax));
  const role = draft.role.trim();
  if (role.length > HANDOFF_LIMITS.roleMax) errors.push(tooLong('The role', HANDOFF_LIMITS.roleMax));
  if (role !== '' && name === '') errors.push('Say who took over, or clear the role.');
  if (errors.length > 0 || !place) return { ok: false, errors };
  return {
    ok: true,
    value: {
      wentTo: place.key,
      wentToLabel: place.label,
      wentToNote: note || null,
      receiverUserId: name ? (draft.receiver?.userId ?? null) : null,
      receiverName: name || null,
      receiverRole: name ? role || null : null,
    },
  };
}

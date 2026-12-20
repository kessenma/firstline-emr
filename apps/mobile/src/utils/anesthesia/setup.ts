// apps/mobile/src/utils/anesthesia/setup.ts
// "Start a case": what the form asks, what it needs before the case can start, and the rows it
// turns into. Nothing is ticked for the person: the mode, the template, the technique and each
// monitor are their own taps.
import { MONITORS, templateByKey } from './catalog';
import type { MonitorKey, Monitors, StaffRole, StaffingMode } from './types';

/** A person on the case: picked from the staff directory, or a typed name. */
export interface StaffPick {
  userId: string | null;
  name: string;
}

export type MonitorAnswer = 'in_use' | 'not_in_use' | null;

export interface StartCaseDraft {
  operation: string;
  staffingMode: StaffingMode | null;
  surgeon: StaffPick | null;
  /** Mode 1: the anesthesia provider. */
  provider: StaffPick | null;
  /** Mode 2: "Who is watching the patient?" */
  watcher: StaffPick | null;
  technique: string;
  templateKey: string;
  monitors: Record<MonitorKey, { answer: MonitorAnswer; reason: string }>;
}

export function emptyStartDraft(): StartCaseDraft {
  const blank = () => ({ answer: null as MonitorAnswer, reason: '' });
  return {
    operation: '',
    staffingMode: null,
    surgeon: null,
    provider: null,
    watcher: null,
    technique: '',
    templateKey: '',
    monitors: {
      pulse_oximeter: blank(),
      bp_cuff: blank(),
      ecg: blank(),
      capnography: blank(),
      temperature: blank(),
    },
  };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');

/** True when two picks are the same person: the same account, or the same typed name. */
export function samePerson(a: StaffPick | null, b: StaffPick | null): boolean {
  if (!a || !b) return false;
  if (a.userId && b.userId) return a.userId === b.userId;
  return a.name.trim() !== '' && sameName(a.name, b.name);
}

/**
 * Mode 2 with the operating surgeon named as the watcher. The case may still start; the record
 * then says "No separate person watching" (Kyle's decision on Q4).
 */
export function hasNoSeparateWatcher(draft: Pick<StartCaseDraft, 'staffingMode' | 'surgeon' | 'watcher'>): boolean {
  return draft.staffingMode === 'surgeon_led' && samePerson(draft.surgeon, draft.watcher);
}

export interface StartCaseValue {
  operation: string;
  staffingMode: StaffingMode;
  technique: string;
  templateKey: string;
  monitors: Monitors;
  noSeparateWatcher: boolean;
  staff: { role: StaffRole; userId: string | null; name: string }[];
}

const hasName = (p: StaffPick | null): p is StaffPick => !!p && p.name.trim() !== '';

export function validateStart(
  draft: StartCaseDraft,
): { ok: true; value: StartCaseValue } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (draft.operation.trim() === '') errors.push('Say which operation this is.');
  if (!draft.staffingMode) errors.push('Choose how the case is staffed.');
  if (!hasName(draft.surgeon)) errors.push('Name the surgeon.');
  if (draft.staffingMode === 'provider' && !hasName(draft.provider)) errors.push('Name the anesthesia provider.');
  if (draft.staffingMode === 'surgeon_led' && !hasName(draft.watcher)) errors.push('Say who is watching the patient.');
  if (draft.technique.trim() === '') errors.push('Choose the technique.');
  if (!templateByKey(draft.templateKey)) errors.push('Choose a template.');

  const monitors = {} as Monitors;
  for (const m of MONITORS) {
    const state = draft.monitors[m.key];
    if (state.answer === null) {
      errors.push(`${m.label}: say whether it is in use.`);
    } else if (state.answer === 'not_in_use' && state.reason.trim() === '') {
      errors.push(`${m.label}: give a short reason it is not in use.`);
    }
    monitors[m.key] = {
      inUse: state.answer === 'in_use',
      reason: state.answer === 'not_in_use' ? state.reason.trim() : '',
    };
  }

  if (errors.length > 0 || !draft.staffingMode) return { ok: false, errors };

  const staff: StartCaseValue['staff'] = [];
  const add = (role: StaffRole, p: StaffPick | null) => {
    if (hasName(p)) staff.push({ role, userId: p.userId, name: p.name.trim() });
  };
  add('surgeon', draft.surgeon);
  if (draft.staffingMode === 'provider') add('anesthesia_provider', draft.provider);
  if (draft.staffingMode === 'surgeon_led') add('watcher', draft.watcher);

  return {
    ok: true,
    value: {
      operation: draft.operation.trim(),
      staffingMode: draft.staffingMode,
      technique: draft.technique.trim(),
      templateKey: draft.templateKey,
      monitors,
      noSeparateWatcher: hasNoSeparateWatcher(draft),
      staff,
    },
  };
}

/** Staff directory rows matching what was typed (name parts, any order), best 8. */
export function filterStaff<T extends { name: string }>(people: readonly T[], typed: string): T[] {
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return people.slice(0, 8);
  return people.filter((p) => words.every((w) => p.name.toLowerCase().includes(w))).slice(0, 8);
}

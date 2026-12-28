// apps/web/components/my-cases/suggestInput.ts
//
// What the Theatre list hands to Suggest a plan (`suggestPlan` in @firstline/shared/my-cases):
// the Waiting pool, everything already planned (published and in the draft), the mission's
// days from today and its rooms. No room teams exist yet (next.md phase 3), so the surgeon
// stays a gap on every suggested case (Q36 is open).
//
// Why a case was suggested is kept in this browser only (`SuggestNotes`): the draft's shape
// has no place for it and holds no text beyond the operation.

import {
  type CaseListItem,
  type SuggestExistingCase,
  type SuggestInput,
  type SuggestPatient,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { isLive } from "./caseListView";

/** A suggested case's operation until the surgeon writes it (the Waiting pool carries none). */
export const SUGGESTED_OPERATION = "Operation to confirm";

export function suggestPatients(waiting: readonly WaitingPatient[]): SuggestPatient[] {
  return waiting.map((w) => ({
    id: w.id,
    dob: w.dob ?? null,
    weightKg: w.weightKg ?? null,
    specialties: w.specialties,
    priority: w.priority ?? null,
    plannedMinutes: null,
    operation: SUGGESTED_OPERATION,
  }));
}

export function suggestExisting(cases: readonly CaseListItem[]): SuggestExistingCase[] {
  return cases.map((c) => ({
    id: c.id,
    patientId: c.patientId,
    day: c.plannedOn,
    room: c.room,
    listPosition: c.listPosition,
    minutes: c.plannedMinutes,
    standby: c.standby,
    cancelled: !!c.cancelledAt,
    people: c.assignments.filter(isLive).map((a) => ({ userId: a.userId, name: a.name, role: a.role })),
    createdAt: c.createdAt,
  }));
}

export function suggestInputFrom(args: {
  waiting: readonly WaitingPatient[];
  cases: readonly CaseListItem[];
  missionDays: readonly string[];
  today: string;
  rooms: readonly string[];
  firstMissionDay: string | null;
  /** The mission's clinicians (Anesthesia left out): a patient no one of them can operate on waits. */
  missionSurgeons?: ReadonlyArray<{ userId: string | null; name: string; specialties: readonly string[] }>;
}): SuggestInput {
  return {
    days: args.missionDays.filter((d) => d >= args.today),
    rooms: args.rooms,
    firstMissionDay: args.firstMissionDay,
    pool: suggestPatients(args.waiting),
    existing: suggestExisting(args.cases),
    teams: {},
    missionSurgeons: (args.missionSurgeons ?? []).filter((p) => !p.specialties.some((x) => /anesth/i.test(x))),
  };
}

// ─── Notes kept in this browser ──────────────────────────────────────────────────────────────

export interface SuggestNotes {
  /** Reasons by case id (suggested or ordered cases). */
  cases: Record<string, string[]>;
  /** Why a patient was left waiting, by patient id. */
  waiting: Record<string, string>;
  /** The last suggestion, for the banner and Undo. */
  last: { caseIds: Array<{ id: string; day: string }>; left: number; at: string } | null;
}

export const EMPTY_NOTES: SuggestNotes = { cases: {}, waiting: {}, last: null };

export const notesKey = (missionId: string | null) => `fl_case_suggest:${missionId ?? "org"}`;

export function readNotes(missionId: string | null): SuggestNotes {
  try {
    const raw = window.localStorage.getItem(notesKey(missionId));
    if (!raw) return EMPTY_NOTES;
    const v = JSON.parse(raw) as Partial<SuggestNotes>;
    return { cases: v.cases ?? {}, waiting: v.waiting ?? {}, last: v.last ?? null };
  } catch {
    return EMPTY_NOTES;
  }
}

export function writeNotes(missionId: string | null, notes: SuggestNotes): void {
  try {
    window.localStorage.setItem(notesKey(missionId), JSON.stringify(notes));
  } catch {
    // Not kept: the reasons show until the page is left.
  }
}

/** "12 cases suggested". */
export function suggestedLine(n: number): string {
  return n === 1 ? "1 case suggested" : `${n} cases suggested`;
}

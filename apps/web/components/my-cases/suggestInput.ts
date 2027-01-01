// apps/web/components/my-cases/suggestInput.ts
//
// What the Theatre list hands to Suggest a plan (`suggestPlan` in @firstline/shared/my-cases):
// the Waiting pool with the plan written at clearing, everything already planned (published
// and in the draft), the mission's days from today, its rooms, the room teams after the draft,
// the mission's surgeons with their specialties, the usual minutes of each operation, and the
// scheduling assistant's settings as the mission keeps them.

import {
  ROOM_TEAM_ROLES,
  normaliseOperation,
  teamKey,
  type CaseListItem,
  type CaseSettings,
  type DurationsResponse,
  type PlanTeamSlot,
  type RoomTeam,
  type SuggestExistingCase,
  type SuggestInput,
  type SuggestPatient,
  type SuggestPerson,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { isLive } from "./caseListView";

/** A suggested case's operation when clearing wrote none (the surgeon writes it later). */
export const SUGGESTED_OPERATION = "Operation to confirm";

/** The usual minutes of an operation (median over finished cases), from the durations route. */
export function learnedMinutes(operation: string | null | undefined, durations: Pick<DurationsResponse, "operation"> | null | undefined): number | null {
  const key = normaliseOperation(operation);
  if (!key || !durations) return null;
  return durations.operation.find((d) => d.operationKey === key && d.surgeonId === null)?.minutes ?? null;
}

export function suggestPatients(waiting: readonly WaitingPatient[], durations?: Pick<DurationsResponse, "operation"> | null): SuggestPatient[] {
  return waiting.map((w) => ({
    id: w.id,
    dob: w.dob ?? null,
    weightKg: w.weightKg ?? null,
    specialties: w.specialties,
    priority: w.priority ?? null,
    plannedMinutes: null,
    clearingOperation: w.plannedOperation ?? null,
    clearingMinutes: w.plannedMinutes ?? null,
    learnedMinutes: learnedMinutes(w.plannedOperation, durations),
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
    minutes: c.plannedMinutes ?? c.expected?.minutes ?? null,
    standby: c.standby,
    cancelled: !!c.cancelledAt,
    people: c.assignments.filter(isLive).map((a) => ({ userId: a.userId, name: a.name, role: a.role })),
    createdAt: c.createdAt,
  }));
}

const TEAM_SLOT: Record<(typeof ROOM_TEAM_ROLES)[number], keyof RoomTeam> = { surgeon: "surgeon", anesthesia: "anesthesia", assistant: "assistant" };

/** Room teams by `${day}|${room}`, with each account's specialties (a typed name has none). */
export function suggestTeams(byDay: ReadonlyMap<string, readonly PlanTeamSlot[]>, specialtiesOf: (userId: string) => readonly string[]): Record<string, RoomTeam> {
  const out: Record<string, RoomTeam> = {};
  for (const [day, slots] of byDay)
    for (const s of slots) {
      const k = teamKey(day, s.room);
      out[k] = { ...(out[k] ?? {}), [TEAM_SLOT[s.role]]: { userId: s.userId, name: s.name, specialties: s.userId ? specialtiesOf(s.userId) : [] } };
    }
  return out;
}

export function suggestInputFrom(args: {
  waiting: readonly WaitingPatient[];
  cases: readonly CaseListItem[];
  missionDays: readonly string[];
  today: string;
  rooms: readonly string[];
  firstMissionDay: string | null;
  settings: CaseSettings;
  teams: Record<string, RoomTeam>;
  /** The mission's clinicians (Anesthesia left out): a patient none of them can operate on waits. */
  missionSurgeons: readonly SuggestPerson[];
  durations?: Pick<DurationsResponse, "operation"> | null;
}): SuggestInput {
  return {
    days: args.missionDays.filter((d) => d >= args.today),
    rooms: args.rooms,
    firstMissionDay: args.firstMissionDay,
    pool: suggestPatients(args.waiting, args.durations),
    existing: suggestExisting(args.cases),
    teams: args.teams,
    missionSurgeons: args.missionSurgeons.filter((p) => !(p.specialties ?? []).some((x) => /anesth/i.test(x))),
    settings: args.settings,
  };
}

/** "12 cases suggested". */
export function suggestedLine(n: number): string {
  return n === 1 ? "1 case suggested" : `${n} cases suggested`;
}

/** The reasons a draft keeps on a new case (Q42), for anyone who opens the draft. */
export function draftReasonsOf(drafts: ReadonlyArray<{ data: { cases: Record<string, { new?: { reasons?: string[] } }> } }>, caseId: string): string[] {
  for (const d of drafts) {
    const r = d.data.cases[caseId]?.new?.reasons;
    if (r && r.length) return r;
  }
  return [];
}

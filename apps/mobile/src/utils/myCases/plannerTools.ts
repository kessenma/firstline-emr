// apps/mobile/src/utils/myCases/plannerTools.ts
// The planner tools of the Theatre list on the phone (next.md §3-§4; Q34-Q37, Q40-Q42), the same
// as the web's (components/my-cases/suggestInput.ts, plannerMoves.ts, teamEdits.ts): Suggest a
// plan into the offline draft with reasons and Undo, Order this day, room teams with "Same team
// as yesterday", Select several from the Waiting pool, and Move what didn't happen to tomorrow.
// Everything here is a pure change to the per-day drafts the phone keeps; nothing is published.
// The rules themselves are @firstline/shared/my-cases (suggest.ts, roomTeams.ts, draft.ts).

import {
  DRAFT_REASONS_LIMITS,
  ROOM_TEAM_ROLES,
  addDays,
  applyDraftTeams,
  applyTeamChanges,
  emptyDraft,
  explainPlan,
  orderRoomDay,
  resolveSuggestSettings,
  suggestPlan,
  teamDuplicates,
  teamFillFor,
  teamKey,
  type CaseSettings,
  type DraftCaseFields,
  type DraftData,
  type DraftStamp,
  type DraftTeamSlot,
  type PlanTeamSlot,
  type RoomTeam,
  type RoomTeamRole,
  type SuggestExistingCase,
  type SuggestInput,
  type SuggestPatient,
  type SuggestPerson,
  type SuggestResult,
  type TeamByRole,
  type TeamDuplicate,
  type TeamFillAdd,
} from '@firstline/shared/my-cases';
import { addNewCase, addPerson, cancelCase, setCaseField } from './draftEdit';
import { isLive, type CaseItem } from './list';

/** A suggested case's operation when clearing wrote none (the surgeon writes it later). */
export const SUGGESTED_OPERATION = 'Operation to confirm';

export const suggestedLine = (n: number): string => (n === 1 ? '1 case suggested' : `${n} cases suggested`);

/** A patient waiting for a case, as far as the phone knows it (the list route adds the rest). */
export interface WaitingInfo {
  id: string;
  initials: string;
  specialties: readonly string[];
  /** Planners and admins only, from GET /cases (Q43); null offline. */
  dob?: string | null;
  weightKg?: number | null;
  /** The clearing plan (Q41), from GET /cases; null offline. */
  plannedOperation?: string | null;
  plannedMinutes?: number | null;
  priority?: string | null;
}

export type Drafts = ReadonlyMap<string, DraftData>;

const draftOf = (drafts: Drafts, day: string, at: string): DraftData => drafts.get(day) ?? emptyDraft(at);

// ─── Suggest a plan ─────────────────────────────────────────────────────────────────────────

export function suggestPatients(waiting: readonly WaitingInfo[], learned?: (operation: string | null | undefined) => number | null): SuggestPatient[] {
  return waiting.map((w) => ({
    id: w.id,
    dob: w.dob ?? null,
    weightKg: w.weightKg ?? null,
    specialties: w.specialties,
    priority: w.priority ?? null,
    plannedMinutes: null,
    clearingOperation: w.plannedOperation ?? null,
    clearingMinutes: w.plannedMinutes ?? null,
    learnedMinutes: learned?.(w.plannedOperation) ?? null,
    operation: SUGGESTED_OPERATION,
  }));
}

export function suggestExisting(cases: readonly CaseItem[]): SuggestExistingCase[] {
  return cases.map((c) => ({
    id: c.id,
    patientId: c.patientId,
    day: c.plannedOn,
    room: c.room,
    listPosition: c.listPosition,
    minutes: c.plannedMinutes ?? null,
    standby: c.standby,
    cancelled: !!c.cancelledAt,
    people: c.assignments.filter(isLive).map((a) => ({ userId: a.userId, name: a.name, role: a.role })),
    createdAt: c.createdAt,
  }));
}

const TEAM_SLOT: Record<RoomTeamRole, keyof RoomTeam> = { surgeon: 'surgeon', anesthesia: 'anesthesia', assistant: 'assistant' };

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
  waiting: readonly WaitingInfo[];
  cases: readonly CaseItem[];
  missionDays: readonly string[];
  today: string;
  rooms: readonly string[];
  firstMissionDay: string | null;
  settings: CaseSettings;
  teams: Record<string, RoomTeam>;
  missionSurgeons: readonly SuggestPerson[];
  learned?: (operation: string | null | undefined) => number | null;
}): SuggestInput {
  return {
    days: args.missionDays.filter((d) => d >= args.today),
    rooms: args.rooms,
    firstMissionDay: args.firstMissionDay,
    pool: suggestPatients(args.waiting, args.learned),
    existing: suggestExisting(args.cases),
    teams: args.teams,
    missionSurgeons: args.missionSurgeons.filter((p) => !(p.specialties ?? []).some((x) => /anesth/i.test(x))),
    settings: args.settings,
  };
}

export interface SuggestionWritten {
  drafts: Map<string, DraftData>;
  /** The new cases, for Undo. */
  caseIds: Array<{ id: string; day: string }>;
  /** Why each patient that stayed waiting wasn't placed. */
  misses: Record<string, string>;
  /** "This plan: …" in one sentence (explainPlan, no model needed). */
  explanation?: string;
}

/** Writes Suggest a plan's placements into each day's draft, reasons kept on every new case. */
export function writeSuggestion(result: SuggestResult, drafts: Drafts, stamp: DraftStamp, newId: () => string): SuggestionWritten {
  const out = new Map(drafts);
  const caseIds: SuggestionWritten['caseIds'] = [];
  for (const p of result.placements) {
    const id = newId();
    const reasons = p.reasons.map((r) => r.slice(0, DRAFT_REASONS_LIMITS.length)).slice(0, DRAFT_REASONS_LIMITS.count);
    let d = addNewCase(
      draftOf(out, p.day, stamp.at),
      { caseId: id, patientId: p.patientId, operation: p.operation ?? SUGGESTED_OPERATION, day: p.day, room: p.room, listPosition: p.listPosition, plannedMinutes: p.minutes, standby: p.standby, reasons },
      stamp,
    );
    for (const who of p.people) d = addPerson(d, { assignmentId: newId(), caseId: id, role: who.role, userId: who.userId, name: who.name }, stamp);
    out.set(p.day, d);
    caseIds.push({ id, day: p.day });
  }
  return { drafts: out, caseIds, misses: Object.fromEntries(result.misses.map((m) => [m.patientId, m.reason])) };
}

/** Runs the shared rules and writes the result (one call for the screen). */
export function suggestIntoDrafts(input: SuggestInput, drafts: Drafts, stamp: DraftStamp, newId: () => string): SuggestionWritten {
  const result = suggestPlan(input);
  const explanation = explainPlan({
    placements: result.placements,
    misses: result.misses,
    patients: input.pool,
    packing: resolveSuggestSettings(input.settings).packing,
  });
  return { ...writeSuggestion(result, drafts, stamp, newId), explanation };
}

/** Undo: the suggested cases (and the people put on them) leave the drafts. */
export function undoSuggestion(drafts: Drafts, caseIds: ReadonlyArray<{ id: string; day: string }>, stamp: DraftStamp): Map<string, DraftData> {
  const out = new Map(drafts);
  for (const { id, day } of caseIds) {
    const d = out.get(day);
    if (d?.cases[id]?.new) out.set(day, cancelCase(d, id, '', stamp));
  }
  return out;
}

/** Suggested cases still in the drafts (a planner may have removed some by hand). */
export const suggestedStill = (drafts: Drafts, caseIds: ReadonlyArray<{ id: string; day: string }>): number =>
  caseIds.filter(({ id, day }) => !!drafts.get(day)?.cases[id]?.new).length;

/** The reasons a draft keeps on a new case (Q42), for anyone who opens the draft. */
export function reasonsOf(drafts: Iterable<DraftData>, caseId: string): string[] {
  for (const d of drafts) {
    const r = d.cases[caseId]?.new?.reasons;
    if (r && r.length) return r;
  }
  return [];
}

// ─── Plan changes several cases at once ─────────────────────────────────────────────────────

export interface PlaceChange {
  caseId: string;
  fields: Pick<DraftCaseFields, 'plannedOn' | 'listPosition'>;
}

/**
 * Writes place changes into the drafts: each into the draft of the day the case is on now
 * (live), as the server's publish reads it; a new case's change into its own draft.
 */
export function applyPlaceChanges(drafts: Drafts, changes: readonly PlaceChange[], dayOf: (caseId: string) => string, stamp: DraftStamp): Map<string, DraftData> {
  const out = new Map(drafts);
  for (const ch of changes) {
    const day = dayOf(ch.caseId);
    let d = draftOf(out, day, stamp.at);
    if (ch.fields.plannedOn !== undefined) d = setCaseField(d, ch.caseId, 'plannedOn', ch.fields.plannedOn, stamp);
    if (ch.fields.listPosition !== undefined) d = setCaseField(d, ch.caseId, 'listPosition', ch.fields.listPosition, stamp);
    out.set(day, d);
  }
  return out;
}

type Placed = Pick<CaseItem, 'id' | 'plannedOn' | 'room' | 'listPosition' | 'createdAt' | 'standby' | 'cancelledAt' | 'status'>;

const roomKey = (r: string | null | undefined) => r?.trim() || '';
const byListOrder = (a: Placed, b: Placed) =>
  (a.listPosition ?? Number.MAX_SAFE_INTEGER) - (b.listPosition ?? Number.MAX_SAFE_INTEGER) || a.createdAt.localeCompare(b.createdAt);

/** The next free places in a room's day: after the last case there (1 when empty). */
export function placesAfter(shown: readonly Placed[], day: string, room: string | null, count: number): number[] {
  const inRoom = shown.filter((c) => c.plannedOn === day && !c.standby && !c.cancelledAt && roomKey(c.room) === roomKey(room));
  const last = inRoom.reduce((m, c, i) => Math.max(m, c.listPosition ?? i + 1), 0);
  return Array.from({ length: count }, (_, i) => last + i + 1);
}

/** Select several → one day and room: one new case per patient, after what is there. */
export function putSeveral(
  drafts: Drafts,
  shown: readonly Placed[],
  patients: ReadonlyArray<Pick<WaitingInfo, 'id' | 'plannedOperation' | 'plannedMinutes'>>,
  day: string,
  room: string | null,
  stamp: DraftStamp,
  newId: () => string,
): { drafts: Map<string, DraftData>; caseIds: string[] } {
  const out = new Map(drafts);
  const places = placesAfter(shown, day, room, patients.length);
  const caseIds: string[] = [];
  let d = draftOf(out, day, stamp.at);
  patients.forEach((p, i) => {
    const id = newId();
    d = addNewCase(
      d,
      { caseId: id, patientId: p.id, operation: p.plannedOperation?.trim() || SUGGESTED_OPERATION, day, room, listPosition: places[i]!, plannedMinutes: p.plannedMinutes ?? null },
      stamp,
    );
    caseIds.push(id);
  });
  out.set(day, d);
  return { drafts: out, caseIds };
}

/** A case that didn't happen on its day: planned (not started), not cancelled. */
export const didNotHappen = (c: Placed): boolean => c.status === 'planned' && !c.cancelledAt;

/**
 * Move the day's unstarted cases to tomorrow: each room's cases first in tomorrow's room, in the
 * order they had; tomorrow's cases of that room after them. Standby stays standby. Only changes.
 */
export function moveUnstartedToTomorrow(shown: readonly Placed[], day: string, tomorrow = addDays(day, 1)): PlaceChange[] {
  const moving = shown.filter((c) => c.plannedOn === day && didNotHappen(c));
  if (moving.length === 0) return [];
  const out: PlaceChange[] = [];
  const rooms = [...new Set(moving.filter((c) => !c.standby).map((c) => roomKey(c.room)))];
  for (const room of rooms) {
    const first = moving.filter((c) => !c.standby && roomKey(c.room) === room).sort(byListOrder);
    const after = shown.filter((c) => c.plannedOn === tomorrow && !c.standby && !c.cancelledAt && roomKey(c.room) === room).sort(byListOrder);
    [...first, ...after].forEach((c, i) => {
      const fields: PlaceChange['fields'] = {};
      if (c.plannedOn !== tomorrow) fields.plannedOn = tomorrow;
      if (c.listPosition !== i + 1) fields.listPosition = i + 1;
      if (Object.keys(fields).length) out.push({ caseId: c.id, fields });
    });
  }
  for (const c of moving.filter((x) => x.standby)) out.push({ caseId: c.id, fields: { plannedOn: tomorrow } });
  return out;
}

// ─── Order this day ─────────────────────────────────────────────────────────────────────────

export interface OrderOutcome {
  changes: PlaceChange[];
  /** "Youngest first (3) · Started: stays in place". */
  reasons: string;
  /** No dates of birth: the age rules can't order (Q43 sends them to planners online). */
  noAges: boolean;
}

export function orderDay(
  dayItems: readonly CaseItem[],
  ages: ReadonlyMap<string, { dob?: string | null; weightKg?: number | null }>,
  opts: { firstOfMission: boolean; settings: CaseSettings; day: string },
): OrderOutcome {
  const rooms = new Map<string, CaseItem[]>();
  for (const c of dayItems) {
    if (c.plannedOn !== opts.day) continue;
    const k = roomKey(c.room);
    rooms.set(k, [...(rooms.get(k) ?? []), c]);
  }
  const planned = dayItems.filter((c) => c.plannedOn === opts.day && c.status === 'planned' && !c.cancelledAt && !c.standby);
  if (planned.length > 1 && !planned.some((c) => ages.get(c.patientId)?.dob)) return { changes: [], reasons: '', noAges: true };
  const changes: PlaceChange[] = [];
  const why = new Map<string, number>();
  for (const list of rooms.values()) {
    const out = orderRoomDay(
      list.map((c) => ({
        id: c.id,
        status: c.status,
        standby: c.standby,
        cancelled: !!c.cancelledAt,
        listPosition: c.listPosition,
        createdAt: c.createdAt,
        dob: ages.get(c.patientId)?.dob ?? null,
        weightKg: ages.get(c.patientId)?.weightKg ?? null,
      })),
      { firstOfMission: opts.firstOfMission, settings: opts.settings, day: opts.day },
    );
    for (const r of out) {
      const c = list.find((x) => x.id === r.id);
      if (!c || c.status !== 'planned') continue;
      why.set(r.reason, (why.get(r.reason) ?? 0) + 1);
      if (c.listPosition !== r.listPosition) changes.push({ caseId: c.id, fields: { listPosition: r.listPosition } });
    }
  }
  const reasons = [...why.entries()].map(([r, n]) => (n > 1 ? `${r} (${n})` : r)).join(' · ');
  return { changes, reasons, noAges: false };
}

// ─── Room teams ─────────────────────────────────────────────────────────────────────────────

/** Set or clear one role of a room's team in the day's draft (the later stamp wins on merge). */
export function setTeamSlot(draft: DraftData | null | undefined, room: string, role: RoomTeamRole, slot: DraftTeamSlot | null, stamp: DraftStamp): DraftData {
  const d = draft ?? emptyDraft(stamp.at);
  const teams = { ...(d.roomTeams ?? {}) };
  const cur = teams[room] ?? { slots: {}, stamps: {} };
  teams[room] = { slots: { ...cur.slots, [role]: slot }, stamps: { ...cur.stamps, [role]: stamp } };
  return { ...d, roomTeams: teams };
}

/** The day's teams after its draft. `live` are the published slots of that day. */
export const teamsForDay = (live: readonly PlanTeamSlot[], draft: DraftData | null | undefined): PlanTeamSlot[] => applyDraftTeams(live, draft);

/** True when the draft changes this room's team. */
export const teamDrafted = (draft: DraftData | null | undefined, room: string): boolean => {
  const t = draft?.roomTeams?.[room];
  return !!t && Object.keys(t.slots).length > 0;
};

/** One room's team on a day as the shared one-role check reads it. */
function byRole(slots: readonly PlanTeamSlot[], room: string): TeamByRole {
  const out: TeamByRole = {};
  for (const s of slots) if (s.room === room) out[s.role] = { userId: s.userId, localStaffId: s.localStaffId, name: s.name };
  return out;
}

/** A role that wasn't set or copied because the person holds another role of that room's team. */
export interface TeamSkip extends TeamDuplicate {
  room: string;
}

const roleWord = (r: RoomTeamRole) => TEAM_ROLE_WORDS[r].toLowerCase();

/**
 * Why this person can't take `role` in the room's team that day (one person, one role, S2d), in
 * the server's words, or null when they can. `slots` are the day's teams after its draft.
 */
export function teamRoleRefusal(slots: readonly PlanTeamSlot[], room: string, role: RoomTeamRole, person: DraftTeamSlot | null): string | null {
  if (!person) return null;
  const out = applyTeamChanges(byRole(slots, room), { [role]: { userId: person.userId ?? null, localStaffId: person.localStaffId ?? null, name: person.name } });
  const d = out.skipped[0];
  return d ? `${d.name} is already the ${roleWord(d.heldAs)} of ${room} that day, so not the ${roleWord(d.role)} too.` : null;
}

/** "Omar Khalil is already the surgeon of OR 1, so wasn't added as assistant." */
export function skipLine(s: TeamSkip): string {
  return `${s.name} is already the ${roleWord(s.heldAs)} of ${s.room}, so wasn't added as ${roleWord(s.role)}.`;
}

/** Room team places the day names one person twice in (after its draft): publish would refuse. */
export function teamDoubles(slots: readonly PlanTeamSlot[]): TeamSkip[] {
  const rooms = [...new Set(slots.map((s) => s.room))];
  return rooms.flatMap((room) => teamDuplicates(byRole(slots, room)).map((d) => ({ room, ...d })));
}

/**
 * "Same team as yesterday": the nearest earlier day that has a team (after its draft), copied
 * role by role into this day's draft for the rooms asked (all of that day's rooms by default).
 * `current` is this day's teams after its draft: a role whose person already holds another role
 * of that room's team is skipped and listed (one person, one role, as the server's copy).
 * Answers the day copied from, or null when there was nothing to copy.
 */
export function copyEarlierTeams(
  day: string,
  teamsByDay: ReadonlyMap<string, readonly PlanTeamSlot[]>,
  draft: DraftData | null | undefined,
  stamp: DraftStamp,
  current: readonly PlanTeamSlot[] = [],
  rooms?: readonly string[],
): { draft: DraftData; copiedFrom: string | null; copied: number; skipped: TeamSkip[] } {
  const earlier = [...teamsByDay.entries()].filter(([d, slots]) => d < day && slots.length > 0).sort((a, b) => b[0].localeCompare(a[0]))[0];
  let next = draft ?? emptyDraft(stamp.at);
  if (!earlier) return { draft: next, copiedFrom: null, copied: 0, skipped: [] };
  let copied = 0;
  const skipped: TeamSkip[] = [];
  const earlierRooms = [...new Set(earlier[1].map((s) => s.room))].filter((r) => !rooms || rooms.includes(r));
  for (const room of earlierRooms) {
    const changes: Partial<Record<RoomTeamRole, DraftTeamSlot>> = {};
    for (const s of earlier[1]) if (s.room === room) changes[s.role] = { userId: s.userId, localStaffId: s.localStaffId, name: s.name };
    const out = applyTeamChanges(byRole(current, room), changes);
    skipped.push(...out.skipped.map((d) => ({ room, ...d })));
    for (const role of ROOM_TEAM_ROLES) {
      const p = out.kept[role];
      if (!p) continue;
      next = setTeamSlot(next, room, role, p, stamp);
      copied += 1;
    }
  }
  return { draft: next, copiedFrom: earlier[0], copied, skipped };
}

/**
 * What a case will take from its room's team when the day is published: one person per team
 * role it has nobody in (the server's `teamFillFor`). Shown on the card; nothing is written.
 */
export function teamFillOf(c: CaseItem, slots: readonly PlanTeamSlot[]): TeamFillAdd[] {
  if (c.status !== 'planned' || c.cancelledAt || !c.plannedOn || !c.room) return [];
  const team = slots.filter((s) => s.room === c.room!.trim());
  if (team.length === 0) return [];
  const people = c.assignments.filter((a) => isLive(a) || (a.state === 'asked' && !a.removedAt)).map((a) => ({ userId: a.userId, role: a.role }));
  return teamFillFor(people, team);
}

export const TEAM_ROLE_WORDS: Record<RoomTeamRole, string> = { surgeon: 'Surgeon', anesthesia: 'Anesthesia', assistant: 'Assistant' };

export { ROOM_TEAM_ROLES };

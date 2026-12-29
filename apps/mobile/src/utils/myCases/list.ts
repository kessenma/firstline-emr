// apps/mobile/src/utils/myCases/list.ts
// The case list as the phone shows it (D9, D14, D17; contract: GET /cases): synced cases with
// their people, calls and gaps, a planner's draft laid over them, sorted by room and order, and
// the filters of My cases and the Theatre list. Works on the synced rows alone (offline).
// Pure: no React Native imports.

import {
  addDays,
  applyDraft,
  gapsOf,
  initialsOf,
  type AssignmentRole,
  type AssignmentRow,
  type CallGap,
  type CallRow,
  type DraftData,
  type PlanAssignment,
  type PlanCase,
} from '@firstline/shared/my-cases';
import type { PhoneCase } from './rows';

export interface PatientNames {
  firstName: string;
  lastName: string;
  status: string | null;
  specialties?: string[];
  missionId?: string | null;
}

export interface CaseItem extends PhoneCase {
  initials: string;
  patientName: string;
  patientStatus: string | null;
  /** Live, asked, and taken-off rows (so a list can say who took someone off). */
  assignments: AssignmentRow[];
  openCalls: CallRow[];
  gaps: CallGap[];
  /** Unconfirmed and its day is today or past (D17). */
  toConfirm: boolean;
  /** The draft changes this case (planner's view only). */
  inDraft: boolean;
  /** Made in the draft, not on the server yet. */
  newInDraft: boolean;
}

/**
 * The mission My cases is about: the one of the person's case today (by that mission's own
 * day), else their first case's, else the active mission, else the first one. Its time zone
 * decides what "Today" is, as on the Theatre list and for Start case: a phone in another zone
 * (a volunteer's own, or a simulator) no longer calls the mission's today "Tomorrow".
 */
export function viewMission(
  mine: ReadonlyArray<{ missionId: string | null; plannedOn: string | null }>,
  missions: ReadonlyArray<{ id: string; status: string | null }>,
  todayOf: (missionId: string | null) => string,
): string | null {
  return (
    mine.find((i) => i.plannedOn === todayOf(i.missionId))?.missionId ??
    mine[0]?.missionId ??
    missions.find((m) => m.status === 'active')?.id ??
    missions[0]?.id ??
    null
  );
}

export const isLive = (a: Pick<AssignmentRow, 'state' | 'publishedAt' | 'removedAt'>): boolean =>
  a.state === 'on' && !!a.publishedAt && !a.removedAt;

export const isDone = (c: Pick<PhoneCase, 'status'>): boolean => c.status === 'recovery' || c.status === 'signed';

/** Builds the list items from the synced rows. `today` is the mission's day (D9). */
export function buildItems(input: {
  cases: readonly PhoneCase[];
  assignments: readonly AssignmentRow[];
  calls: readonly CallRow[];
  patients: ReadonlyMap<string, PatientNames>;
  today: string;
}): CaseItem[] {
  const byCase = new Map<string, AssignmentRow[]>();
  for (const a of input.assignments) {
    const list = byCase.get(a.caseId);
    if (list) list.push(a);
    else byCase.set(a.caseId, [a]);
  }
  const callsByCase = new Map<string, CallRow[]>();
  for (const c of input.calls) {
    if (c.closedAt) continue;
    const list = callsByCase.get(c.caseId);
    if (list) list.push(c);
    else callsByCase.set(c.caseId, [c]);
  }
  return input.cases.map((c) => {
    const p = input.patients.get(c.patientId);
    const rows = byCase.get(c.id) ?? [];
    const liveRoles = rows.filter(isLive).map((a) => a.role);
    return {
      ...c,
      initials: initialsOf(p?.firstName, p?.lastName),
      patientName: p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '',
      patientStatus: p?.status ?? null,
      assignments: rows,
      openCalls: callsByCase.get(c.id) ?? [],
      gaps: c.cancelledAt || c.status !== 'planned' ? [] : gapsOf(liveRoles),
      toConfirm: !c.confirmedAt && !!c.plannedOn && c.plannedOn <= input.today && c.status === 'planned',
      inDraft: false,
      newInDraft: false,
    };
  });
}

const planOf = (c: CaseItem): PlanCase => ({
  id: c.id,
  patientId: c.patientId,
  operation: c.operation,
  hospital: c.hospital,
  plannedOn: c.plannedOn,
  room: c.room,
  listPosition: c.listPosition,
  plannedMinutes: c.plannedMinutes,
  standby: c.standby,
  cancelledAt: c.cancelledAt,
  cancelReason: c.cancelReason,
  status: c.status,
});

const planAssignmentOf = (a: AssignmentRow): PlanAssignment => ({
  id: a.id,
  caseId: a.caseId,
  userId: a.userId,
  name: a.name,
  localStaffId: a.localStaffId,
  role: a.role,
  state: a.state,
  publishedAt: a.publishedAt,
  removedAt: a.removedAt,
});

/**
 * The day as it will look after Publish (applyDraft, the server's own function), for the
 * planner's view. Cases and people the draft adds are marked; names for people come from the
 * draft (or `nameOf` for accounts).
 */
export function itemsWithDraft(
  items: readonly CaseItem[],
  draft: DraftData | null,
  ctx: {
    now: string;
    day: string;
    today: string;
    patients: ReadonlyMap<string, PatientNames>;
    nameOf?: (userId: string) => string | null;
    missionId: string | null;
  },
): CaseItem[] {
  if (!draft) return [...items];
  const applied = applyDraft(items.map(planOf), items.flatMap((i) => i.assignments.map(planAssignmentOf)), draft, ctx.now);
  const before = new Map(items.map((i) => [i.id, i]));
  const touched = new Set([...Object.keys(draft.cases), ...Object.values(draft.assignments).map((a) => a.caseId)]);
  const beforeAssignments = new Map(items.flatMap((i) => i.assignments).map((a) => [a.id, a]));
  const byCase = new Map<string, AssignmentRow[]>();
  for (const a of applied.assignments) {
    const old = beforeAssignments.get(a.id);
    const row: AssignmentRow = old
      ? { ...old, state: a.state, role: a.role, publishedAt: a.publishedAt, removedAt: a.removedAt }
      : {
          id: a.id,
          caseId: a.caseId,
          patientId: '',
          missionId: ctx.missionId,
          userId: a.userId,
          name: a.name || (a.userId ? ctx.nameOf?.(a.userId) ?? '' : ''),
          localStaffId: a.localStaffId,
          role: a.role,
          state: a.state,
          via: 'planner',
          addedById: null,
          addedByName: null,
          publishedAt: a.publishedAt,
          removedAt: a.removedAt,
          removedByName: null,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        };
    const list = byCase.get(a.caseId);
    if (list) list.push(row);
    else byCase.set(a.caseId, [row]);
  }
  return applied.cases.map((c) => {
    const old = before.get(c.id);
    const p = ctx.patients.get(c.patientId);
    const rows = byCase.get(c.id) ?? [];
    const base: CaseItem = old ?? {
      id: c.id,
      patientId: c.patientId,
      missionId: ctx.missionId,
      operation: c.operation,
      hospital: c.hospital,
      status: 'planned',
      plannedOn: c.plannedOn ?? ctx.day,
      room: null,
      listPosition: null,
      plannedMinutes: null,
      standby: false,
      confirmedAt: null,
      confirmedByName: null,
      cancelledAt: null,
      cancelledByName: null,
      cancelReason: null,
      createdById: null,
      createdAt: ctx.now,
      initials: initialsOf(p?.firstName, p?.lastName),
      patientName: p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '',
      patientStatus: p?.status ?? null,
      assignments: [],
      openCalls: [],
      gaps: [],
      toConfirm: false,
      inDraft: false,
      newInDraft: true,
    };
    const plannedOn = c.plannedOn ?? base.plannedOn ?? ctx.day;
    const merged: CaseItem = {
      ...base,
      operation: c.operation,
      hospital: c.hospital,
      plannedOn,
      room: c.room,
      listPosition: c.listPosition,
      plannedMinutes: c.plannedMinutes,
      standby: c.standby,
      cancelledAt: c.cancelledAt,
      cancelReason: c.cancelReason,
      assignments: rows,
      // A case an earlier day's draft changed stays marked (itemsWithDrafts lays several).
      inDraft: touched.has(c.id) || base.inDraft,
    };
    const liveRoles = rows.filter(isLive).map((a) => a.role);
    merged.gaps = merged.cancelledAt || merged.status !== 'planned' ? [] : gapsOf(liveRoles);
    merged.toConfirm = !merged.newInDraft && !merged.confirmedAt && !!plannedOn && plannedOn <= ctx.today && merged.status === 'planned';
    return merged;
  });
}

/**
 * Every day's draft laid over the list in day order (round 2: Suggest a plan and "move what
 * didn't happen to tomorrow" write into several days' drafts; a case moved by one day's draft
 * shows on the day it moves to). `items` should hold every case the drafts may touch.
 */
export function itemsWithDrafts(
  items: readonly CaseItem[],
  drafts: ReadonlyArray<{ day: string; data: DraftData }>,
  ctx: Omit<Parameters<typeof itemsWithDraft>[2], 'day'>,
): CaseItem[] {
  let out: CaseItem[] = [...items];
  for (const d of [...drafts].sort((a, b) => a.day.localeCompare(b.day))) out = itemsWithDraft(out, d.data, { ...ctx, day: d.day });
  return out;
}

/** Room order: named rooms A→Z, then cases without a room. */
const roomKey = (room: string | null) => (room ? `0${room.toLowerCase()}` : '1');

/** One day's order: room, then standby last, then list position, then when it was made. */
export function sortForDay<T extends Pick<PhoneCase, 'room' | 'standby' | 'listPosition' | 'createdAt' | 'plannedOn'>>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    const day = (a.plannedOn ?? '9999').localeCompare(b.plannedOn ?? '9999');
    if (day) return day;
    const r = roomKey(a.room).localeCompare(roomKey(b.room));
    if (r) return r;
    if (a.standby !== b.standby) return a.standby ? 1 : -1;
    const pa = a.listPosition ?? Number.MAX_SAFE_INTEGER;
    const pb = b.listPosition ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export interface RoomGroup<T> {
  room: string | null;
  items: T[];
}

/** Sorted items grouped by room (null room last), in the order sortForDay gives. */
export function groupByRoom<T extends Pick<PhoneCase, 'room' | 'standby' | 'listPosition' | 'createdAt' | 'plannedOn'>>(
  items: readonly T[],
): RoomGroup<T>[] {
  const out: RoomGroup<T>[] = [];
  for (const item of sortForDay(items)) {
    const last = out[out.length - 1];
    if (last && last.room === item.room) last.items.push(item);
    else out.push({ room: item.room, items: [item] });
  }
  return out;
}

export interface DayGroup<T> {
  day: string | null;
  items: T[];
}

export function groupByDay<T extends Pick<PhoneCase, 'room' | 'standby' | 'listPosition' | 'createdAt' | 'plannedOn'>>(
  items: readonly T[],
): DayGroup<T>[] {
  const out: DayGroup<T>[] = [];
  for (const item of sortForDay(items)) {
    const last = out[out.length - 1];
    if (last && last.day === item.plannedOn) last.items.push(item);
    else out.push({ day: item.plannedOn, items: [item] });
  }
  return out;
}

export type CaseView = 'today' | 'tomorrow' | 'week' | 'mission';

/** The days a view covers (inclusive). `mission` covers every day. */
export function viewRange(view: CaseView, today: string): { from: string | null; to: string | null } {
  switch (view) {
    case 'today':
      return { from: today, to: today };
    case 'tomorrow': {
      const t = addDays(today, 1);
      return { from: t, to: t };
    }
    case 'week':
      return { from: today, to: addDays(today, 6) };
    case 'mission':
      return { from: null, to: null };
  }
}

export function inRange(day: string | null, range: { from: string | null; to: string | null }): boolean {
  if (range.from === null && range.to === null) return true;
  if (!day) return false;
  return (!range.from || day >= range.from) && (!range.to || day <= range.to);
}

export interface MyPlace {
  roles: AssignmentRole[];
  asked: boolean;
  /** Taken off by someone else (shown for the rest of the case's day). */
  takenOffBy: string | null;
}

/** Where `userId` stands on a case: live roles, an ask, or taken off by someone else. */
export function placeOf(item: Pick<CaseItem, 'assignments'>, userId: string): MyPlace {
  const mine = item.assignments.filter((a) => a.userId === userId);
  const live = mine.filter(isLive);
  const asked = mine.some((a) => a.state === 'asked' && !a.removedAt);
  const off = live.length === 0 && !asked ? mine.find((a) => a.removedAt && a.publishedAt) : undefined;
  return {
    roles: live.map((a) => a.role),
    asked,
    takenOffBy: off ? off.removedByName ?? 'someone' : null,
  };
}

/** Cases on My cases: the account is on them, asked for them, or was taken off them. */
export function isMine(item: Pick<CaseItem, 'assignments'>, userId: string): boolean {
  const p = placeOf(item, userId);
  return p.roles.length > 0 || p.asked || p.takenOffBy !== null;
}

export type StatusFilter = 'all' | 'planned' | 'running' | 'done' | 'cancelled';

export interface CaseFilters {
  room: string | null;
  myRole: AssignmentRole | null;
  status: StatusFilter;
}

export const NO_FILTERS: CaseFilters = { room: null, myRole: null, status: 'all' };

export function filterCount(f: CaseFilters): number {
  return (f.room ? 1 : 0) + (f.myRole ? 1 : 0) + (f.status !== 'all' ? 1 : 0);
}

export function applyFilters(items: readonly CaseItem[], f: CaseFilters, userId: string): CaseItem[] {
  return items.filter((i) => {
    if (f.room && i.room !== f.room) return false;
    if (f.myRole && !placeOf(i, userId).roles.includes(f.myRole)) return false;
    switch (f.status) {
      case 'planned':
        return i.status === 'planned' && !i.cancelledAt;
      case 'running':
        return i.status === 'running';
      case 'done':
        return isDone(i);
      case 'cancelled':
        return !!i.cancelledAt;
      default:
        return true;
    }
  });
}

/** Splits a list into the cases still ahead and the Done fold (recovery, signed). */
export function splitDone<T extends Pick<PhoneCase, 'status'>>(items: readonly T[]): { open: T[]; done: T[] } {
  const open: T[] = [];
  const done: T[] = [];
  for (const i of items) (isDone(i) ? done : open).push(i);
  return { open, done };
}

/** "Surgeon: Amira Haddad · Anesthesia: Local staff Omar" for a row (live and asked people). */
export function peopleLine(item: Pick<CaseItem, 'assignments'>, words: Record<AssignmentRole, string>): string {
  const parts: string[] = [];
  for (const a of item.assignments) {
    if (a.removedAt) continue;
    const who = a.name || 'Unnamed';
    parts.push(`${words[a.role]}: ${who}${a.state === 'asked' ? ' (asked for)' : ''}`);
  }
  return parts.join(' · ');
}

/** The planned start time of each case in a room, from 08:00 and the planned minutes before it. */
export function plannedStarts(roomItems: readonly Pick<PhoneCase, 'id' | 'plannedMinutes' | 'standby' | 'cancelledAt'>[], startMinutes = 8 * 60): Map<string, string> {
  const out = new Map<string, string>();
  let at = startMinutes;
  for (const i of roomItems) {
    if (i.cancelledAt || i.standby) continue;
    const h = Math.floor(at / 60) % 24;
    const m = at % 60;
    out.set(i.id, `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    if (!i.plannedMinutes) break; // later times are unknown
    at += i.plannedMinutes;
  }
  return out;
}

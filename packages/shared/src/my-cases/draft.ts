// packages/shared/src/my-cases/draft.ts
// A planner's draft of one mission day (D4; contract: The draft). The draft is a set of changes
// over the live list, each stamped with who made it and when. Saves merge field by field (the
// later stamp wins), Publish applies the changes in one transaction, and the same `applyDraft`
// shows the day as it will look while the planner edits (web and phone, offline included).

import {
  ASSIGNMENT_ROLES,
  isUuid,
  MY_CASES_LIMITS,
  ROOM_TEAM_ROLES,
  type AssignmentRole,
  type RoomTeamRole,
} from './api';
import { isValidDay } from './days';

export interface DraftStamp {
  /** Account id of who made the change. */
  by: string;
  byName: string;
  /** ISO time of the change, by the editing device's clock. */
  at: string;
}

export interface DraftCaseFields {
  plannedOn?: string;
  room?: string | null;
  listPosition?: number | null;
  plannedMinutes?: number | null;
  standby?: boolean;
  operation?: string;
}

export type DraftCaseField = keyof DraftCaseFields;
export const DRAFT_CASE_FIELDS: readonly DraftCaseField[] = [
  'plannedOn',
  'room',
  'listPosition',
  'plannedMinutes',
  'standby',
  'operation',
];

export interface DraftCaseChange {
  /**
   * Only for a case made in the draft: it is created on Publish with this id. `reasons` (round
   * 2, Q42): short lines saying why a suggestion put it here; Publish drops them.
   */
  new?: { patientId: string; operation: string; hospital?: string | null; reasons?: string[]; stamp: DraftStamp };
  fields: DraftCaseFields;
  stamps: Partial<Record<DraftCaseField, DraftStamp>>;
  cancel?: { reason: string; stamp: DraftStamp } | null;
}

/** Q42: at most this many reasons per new case, each at most this long. */
export const DRAFT_REASONS_LIMITS = { count: 5, length: 120 } as const;

/** One person in a drafted room team (round 2, Q37). */
export interface DraftTeamSlot {
  userId?: string | null;
  localStaffId?: string | null;
  name: string;
}

/** A room's team changes in the draft, by role; `null` clears the role on Publish. */
export interface DraftRoomTeamChange {
  slots: Partial<Record<RoomTeamRole, DraftTeamSlot | null>>;
  stamps: Partial<Record<RoomTeamRole, DraftStamp>>;
}

export type DraftAssignmentOp = 'add' | 'accept' | 'remove';

export interface DraftAssignmentChange {
  op: DraftAssignmentOp;
  caseId: string;
  userId?: string | null;
  name?: string;
  localStaffId?: string | null;
  role?: AssignmentRole;
  stamp: DraftStamp;
}

export interface DraftData {
  version: 1;
  /** Server time the draft was started or rebased; the publish conflict check compares to it. */
  baseAt: string;
  cases: Record<string, DraftCaseChange>;
  assignments: Record<string, DraftAssignmentChange>;
  /** Round 2 (Q37): room team changes by room name. Absent in drafts saved before round 2. */
  roomTeams?: Record<string, DraftRoomTeamChange>;
}

export function emptyDraft(baseAt: string): DraftData {
  return { version: 1, baseAt, cases: {}, assignments: {} };
}

const laterOf = (a: DraftStamp | undefined, b: DraftStamp | undefined): 'a' | 'b' => {
  if (!a) return 'b';
  if (!b) return 'a';
  return Date.parse(b.at) > Date.parse(a.at) ? 'b' : 'a';
};

const stampAfter = (s: DraftStamp | undefined | null, seen: number): boolean =>
  !!s && Date.parse(s.at) > seen;

function newestStampOfCase(c: DraftCaseChange): DraftStamp | undefined {
  let best: DraftStamp | undefined = c.new?.stamp;
  for (const s of Object.values(c.stamps)) if (laterOf(best, s) === 'b') best = s;
  if (c.cancel?.stamp && laterOf(best, c.cancel.stamp) === 'b') best = c.cancel.stamp;
  return best;
}

/**
 * Merge a saved draft into the stored one. Per field, cancel, new case and assignment the later
 * stamp wins. A key only in `stored` survives when its stamp is later than `seenEditedAt` (someone
 * else added it after the saver last saw the draft); otherwise the saver removed it.
 * `seenEditedAt` null means the saver never saw a stored draft: everything stored survives.
 */
export function mergeDrafts(
  stored: DraftData | null,
  incoming: DraftData,
  seenEditedAt: string | null,
): DraftData {
  if (!stored) return incoming;
  const seen = seenEditedAt ? Date.parse(seenEditedAt) : Number.NEGATIVE_INFINITY;
  const out: DraftData = {
    version: 1,
    baseAt: Date.parse(incoming.baseAt) > Date.parse(stored.baseAt) ? incoming.baseAt : stored.baseAt,
    cases: {},
    assignments: {},
  };

  const caseIds = new Set([...Object.keys(stored.cases), ...Object.keys(incoming.cases)]);
  for (const id of caseIds) {
    const s = stored.cases[id];
    const i = incoming.cases[id];
    if (s && !i) {
      if (stampAfter(newestStampOfCase(s), seen)) out.cases[id] = s;
      continue;
    }
    if (i && !s) {
      out.cases[id] = i;
      continue;
    }
    if (!s || !i) continue;
    const merged: DraftCaseChange = { fields: {}, stamps: {} };
    // New case: the later description wins.
    if (s.new || i.new) merged.new = laterOf(s.new?.stamp, i.new?.stamp) === 'b' ? i.new : s.new;
    for (const f of DRAFT_CASE_FIELDS) {
      const sHas = f in s.fields;
      const iHas = f in i.fields;
      let pick: 's' | 'i' | null = null;
      if (sHas && iHas) pick = laterOf(s.stamps[f], i.stamps[f]) === 'b' ? 'i' : 's';
      else if (iHas) pick = 'i';
      else if (sHas) pick = stampAfter(s.stamps[f], seen) ? 's' : null;
      if (pick) {
        const src = pick === 's' ? s : i;
        (merged.fields as Record<string, unknown>)[f] = src.fields[f];
        const st = src.stamps[f];
        if (st) merged.stamps[f] = st;
      }
    }
    if (s.cancel !== undefined || i.cancel !== undefined) {
      if (i.cancel !== undefined && s.cancel !== undefined) {
        merged.cancel = laterOf(s.cancel?.stamp, i.cancel?.stamp) === 'b' ? i.cancel : s.cancel;
      } else if (i.cancel !== undefined) {
        merged.cancel = i.cancel;
      } else if (stampAfter(s.cancel?.stamp, seen)) {
        merged.cancel = s.cancel;
      }
    }
    out.cases[id] = merged;
  }

  const aIds = new Set([...Object.keys(stored.assignments), ...Object.keys(incoming.assignments)]);
  for (const id of aIds) {
    const s = stored.assignments[id];
    const i = incoming.assignments[id];
    if (s && i) out.assignments[id] = laterOf(s.stamp, i.stamp) === 'b' ? i : s;
    else if (i) out.assignments[id] = i;
    else if (s && stampAfter(s.stamp, seen)) out.assignments[id] = s;
  }

  // Room teams (round 2): per room and role, as per case field.
  const sTeams = stored.roomTeams ?? {};
  const iTeams = incoming.roomTeams ?? {};
  const rooms = new Set([...Object.keys(sTeams), ...Object.keys(iTeams)]);
  const teams: Record<string, DraftRoomTeamChange> = {};
  for (const room of rooms) {
    const s = sTeams[room] ?? { slots: {}, stamps: {} };
    const i = iTeams[room] ?? { slots: {}, stamps: {} };
    const merged: DraftRoomTeamChange = { slots: {}, stamps: {} };
    for (const role of ROOM_TEAM_ROLES) {
      const sHas = role in s.slots;
      const iHas = role in i.slots;
      let pick: 's' | 'i' | null = null;
      if (sHas && iHas) pick = laterOf(s.stamps[role], i.stamps[role]) === 'b' ? 'i' : 's';
      else if (iHas) pick = 'i';
      else if (sHas) pick = stampAfter(s.stamps[role], seen) ? 's' : null;
      if (pick) {
        const src = pick === 's' ? s : i;
        merged.slots[role] = src.slots[role] ?? null;
        const st = src.stamps[role];
        if (st) merged.stamps[role] = st;
      }
    }
    if (Object.keys(merged.slots).length) teams[room] = merged;
  }
  if (Object.keys(teams).length) out.roomTeams = teams;
  return out;
}

/**
 * How many changes the Publish bar shows, counted as publish counts them: a new case is one,
 * an existing case one per field set and one for a cancel, each person change one.
 */
export function draftChangeCount(draft: DraftData | null | undefined): number {
  if (!draft) return 0;
  let n = 0;
  for (const c of Object.values(draft.cases)) {
    // A new case is one change, its fields and a cancel included: publish counts it once too.
    if (c.new) {
      n += 1;
      continue;
    }
    n += Object.keys(c.fields).length;
    if (c.cancel) n += 1;
  }
  // Room teams (round 2): each role set or cleared is one change.
  for (const t of Object.values(draft.roomTeams ?? {})) n += Object.keys(t.slots).length;
  return n + Object.keys(draft.assignments).length;
}

export const isDraftEmpty = (draft: DraftData | null | undefined): boolean => draftChangeCount(draft) === 0;

/** Every case the draft touches (fields, cancel, people). */
export function draftTouchedCases(draft: DraftData): string[] {
  const ids = new Set(Object.keys(draft.cases));
  for (const a of Object.values(draft.assignments)) ids.add(a.caseId);
  return [...ids];
}

// ── Applying ───────────────────────────────────────────────────────────────────────────────

/** The live columns of a case that a draft can change. */
export interface PlanCase {
  id: string;
  patientId: string;
  operation: string;
  hospital: string | null;
  plannedOn: string | null;
  room: string | null;
  listPosition: number | null;
  plannedMinutes: number | null;
  standby: boolean;
  cancelledAt: string | null;
  cancelReason: string | null;
  status: string;
}

export interface PlanAssignment {
  id: string;
  caseId: string;
  userId: string | null;
  name: string;
  localStaffId: string | null;
  role: AssignmentRole;
  state: 'asked' | 'on';
  publishedAt: string | null;
  removedAt: string | null;
}

export interface AppliedDay {
  cases: PlanCase[];
  assignments: PlanAssignment[];
  /** Changes that could not apply (a case that is gone or started, an ask that was withdrawn). */
  skipped: Array<{ key: string; why: string }>;
}

/**
 * The list after the draft. `now` stamps cancels, accepts and adds. Pure: the inputs are not
 * changed. A case that is no longer `planned` keeps its live plan (its changes are skipped).
 */
export function applyDraft(
  liveCases: readonly PlanCase[],
  liveAssignments: readonly PlanAssignment[],
  draft: DraftData,
  now: string,
): AppliedDay {
  const skipped: AppliedDay['skipped'] = [];
  const cases = new Map(liveCases.map((c) => [c.id, { ...c }]));
  for (const [id, change] of Object.entries(draft.cases)) {
    let c = cases.get(id);
    if (!c && change.new) {
      c = {
        id,
        patientId: change.new.patientId,
        operation: change.new.operation,
        hospital: change.new.hospital ?? null,
        plannedOn: null,
        room: null,
        listPosition: null,
        plannedMinutes: null,
        standby: false,
        cancelledAt: null,
        cancelReason: null,
        status: 'planned',
      };
      cases.set(id, c);
    }
    if (!c) {
      skipped.push({ key: `case:${id}`, why: 'The case is no longer there.' });
      continue;
    }
    if (c.status !== 'planned') {
      skipped.push({ key: `case:${id}`, why: 'The case has started.' });
      continue;
    }
    for (const f of DRAFT_CASE_FIELDS) {
      if (f in change.fields) (c as unknown as Record<string, unknown>)[f] = change.fields[f];
    }
    if (change.cancel && !c.cancelledAt) {
      c.cancelledAt = now;
      c.cancelReason = change.cancel.reason;
    }
  }

  const assignments = new Map(liveAssignments.map((a) => [a.id, { ...a }]));
  for (const [id, change] of Object.entries(draft.assignments)) {
    const caseRow = cases.get(change.caseId);
    if (!caseRow) {
      skipped.push({ key: `assignment:${id}`, why: 'The case is no longer there.' });
      continue;
    }
    const a = assignments.get(id);
    if (change.op === 'add') {
      if (a) continue; // already added (the same draft published twice)
      if (!change.role) {
        skipped.push({ key: `assignment:${id}`, why: 'No role.' });
        continue;
      }
      if (
        change.userId &&
        [...assignments.values()].some(
          (x) => x.caseId === change.caseId && x.userId === change.userId && !x.removedAt,
        )
      ) {
        skipped.push({ key: `assignment:${id}`, why: 'Already on this case.' });
        continue;
      }
      assignments.set(id, {
        id,
        caseId: change.caseId,
        userId: change.userId ?? null,
        name: change.name ?? '',
        localStaffId: change.localStaffId ?? null,
        role: change.role,
        state: 'on',
        publishedAt: now,
        removedAt: null,
      });
    } else if (change.op === 'accept') {
      if (!a || a.removedAt) {
        skipped.push({ key: `assignment:${id}`, why: 'The ask was withdrawn.' });
        continue;
      }
      if (a.state === 'asked' || !a.publishedAt) {
        a.state = 'on';
        a.publishedAt = now;
      }
      if (change.role && change.role !== a.role) a.role = change.role;
    } else if (change.op === 'remove') {
      if (a && !a.removedAt) a.removedAt = now;
    }
  }
  return { cases: [...cases.values()], assignments: [...assignments.values()], skipped };
}

/** A room team slot as live (published) or after a draft (round 2). */
export interface PlanTeamSlot {
  room: string;
  role: RoomTeamRole;
  userId: string | null;
  localStaffId: string | null;
  name: string;
}

/**
 * The day's room teams after the draft: live slots, with each drafted role set or cleared.
 * Pure; answers one entry per room and role that has a person.
 */
export function applyDraftTeams(live: readonly PlanTeamSlot[], draft: DraftData | null | undefined): PlanTeamSlot[] {
  const out = new Map(live.map((s) => [`${s.room}\u0000${s.role}`, { ...s }]));
  for (const [room, change] of Object.entries(draft?.roomTeams ?? {})) {
    for (const role of ROOM_TEAM_ROLES) {
      if (!(role in change.slots)) continue;
      const slot = change.slots[role];
      const key = `${room}\u0000${role}`;
      if (!slot) out.delete(key);
      else out.set(key, { room, role, userId: slot.userId ?? null, localStaffId: slot.localStaffId ?? null, name: slot.name });
    }
  }
  return [...out.values()];
}

// ── Reading a draft sent by a client ───────────────────────────────────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function readStamp(v: unknown): DraftStamp | null {
  if (!isObj(v)) return null;
  if (!isUuid(v.by) || typeof v.at !== 'string' || Number.isNaN(Date.parse(v.at))) return null;
  return { by: v.by, byName: typeof v.byName === 'string' ? v.byName.slice(0, 200) : '', at: v.at };
}

/**
 * A client's draft, checked and copied (unknown keys dropped). Answers the problems found;
 * a draft with problems is refused as a whole (400 `invalid`).
 */
export function readDraftData(value: unknown): { ok: true; draft: DraftData } | { ok: false; details: string[] } {
  const details: string[] = [];
  if (!isObj(value)) return { ok: false, details: ['data must be a draft'] };
  const baseAt = typeof value.baseAt === 'string' && !Number.isNaN(Date.parse(value.baseAt)) ? value.baseAt : null;
  if (!baseAt) details.push('data.baseAt must be a time');
  const out: DraftData = { version: 1, baseAt: baseAt ?? new Date(0).toISOString(), cases: {}, assignments: {} };
  const cases = isObj(value.cases) ? value.cases : {};
  const assignments = isObj(value.assignments) ? value.assignments : {};
  if (Object.keys(cases).length + Object.keys(assignments).length > 2000) details.push('data has too many changes');

  for (const [id, raw] of Object.entries(cases)) {
    if (!isUuid(id) || !isObj(raw)) {
      details.push(`data.cases.${id} is not a case change`);
      continue;
    }
    const change: DraftCaseChange = { fields: {}, stamps: {} };
    if (raw.new !== undefined && raw.new !== null) {
      const n = raw.new as Record<string, unknown>;
      const stamp = readStamp(n?.stamp);
      const op = typeof n?.operation === 'string' ? n.operation.trim() : '';
      if (!isObj(n) || !isUuid(n.patientId) || !op || op.length > MY_CASES_LIMITS.operationLength || !stamp) {
        details.push(`data.cases.${id}.new needs patientId, operation and stamp`);
      } else {
        const reasons = Array.isArray(n.reasons)
          ? (n.reasons as unknown[])
              .filter((r): r is string => typeof r === 'string' && r.trim() !== '')
              .map((r) => r.trim().slice(0, DRAFT_REASONS_LIMITS.length))
              .slice(0, DRAFT_REASONS_LIMITS.count)
          : [];
        if (n.reasons !== undefined && !Array.isArray(n.reasons)) details.push(`data.cases.${id}.new.reasons must be a list`);
        change.new = {
          patientId: n.patientId as string,
          operation: op,
          hospital: typeof n.hospital === 'string' ? n.hospital.slice(0, 255) : null,
          ...(reasons.length ? { reasons } : {}),
          stamp,
        };
      }
    }
    const fields = isObj(raw.fields) ? raw.fields : {};
    const stamps = isObj(raw.stamps) ? raw.stamps : {};
    for (const f of Object.keys(fields)) {
      if (!(DRAFT_CASE_FIELDS as readonly string[]).includes(f)) {
        details.push(`data.cases.${id}.fields.${f} can't be drafted`);
        continue;
      }
      const v = fields[f];
      const stamp = readStamp(stamps[f]);
      if (!stamp) details.push(`data.cases.${id}.stamps.${f} is missing`);
      const okValue =
        (f === 'plannedOn' && isValidDay(v)) ||
        (f === 'room' && (v === null || (typeof v === 'string' && v.length <= MY_CASES_LIMITS.roomLength))) ||
        ((f === 'listPosition' || f === 'plannedMinutes') &&
          (v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MY_CASES_LIMITS.plannedMinutesMax))) ||
        (f === 'standby' && typeof v === 'boolean') ||
        (f === 'operation' && typeof v === 'string' && v.trim() !== '' && v.length <= MY_CASES_LIMITS.operationLength);
      if (!okValue) details.push(`data.cases.${id}.fields.${f} has a wrong value`);
      if (okValue && stamp) {
        (change.fields as Record<string, unknown>)[f] = v;
        change.stamps[f as DraftCaseField] = stamp;
      }
    }
    if (raw.cancel !== undefined) {
      if (raw.cancel === null) change.cancel = null;
      else {
        const c = raw.cancel as Record<string, unknown>;
        const stamp = readStamp(c?.stamp);
        const reason = typeof c?.reason === 'string' ? c.reason.trim() : '';
        if (!stamp || !reason || reason.length > MY_CASES_LIMITS.reasonLength) {
          details.push(`data.cases.${id}.cancel needs a reason and a stamp`);
        } else change.cancel = { reason, stamp };
      }
    }
    out.cases[id] = change;
  }

  for (const [id, raw] of Object.entries(assignments)) {
    if (!isUuid(id) || !isObj(raw)) {
      details.push(`data.assignments.${id} is not an assignment change`);
      continue;
    }
    const stamp = readStamp(raw.stamp);
    const op = raw.op;
    if (op !== 'add' && op !== 'accept' && op !== 'remove') details.push(`data.assignments.${id}.op is wrong`);
    if (!isUuid(raw.caseId)) details.push(`data.assignments.${id}.caseId is wrong`);
    if (!stamp) details.push(`data.assignments.${id}.stamp is missing`);
    const role = raw.role;
    if (role !== undefined && !(ASSIGNMENT_ROLES as readonly string[]).includes(role as string)) {
      details.push(`data.assignments.${id}.role is wrong`);
    }
    if (op === 'add') {
      const hasPerson =
        isUuid(raw.userId) ||
        isUuid(raw.localStaffId) ||
        (typeof raw.name === 'string' && raw.name.trim() !== '');
      if (!hasPerson || role === undefined) details.push(`data.assignments.${id} needs a person and a role`);
    }
    if (raw.userId != null && !isUuid(raw.userId)) details.push(`data.assignments.${id}.userId is wrong`);
    if (raw.localStaffId != null && !isUuid(raw.localStaffId)) details.push(`data.assignments.${id}.localStaffId is wrong`);
    if (stamp && (op === 'add' || op === 'accept' || op === 'remove') && isUuid(raw.caseId)) {
      out.assignments[id] = {
        op,
        caseId: raw.caseId,
        ...(isUuid(raw.userId) ? { userId: raw.userId } : raw.userId === null ? { userId: null } : {}),
        ...(typeof raw.name === 'string' ? { name: raw.name.trim().slice(0, MY_CASES_LIMITS.nameLength) } : {}),
        ...(isUuid(raw.localStaffId) ? { localStaffId: raw.localStaffId } : {}),
        ...(role !== undefined ? { role: role as AssignmentRole } : {}),
        stamp,
      };
    }
  }

  // Room teams (round 2).
  if (value.roomTeams !== undefined) {
    const teams = isObj(value.roomTeams) ? value.roomTeams : null;
    if (!teams) details.push('data.roomTeams must be an object of rooms');
    const outTeams: Record<string, DraftRoomTeamChange> = {};
    for (const [room, raw] of Object.entries(teams ?? {})) {
      const name = room.trim();
      if (!name || name.length > MY_CASES_LIMITS.roomLength || !isObj(raw)) {
        details.push(`data.roomTeams.${room} is not a room team change`);
        continue;
      }
      const slots = isObj(raw.slots) ? raw.slots : {};
      const stamps = isObj(raw.stamps) ? raw.stamps : {};
      const change: DraftRoomTeamChange = { slots: {}, stamps: {} };
      for (const key of Object.keys(slots)) {
        if (!(ROOM_TEAM_ROLES as readonly string[]).includes(key)) {
          details.push(`data.roomTeams.${room}.slots.${key} is not a team role`);
          continue;
        }
        const role = key as RoomTeamRole;
        const stamp = readStamp(stamps[role]);
        if (!stamp) {
          details.push(`data.roomTeams.${room}.stamps.${role} is missing`);
          continue;
        }
        const v = slots[role];
        if (v === null) {
          change.slots[role] = null;
          change.stamps[role] = stamp;
          continue;
        }
        const s = isObj(v) ? v : null;
        const person =
          s &&
          (isUuid(s.userId) || isUuid(s.localStaffId) || (typeof s.name === 'string' && s.name.trim() !== '')) &&
          (s.userId == null || isUuid(s.userId)) &&
          (s.localStaffId == null || isUuid(s.localStaffId));
        if (!s || !person) {
          details.push(`data.roomTeams.${room}.slots.${role} needs a person`);
          continue;
        }
        change.slots[role] = {
          ...(isUuid(s.userId) ? { userId: s.userId } : {}),
          ...(isUuid(s.localStaffId) ? { localStaffId: s.localStaffId } : {}),
          name: typeof s.name === 'string' ? s.name.trim().slice(0, MY_CASES_LIMITS.nameLength) : '',
        };
        change.stamps[role] = stamp;
      }
      if (Object.keys(change.slots).length) outTeams[name] = change;
    }
    if (Object.keys(outTeams).length) out.roomTeams = outTeams;
  }
  return details.length ? { ok: false, details } : { ok: true, draft: out };
}

// apps/mobile/src/utils/myCases/draftEdit.ts
// A planner's edits to one day's draft on the phone (D4; contract: The draft). Each edit returns
// a new DraftData with the change stamped by who made it and when; the server merges saves field
// by field with the same stamps (mergeDrafts). Pure: no React Native imports.

import {
  type AssignmentRole,
  type DraftCaseField,
  type DraftCaseFields,
  type DraftData,
  type DraftStamp,
} from '@firstline/shared/my-cases';

const clone = (d: DraftData): DraftData => JSON.parse(JSON.stringify(d)) as DraftData;

function caseChange(d: DraftData, caseId: string) {
  const existing = d.cases[caseId];
  if (existing) return existing;
  const fresh = { fields: {}, stamps: {} } as DraftData['cases'][string];
  d.cases[caseId] = fresh;
  return fresh;
}

/** Sets one plan field of a case (day, room, order, minutes, standby, operation). */
export function setCaseField<F extends DraftCaseField>(
  draft: DraftData,
  caseId: string,
  field: F,
  value: DraftCaseFields[F],
  stamp: DraftStamp,
): DraftData {
  const d = clone(draft);
  const c = caseChange(d, caseId);
  (c.fields as Record<string, unknown>)[field] = value;
  c.stamps[field] = stamp;
  if (field === 'operation' && c.new && typeof value === 'string') c.new.operation = value;
  return d;
}

/** A new case in the draft, made on Publish with this id (the phone makes the id). */
export function addNewCase(
  draft: DraftData,
  input: {
    caseId: string;
    patientId: string;
    operation: string;
    day: string;
    room: string | null;
    listPosition: number | null;
    plannedMinutes?: number | null;
    /** Round 2: a suggested standby slot. */
    standby?: boolean;
    /** Round 2 (Q42): why Suggest a plan put it here; Publish drops them. */
    reasons?: string[];
  },
  stamp: DraftStamp,
): DraftData {
  const d = clone(draft);
  d.cases[input.caseId] = {
    new: {
      patientId: input.patientId,
      operation: input.operation.trim(),
      hospital: null,
      ...(input.reasons && input.reasons.length ? { reasons: input.reasons } : {}),
      stamp,
    },
    fields: {
      plannedOn: input.day,
      room: input.room,
      listPosition: input.listPosition,
      ...(input.plannedMinutes ? { plannedMinutes: input.plannedMinutes } : {}),
      ...(input.standby ? { standby: true } : {}),
    },
    stamps: {
      plannedOn: stamp,
      room: stamp,
      listPosition: stamp,
      ...(input.plannedMinutes ? { plannedMinutes: stamp } : {}),
      ...(input.standby ? { standby: stamp } : {}),
    },
  };
  return d;
}

/** Cancels a case with a reason; a case made in the same draft is simply dropped. */
export function cancelCase(draft: DraftData, caseId: string, reason: string, stamp: DraftStamp): DraftData {
  const d = clone(draft);
  if (d.cases[caseId]?.new) {
    delete d.cases[caseId];
    for (const [id, a] of Object.entries(d.assignments)) if (a.caseId === caseId) delete d.assignments[id];
    return d;
  }
  caseChange(d, caseId).cancel = { reason: reason.trim(), stamp };
  return d;
}

/** Takes back a cancel that is only in the draft. */
export function undoCancel(draft: DraftData, caseId: string): DraftData {
  const d = clone(draft);
  const c = d.cases[caseId];
  if (!c) return d;
  delete c.cancel;
  if (!c.new && Object.keys(c.fields).length === 0) delete d.cases[caseId];
  return d;
}

/** Puts a person on a case: an account, a local staff name, or a typed name. */
export function addPerson(
  draft: DraftData,
  input: { assignmentId: string; caseId: string; role: AssignmentRole; userId?: string | null; name?: string; localStaffId?: string | null },
  stamp: DraftStamp,
): DraftData {
  const d = clone(draft);
  d.assignments[input.assignmentId] = {
    op: 'add',
    caseId: input.caseId,
    role: input.role,
    ...(input.userId ? { userId: input.userId } : {}),
    ...(input.name ? { name: input.name.trim() } : {}),
    ...(input.localStaffId ? { localStaffId: input.localStaffId } : {}),
    stamp,
  };
  return d;
}

/**
 * Takes a person off a case. A person added in this same draft is dropped from the draft; a
 * live row gets a `remove` change.
 */
export function removePerson(draft: DraftData, assignmentId: string, caseId: string, stamp: DraftStamp): DraftData {
  const d = clone(draft);
  if (d.assignments[assignmentId]?.op === 'add') {
    delete d.assignments[assignmentId];
    return d;
  }
  d.assignments[assignmentId] = { op: 'remove', caseId, stamp };
  return d;
}

/** Accepts an ask (an *asked* row) in the draft. */
export function acceptAsk(draft: DraftData, assignmentId: string, caseId: string, stamp: DraftStamp): DraftData {
  const d = clone(draft);
  d.assignments[assignmentId] = { op: 'accept', caseId, stamp };
  return d;
}

/** Drops one assignment change from the draft (undo). */
export function dropAssignmentChange(draft: DraftData, assignmentId: string): DraftData {
  const d = clone(draft);
  delete d.assignments[assignmentId];
  return d;
}

/**
 * Moves a case up or down within its room: every case of the room gets its new place (1, 2,
 * 3...) written to the draft where it changed. `ordered` is the room's cases in today's order
 * (sortForDay), standby included.
 */
export function moveInRoom(
  draft: DraftData,
  ordered: readonly { id: string; listPosition: number | null }[],
  caseId: string,
  direction: 'up' | 'down',
  stamp: DraftStamp,
): DraftData {
  const ids = ordered.map((o) => o.id);
  const at = ids.indexOf(caseId);
  const to = direction === 'up' ? at - 1 : at + 1;
  if (at < 0 || to < 0 || to >= ids.length) return draft;
  const next = [...ids];
  next.splice(at, 1);
  next.splice(to, 0, caseId);
  let d = draft;
  next.forEach((id, index) => {
    const was = ordered.find((o) => o.id === id)?.listPosition ?? null;
    if (was !== index + 1) d = setCaseField(d, id, 'listPosition', index + 1, stamp);
  });
  return d;
}

/** The next free place at the end of a room's list. */
export function nextPosition(roomItems: readonly { listPosition: number | null }[]): number {
  return roomItems.reduce((max, i) => Math.max(max, i.listPosition ?? 0), 0) + 1;
}

/**
 * Where a case goes when the planner moves it to another room: after the cases already there
 * that day (standby and cancelled ones don't hold a place). Without it the moved case kept its
 * old number, and the room showed two "#1".
 */
export function placeInNewRoom(
  items: readonly { id: string; plannedOn: string | null; room: string | null; listPosition: number | null; standby: boolean; cancelledAt: string | null }[],
  caseId: string,
  day: string | null,
  room: string | null,
): number {
  const key = (r: string | null) => r?.trim() || null;
  return nextPosition(items.filter((i) => i.id !== caseId && i.plannedOn === day && key(i.room) === key(room) && !i.standby && !i.cancelledAt));
}

// apps/web/components/my-cases/draftEdits.ts
//
// A planner's edits as changes to the day's draft (contract: The draft). Pure: each function
// takes a draft and gives a new one; the page saves it with PUT /api/my-cases/drafts. Every
// change carries a stamp (who, when), so two planners' saves merge field by field on the server.
//
// Which day's draft a change belongs to: the case's published day (`draftDayFor`), or the day a
// new case is planned on. A case moved to another day stays in its old day's draft until
// Publish, which is why the pages lay every loaded draft over the list (overlayDrafts).

import {
  emptyDraft,
  type AssignmentRole,
  type CaseListItem,
  type DraftCaseChange,
  type DraftCaseField,
  type DraftCaseFields,
  type DraftData,
  type DraftStamp,
} from "@firstline/shared/my-cases";
import { byListOrder, isLive, NO_ROOM } from "./caseListView";

export function stampOf(userId: string, name: string, now: Date = new Date()): DraftStamp {
  return { by: userId, byName: name, at: now.toISOString() };
}

/** The day whose draft holds changes to this case. */
export function draftDayFor(c: Pick<CaseListItem, "plannedOn">, fallbackDay: string): string {
  return c.plannedOn ?? fallbackDay;
}

function copy(draft: DraftData | null | undefined, baseAt: string): DraftData {
  const d = draft ?? emptyDraft(baseAt);
  return {
    version: 1,
    baseAt: d.baseAt,
    cases: Object.fromEntries(Object.entries(d.cases).map(([k, v]) => [k, { ...v, fields: { ...v.fields }, stamps: { ...v.stamps } }])),
    assignments: { ...d.assignments },
    // Round 2: room team changes ride along untouched (dropping them lost a planner's teams).
    ...(d.roomTeams ? { roomTeams: { ...d.roomTeams } } : {}),
  };
}

function caseChange(d: DraftData, caseId: string): DraftCaseChange {
  const c = d.cases[caseId] ?? { fields: {}, stamps: {} };
  d.cases[caseId] = c;
  return c;
}

function dropIfEmpty(d: DraftData, caseId: string): void {
  const c = d.cases[caseId];
  if (c && !c.new && Object.keys(c.fields).length === 0 && !c.cancel) delete d.cases[caseId];
}

/**
 * Set plan fields of a case. A value equal to the published one takes the field out of the
 * draft (so moving a case back where it was leaves nothing to publish).
 */
export function setFields(
  draft: DraftData | null | undefined,
  live: Pick<CaseListItem, "id"> & Partial<Record<DraftCaseField, unknown>> | null,
  caseId: string,
  fields: DraftCaseFields,
  stamp: DraftStamp,
): DraftData {
  const d = copy(draft, stamp.at);
  const c = caseChange(d, caseId);
  for (const [key, value] of Object.entries(fields) as Array<[DraftCaseField, unknown]>) {
    if (value === undefined) continue;
    const same = !c.new && live && (live[key] ?? null) === (value ?? null);
    if (same) {
      delete (c.fields as Record<string, unknown>)[key];
      delete c.stamps[key];
    } else {
      (c.fields as Record<string, unknown>)[key] = value;
      c.stamps[key] = stamp;
    }
  }
  dropIfEmpty(d, caseId);
  return d;
}

/** A case made in the draft. It is created on Publish with this id. */
export function addNewCase(
  draft: DraftData | null | undefined,
  id: string,
  input: {
    patientId: string;
    operation: string;
    hospital?: string | null;
    plannedOn: string;
    room?: string | null;
    listPosition?: number | null;
    plannedMinutes?: number | null;
    standby?: boolean;
    /** Why a suggestion put it here (round 2, Q42); kept on the draft, dropped by Publish. */
    reasons?: readonly string[];
  },
  stamp: DraftStamp,
): DraftData {
  const d = copy(draft, stamp.at);
  const fields: DraftCaseFields = { plannedOn: input.plannedOn };
  if (input.room) fields.room = input.room;
  if (input.listPosition) fields.listPosition = input.listPosition;
  if (input.plannedMinutes) fields.plannedMinutes = input.plannedMinutes;
  if (input.standby) fields.standby = true;
  d.cases[id] = {
    new: {
      patientId: input.patientId,
      operation: input.operation,
      hospital: input.hospital ?? null,
      ...(input.reasons?.length ? { reasons: [...input.reasons] } : {}),
      stamp,
    },
    fields,
    stamps: Object.fromEntries(Object.keys(fields).map((k) => [k, stamp])),
  };
  return d;
}

/** Cancel in the draft (a reason is required). Cancelling a case made in the draft drops it. */
export function cancelCase(draft: DraftData | null | undefined, caseId: string, reason: string, stamp: DraftStamp): DraftData {
  const d = copy(draft, stamp.at);
  const c = d.cases[caseId];
  if (c?.new) {
    delete d.cases[caseId];
    for (const [k, a] of Object.entries(d.assignments)) if (a.caseId === caseId) delete d.assignments[k];
    return d;
  }
  caseChange(d, caseId).cancel = { reason: reason.trim(), stamp };
  return d;
}

/** Take a draft's cancel back. */
export function uncancelCase(draft: DraftData | null | undefined, caseId: string, stamp: DraftStamp): DraftData {
  const d = copy(draft, stamp.at);
  const c = d.cases[caseId];
  if (c) {
    delete c.cancel;
    dropIfEmpty(d, caseId);
  }
  return d;
}

/** Put a person on a case in the draft (an account, a local staff name or a typed name). */
export function addPerson(
  draft: DraftData | null | undefined,
  id: string,
  input: { caseId: string; role: AssignmentRole; userId?: string | null; name: string; localStaffId?: string | null },
  stamp: DraftStamp,
): DraftData {
  const d = copy(draft, stamp.at);
  d.assignments[id] = {
    op: "add",
    caseId: input.caseId,
    userId: input.userId ?? null,
    name: input.name,
    ...(input.localStaffId ? { localStaffId: input.localStaffId } : {}),
    role: input.role,
    stamp,
  };
  return d;
}

/** Accept an asked row (optionally in another role). */
export function acceptAsk(draft: DraftData | null | undefined, assignmentId: string, caseId: string, stamp: DraftStamp, role?: AssignmentRole): DraftData {
  const d = copy(draft, stamp.at);
  d.assignments[assignmentId] = { op: "accept", caseId, ...(role ? { role } : {}), stamp };
  return d;
}

/**
 * Take a person off in the draft. A person added in this same draft is simply dropped from it;
 * a published or asked row gets a `remove`.
 */
export function removePerson(draft: DraftData | null | undefined, assignmentId: string, caseId: string, stamp: DraftStamp): DraftData {
  const d = copy(draft, stamp.at);
  const existing = d.assignments[assignmentId];
  if (existing?.op === "add") {
    delete d.assignments[assignmentId];
    return d;
  }
  d.assignments[assignmentId] = { op: "remove", caseId, stamp };
  return d;
}

/** Drop every change the draft holds for one case (Undo on that row). */
export function revertCase(draft: DraftData | null | undefined, caseId: string, baseAt: string): DraftData {
  const d = copy(draft, baseAt);
  delete d.cases[caseId];
  for (const [k, a] of Object.entries(d.assignments)) if (a.caseId === caseId) delete d.assignments[k];
  return d;
}

// ─── Moving cases (drag, up and down) ───────────────────────────────────────────────────────

type Placed = Pick<CaseListItem, "id" | "plannedOn" | "room" | "listPosition" | "createdAt" | "standby" | "cancelledAt">;

export interface PlaceChange {
  caseId: string;
  fields: DraftCaseFields;
}

/**
 * Put `caseId` at `index` (0 first) in `room` on `day`, as the list shows it now (`shown`: the
 * list with the drafts laid over), and number that room 1, 2, 3 … The changes name only what
 * moves: the case's day and room when they change, and every position that changes. Live mode
 * sends them as PATCHes, draft mode as draft fields.
 */
export function placeCase(shown: readonly Placed[], caseId: string, day: string, room: string | null, index: number): PlaceChange[] {
  const moving = shown.find((c) => c.id === caseId);
  if (!moving) return [];
  const roomKey = (r: string | null | undefined) => r?.trim() || NO_ROOM;
  const target = roomKey(room);
  const others = shown
    .filter((c) => c.id !== caseId && c.plannedOn === day && !c.standby && !c.cancelledAt && roomKey(c.room) === target)
    .sort(byListOrder);
  const at = Math.max(0, Math.min(index, others.length));
  const order = [...others.slice(0, at), moving, ...others.slice(at)];
  const out: PlaceChange[] = [];
  order.forEach((c, i) => {
    const fields: DraftCaseFields = {};
    if (c.listPosition !== i + 1) fields.listPosition = i + 1;
    if (c.id === caseId) {
      if (c.plannedOn !== day) fields.plannedOn = day;
      const newRoom = target === NO_ROOM ? null : target;
      if ((c.room?.trim() || null) !== newRoom) fields.room = newRoom;
      if (c.standby) fields.standby = false;
    }
    if (Object.keys(fields).length) out.push({ caseId: c.id, fields });
  });
  return out;
}

/** A patient who did not come: the room's later cases move up one place (edge cases, W). */
export function closeGap(shown: readonly Placed[], cancelledId: string): PlaceChange[] {
  const gone = shown.find((c) => c.id === cancelledId);
  if (!gone || !gone.plannedOn) return [];
  const roomKey = (r: string | null | undefined) => r?.trim() || NO_ROOM;
  const rest = shown
    .filter((c) => c.id !== cancelledId && c.plannedOn === gone.plannedOn && !c.standby && !c.cancelledAt && roomKey(c.room) === roomKey(gone.room))
    .sort(byListOrder);
  const out: PlaceChange[] = [];
  rest.forEach((c, i) => {
    if (c.listPosition !== null && c.listPosition !== i + 1) out.push({ caseId: c.id, fields: { listPosition: i + 1 } });
  });
  return out;
}

// ─── Handing someone's cases over (a surgeon leaves early) ──────────────────────────────────

/** The person's open cases from `fromDay` on: planned, not cancelled, them on it (live). */
export function openCasesOf(cases: readonly CaseListItem[], person: { userId?: string | null; name?: string | null }, fromDay: string): CaseListItem[] {
  return cases.filter(
    (c) =>
      c.status === "planned" &&
      !c.cancelledAt &&
      (c.plannedOn ?? "") >= fromDay &&
      c.assignments.some((a) => isLive(a) && (person.userId ? a.userId === person.userId : a.name === person.name)),
  );
}

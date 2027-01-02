// Docs: https://docs.firstline.care/clinicians/my-cases/
// apps/web/components/my-cases/caseListView.ts
//
// What the My cases and Theatre list pages show, worked out without React or the network
// (docs/features/my-cases: README "Screens", contract "Routes"). The pages draw from these
// functions and the tests read them: grouping by room and order, filters, the status a row
// shows, the Publish bar's count and words, the draft laid over the published list, and the
// "moved" and "taken off" lines.
//
// The rules of who may do what are not here: they are `decide` in @firstline/shared/my-cases.

import {
  addDays,
  applyDraft,
  dayLabel,
  draftChangeCount,
  gapsOf,
  type AssignmentRole,
  type AssignmentRow,
  type CallGap,
  type CaseListItem,
  type CasePatientSummary,
  type CaseSettings,
  type CaseStyle,
  type DraftData,
  type DraftStamp,
  type Itinerary,
  type PlanAssignment,
  type PlanCase,
} from "@firstline/shared/my-cases";
import { plural } from "@firstline/shared/i18n";

// ─── Words ──────────────────────────────────────────────────────────────────────────────────

export const ROLE_WORDS: Record<AssignmentRole, string> = {
  surgeon: "Surgeon",
  assistant: "Assistant",
  anesthesia_provider: "Anesthesia",
  supervisor: "Anesthesia supervisor",
  nurse: "Nurse",
};

export const STYLE_WORDS: Record<CaseStyle, string> = {
  pick_own: "Pick your own",
  picks_need_ok: "Picks need the planner's OK",
  planner_assigns: "Planner assigns",
};

export const ITINERARY_WORDS: Record<Itinerary, string> = {
  before_arrival: "Before the team arrives",
  on_ground: "On the ground",
};

export const GAP_WORDS: Record<CallGap, string> = {
  surgeon: "a surgeon",
  assistant: "an assistant",
  anesthesia: "anesthesia",
};

export const NO_ROOM = "No room";

// ─── Assignments ────────────────────────────────────────────────────────────────────────────

type Person = Pick<AssignmentRow, "state" | "publishedAt" | "removedAt">;

/** On the case: `on`, published, not taken off (contract, Words). */
export const isLive = (a: Person): boolean => a.state === "on" && !!a.publishedAt && !a.removedAt;
export const isAsked = (a: Person): boolean => a.state === "asked" && !a.removedAt;

export function liveAssignments<T extends Person>(c: { assignments: readonly T[] }): T[] {
  return c.assignments.filter(isLive);
}

export function askedAssignments<T extends Person>(c: { assignments: readonly T[] }): T[] {
  return c.assignments.filter(isAsked);
}

/** The viewer's live roles on a case. */
export function myRoles(c: Pick<CaseListItem, "assignments">, userId: string | null | undefined): AssignmentRole[] {
  if (!userId) return [];
  return c.assignments.filter((a) => a.userId === userId && isLive(a)).map((a) => a.role);
}

/** The viewer's own row that is still waiting for a planner, if any. */
export function myAsk(c: Pick<CaseListItem, "assignments">, userId: string | null | undefined): AssignmentRow | null {
  if (!userId) return null;
  return c.assignments.find((a) => a.userId === userId && isAsked(a)) ?? null;
}

/** The viewer's row that was taken off (the latest), when they hold no live row now. */
export function myRemoval(c: Pick<CaseListItem, "assignments">, userId: string | null | undefined): AssignmentRow | null {
  if (!userId) return null;
  if (c.assignments.some((a) => a.userId === userId && !a.removedAt)) return null;
  const gone = c.assignments
    .filter((a) => a.userId === userId && !!a.removedAt)
    .sort((a, b) => String(b.removedAt).localeCompare(String(a.removedAt)));
  return gone[0] ?? null;
}

/** "Taken off by Amira", or "You took yourself off". */
export function takenOffLine(removal: AssignmentRow, myName: string | null | undefined): string {
  const by = removal.removedByName?.trim();
  if (!by || (myName && by === myName)) return "You took yourself off";
  return `Taken off by ${by}`;
}

// ─── Status ─────────────────────────────────────────────────────────────────────────────────

export type RowStatus = "cancelled" | "running" | "recovery" | "signed" | "asked" | "to_confirm" | "planned" | "ready";

export const ROW_STATUS_WORDS: Record<RowStatus, string> = {
  cancelled: "Cancelled",
  running: "Running",
  recovery: "Recovery",
  signed: "Signed",
  asked: "Asked for",
  to_confirm: "To confirm",
  planned: "Planned",
  ready: "Ready",
};

/** Status colours: conventional (green go, amber caution, red stop), greyscale otherwise. */
export const ROW_STATUS_TONE: Record<RowStatus, "neutral" | "go" | "caution" | "stop" | "muted"> = {
  cancelled: "stop",
  running: "go",
  recovery: "neutral",
  signed: "muted",
  asked: "caution",
  to_confirm: "caution",
  planned: "neutral",
  ready: "go",
};

/**
 * The one status a row shows. Started cases show their record status; before that, the
 * viewer's own ask, then "To confirm" (D17), then Planned while a surgeon or anesthesia is
 * missing, Ready once both are there.
 */
export function rowStatus(
  c: Pick<CaseListItem, "cancelledAt" | "status" | "confirmedAt" | "gaps" | "assignments">,
  userId?: string | null,
): RowStatus {
  if (c.cancelledAt) return "cancelled";
  if (c.status === "running" || c.status === "recovery" || c.status === "signed") return c.status;
  if (myAsk(c, userId)) return "asked";
  if (!c.confirmedAt) return "to_confirm";
  if (c.gaps.includes("surgeon") || c.gaps.includes("anesthesia")) return "planned";
  return "ready";
}

export const isDone = (c: Pick<CaseListItem, "status">): boolean => c.status === "signed";

// ─── Order and grouping ─────────────────────────────────────────────────────────────────────

/** List order inside a room: place in the day, then when the case was made. */
export function byListOrder(
  a: Pick<CaseListItem, "listPosition" | "createdAt">,
  b: Pick<CaseListItem, "listPosition" | "createdAt">,
): number {
  const pa = a.listPosition ?? Number.MAX_SAFE_INTEGER;
  const pb = b.listPosition ?? Number.MAX_SAFE_INTEGER;
  if (pa !== pb) return pa - pb;
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
}

/** Rooms in the mission's order, then any others by name, "No room" last. */
export function orderRooms(names: readonly string[], missionRooms: readonly string[]): string[] {
  const seen = new Set<string>();
  const known = missionRooms.filter((r) => names.includes(r) && !seen.has(r) && seen.add(r));
  const others = [...new Set(names)]
    .filter((r) => r !== NO_ROOM && !missionRooms.includes(r))
    .sort((a, b) => a.localeCompare(b));
  const out = [...known, ...others];
  if (names.includes(NO_ROOM)) out.push(NO_ROOM);
  return out;
}

export interface RoomGroup<T> {
  room: string;
  cases: T[];
}

export interface DayGroups<T> {
  rooms: RoomGroup<T>[];
  standby: T[];
  cancelled: T[];
  done: T[];
}

/**
 * One day's cases as the list shows them: by room in order, then standby, then cancelled
 * (struck, kept on the list). With `foldDone`, signed cases go under Done (My cases).
 */
export function groupDay<T extends Pick<CaseListItem, "room" | "listPosition" | "createdAt" | "standby" | "cancelledAt" | "status">>(
  cases: readonly T[],
  opts: { missionRooms?: readonly string[]; foldDone?: boolean } = {},
): DayGroups<T> {
  const out: DayGroups<T> = { rooms: [], standby: [], cancelled: [], done: [] };
  const byRoom = new Map<string, T[]>();
  for (const c of cases) {
    if (c.cancelledAt) out.cancelled.push(c);
    else if (opts.foldDone && isDone(c)) out.done.push(c);
    else if (c.standby) out.standby.push(c);
    else {
      const room = c.room?.trim() || NO_ROOM;
      byRoom.set(room, [...(byRoom.get(room) ?? []), c]);
    }
  }
  for (const room of orderRooms([...byRoom.keys()], opts.missionRooms ?? [])) {
    out.rooms.push({ room, cases: [...(byRoom.get(room) ?? [])].sort(byListOrder) });
  }
  out.standby.sort(byListOrder);
  out.cancelled.sort(byListOrder);
  out.done.sort(byListOrder);
  return out;
}

/** Cases by day, days in order (cases without a day last, under ""). */
export function groupByDay<T extends Pick<CaseListItem, "plannedOn">>(cases: readonly T[]): Array<{ day: string; cases: T[] }> {
  const map = new Map<string, T[]>();
  for (const c of cases) {
    const d = c.plannedOn ?? "";
    map.set(d, [...(map.get(d) ?? []), c]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
    .map(([day, list]) => ({ day, cases: list }));
}

// ─── Views and ranges ───────────────────────────────────────────────────────────────────────

/**
 * Month · Week · Day (next.md §2, Q32), and Mission as a quick jump that sets the range to the
 * mission's dates (drawn like Week: days as columns, rooms inside each day).
 */
export type CaseView = "month" | "day" | "week" | "mission";

export const VIEW_WORDS: Record<CaseView, string> = { month: "Month", day: "Day", week: "Week", mission: "Mission" };

/** The calendar control's three views; Mission sits beside them as a jump. */
export const CALENDAR_VIEWS: CaseView[] = ["month", "week", "day"];

/** The most days one list request may ask for (contract: at most 62). */
export const RANGE_DAYS_MAX = 62;

export interface MissionDates {
  startDate?: string | Date | null;
  endDate?: string | Date | null;
}

function dayOf(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const s = typeof value === "string" ? value : value.toISOString();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : null;
}

/**
 * The days a view asks for. Day: the chosen day. Week: seven days from it. Mission: the
 * mission's start to end (or today on, when it has no dates), never more than 62 days.
 */
export function rangeFor(view: CaseView, day: string, today: string, mission?: MissionDates | null): { from: string; to: string } {
  if (view === "day") return { from: day, to: day };
  if (view === "week") return { from: day, to: addDays(day, 6) };
  if (view === "month") {
    const grid = monthGrid(day);
    return { from: grid[0]!, to: grid[grid.length - 1]! };
  }
  const start = dayOf(mission?.startDate) ?? today;
  let end = dayOf(mission?.endDate) ?? addDays(start, 13);
  if (end < start) end = start;
  const cap = addDays(start, RANGE_DAYS_MAX - 1);
  return { from: start, to: end > cap ? cap : end };
}

/** The first day of the month `day` is in. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The same day of the month `n` months away (clamped to the month's last day). */
export function addMonths(day: string, n: number): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7)) - 1 + n;
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const d = Math.min(Number(day.slice(8, 10)), last);
  return `${first.toISOString().slice(0, 8)}${String(d).padStart(2, "0")}`;
}

/**
 * The days a month grid shows: whole weeks, Monday first, from the week holding the 1st to the
 * week holding the last day (35 or 42 days, inside one list request's 62).
 */
export function monthGrid(day: string): string[] {
  const first = monthStart(day);
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -weekday);
  const last = addDays(addMonths(first, 1), -1);
  const out: string[] = [];
  for (let d = start; out.length < 42 && (d <= last || out.length % 7 !== 0); d = addDays(d, 1)) out.push(d);
  return out;
}

/** "January 2027". */
export function monthWord(day: string): string {
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${names[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
}

/** Is `day` inside the mission's dates (always, when the mission has none)? */
export function inMission(day: string, mission?: MissionDates | null): boolean {
  const start = dayOf(mission?.startDate);
  const end = dayOf(mission?.endDate);
  if (start && day < start) return false;
  if (end && day > end) return false;
  return true;
}

/** Days from `from` to `to`, both in. */
export function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < RANGE_DAYS_MAX; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "Today", "Tomorrow", "Yesterday" or "Mon 29 Dec". */
export function dayWord(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  return dayLabel(day);
}

// ─── Filters ────────────────────────────────────────────────────────────────────────────────

export interface CaseFilters {
  room: string | null;
  /** The viewer's role on the case. */
  role: AssignmentRole | null;
  status: RowStatus | null;
  specialty: string | null;
  /** A surgeon (account id or, for typed names, the name). */
  surgeon: string | null;
}

export const NO_FILTERS: CaseFilters = { room: null, role: null, status: null, specialty: null, surgeon: null };

type WithSpecialties = { patient: CasePatientSummary & { specialties?: string[] | null } };

/** The patient's specialties, when the list carries them. */
export function patientSpecialties(c: WithSpecialties): string[] {
  const s = c.patient.specialties;
  return Array.isArray(s) ? s.filter((x): x is string => typeof x === "string") : [];
}

const surgeonKey = (a: AssignmentRow) => a.userId ?? `name:${a.name}`;

export function filterCases<T extends CaseListItem>(cases: readonly T[], f: CaseFilters, userId?: string | null): T[] {
  return cases.filter((c) => {
    if (f.room && (c.room?.trim() || NO_ROOM) !== f.room) return false;
    if (f.role && !myRoles(c, userId).includes(f.role)) return false;
    if (f.status && rowStatus(c, userId) !== f.status) return false;
    if (f.specialty) {
      const want = f.specialty.trim().toLowerCase();
      if (!patientSpecialties(c).some((s) => s.trim().toLowerCase() === want)) return false;
    }
    if (f.surgeon && !liveAssignments(c).some((a) => a.role === "surgeon" && surgeonKey(a) === f.surgeon)) return false;
    return true;
  });
}

export const activeFilterCount = (f: CaseFilters): number => Object.values(f).filter((v) => v !== null).length;

/** What the filter menus offer, read from the cases in view. */
export function filterOptions(cases: readonly CaseListItem[], missionRooms: readonly string[]) {
  const rooms = orderRooms(
    cases.map((c) => c.room?.trim() || NO_ROOM),
    missionRooms,
  );
  const specialties = [...new Set(cases.flatMap((c) => patientSpecialties(c)))].sort((a, b) => a.localeCompare(b));
  const surgeons = new Map<string, string>();
  for (const c of cases) for (const a of liveAssignments(c)) if (a.role === "surgeon") surgeons.set(surgeonKey(a), a.name);
  return {
    rooms,
    specialties,
    surgeons: [...surgeons.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

// ─── Queues (Theatre list) ──────────────────────────────────────────────────────────────────

/** Cases that are missing a person (cancelled and started cases never are). */
export function casesWithGap<T extends Pick<CaseListItem, "gaps" | "cancelledAt" | "status">>(cases: readonly T[], gap: CallGap): T[] {
  return cases.filter((c) => !c.cancelledAt && c.status === "planned" && c.gaps.includes(gap));
}

/** D13: the anesthesia queue's title follows where the mission's anesthesia comes from. */
export function anesthesiaQueueTitle(source: CaseSettings["anesthesiaSource"]): string {
  return source === "local_staff" ? "Needs anesthesia (local staff)" : "Needs anesthesia";
}

export function anesthesiaQueueHint(source: CaseSettings["anesthesiaSource"]): string {
  return source === "local_staff"
    ? "Anesthesia on this mission is given by local staff: name them from the mission's local staff list."
    : "Cases with no anesthesia provider yet.";
}

// ─── Empty states ───────────────────────────────────────────────────────────────────────────

/** How to get onto a case, in this mission's style (README, Screens: My cases). */
export function emptyMyCasesText(style: CaseStyle | null | undefined): string {
  switch (style) {
    case "planner_assigns":
      return "On this mission the planners put people on cases. You'll get a notice when a list with your cases is published.";
    case "picks_need_ok":
      return "Ask to be on a case from the Theatre list or a patient's chart. It shows here as Asked for until a planner accepts it.";
    default:
      return "Pick a case on the Theatre list (Put me on), or plan one from a patient's chart.";
  }
}

// ─── Draft laid over the list ───────────────────────────────────────────────────────────────

function toPlanCase(c: CaseListItem): PlanCase {
  return {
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
  };
}

function toPlanAssignment(a: AssignmentRow): PlanAssignment {
  return {
    id: a.id,
    caseId: a.caseId,
    userId: a.userId,
    name: a.name,
    localStaffId: a.localStaffId,
    role: a.role,
    state: a.state,
    publishedAt: a.publishedAt,
    removedAt: a.removedAt,
  };
}

export interface DraftedList {
  cases: CaseListItem[];
  /** Cases the drafts change (shown marked). */
  changed: Set<string>;
  /** Changes that can't apply any more (a started case, a withdrawn ask). */
  skipped: Array<{ key: string; why: string }>;
}

/**
 * The list as it will look after Publish: every day's draft applied in day order with the same
 * `applyDraft` the server publishes with. New cases take their patient from `patients` (the
 * waiting queue and the cases already loaded); one whose patient is unknown shows "?".
 */
export function overlayDrafts(
  items: readonly CaseListItem[],
  drafts: ReadonlyArray<{ day: string; data: DraftData }>,
  opts: {
    now: string;
    patients?: ReadonlyMap<string, CasePatientSummary>;
    draftName?: string;
    /** On-the-ground missions confirm a case when it is made (publish does the same), D17. */
    onGround?: boolean;
  } = { now: new Date().toISOString() },
): DraftedList {
  const changed = new Set<string>();
  const skipped: DraftedList["skipped"] = [];
  const byId = new Map(items.map((c) => [c.id, c]));
  const knownPatients = new Map(items.map((c) => [c.patientId, c.patient]));
  const rows = new Map<string, AssignmentRow>(items.flatMap((c) => c.assignments.map((a) => [a.id, a] as const)));
  let planCases = items.map(toPlanCase);
  let planAssignments = items.flatMap((c) => c.assignments.map(toPlanAssignment));
  const ordered = [...drafts].sort((a, b) => a.day.localeCompare(b.day));
  for (const d of ordered) {
    if (draftChangeCount(d.data) === 0) continue;
    for (const id of Object.keys(d.data.cases)) changed.add(id);
    for (const a of Object.values(d.data.assignments)) changed.add(a.caseId);
    const applied = applyDraft(planCases, planAssignments, d.data, opts.now);
    planCases = applied.cases;
    planAssignments = applied.assignments;
    skipped.push(...applied.skipped);
    // A new case made in this draft starts on the draft's day unless the draft says otherwise.
    for (const [id, change] of Object.entries(d.data.cases)) {
      if (!change.new) continue;
      const pc = planCases.find((c) => c.id === id);
      if (pc && !("plannedOn" in change.fields)) pc.plannedOn = d.day;
    }
  }

  const draftStamp = (caseId: string): DraftStamp | undefined => {
    for (const d of ordered) {
      const ch = d.data.cases[caseId];
      if (ch?.new) return ch.new.stamp;
    }
    return undefined;
  };

  const cases: CaseListItem[] = planCases.map((pc) => {
    const base = byId.get(pc.id);
    const assignments: AssignmentRow[] = planAssignments
      .filter((a) => a.caseId === pc.id)
      .map((a) => {
        const old = rows.get(a.id);
        if (old) return { ...old, role: a.role, state: a.state, publishedAt: a.publishedAt, removedAt: a.removedAt };
        return {
          id: a.id,
          caseId: a.caseId,
          patientId: pc.patientId,
          missionId: base?.missionId ?? null,
          userId: a.userId,
          name: a.name,
          localStaffId: a.localStaffId,
          role: a.role,
          state: a.state,
          via: "planner",
          addedById: null,
          addedByName: opts.draftName ?? null,
          publishedAt: a.publishedAt,
          removedAt: a.removedAt,
          removedByName: null,
          createdAt: opts.now,
          updatedAt: opts.now,
        };
      });
    const patient: CasePatientSummary = base?.patient ??
      opts.patients?.get(pc.patientId) ??
      knownPatients.get(pc.patientId) ?? { id: pc.patientId, firstName: "", lastName: "", initials: "?", mrn: null, status: null };
    const item: CaseListItem = {
      id: pc.id,
      patientId: pc.patientId,
      missionId: base?.missionId ?? null,
      operation: pc.operation,
      hospital: pc.hospital,
      status: pc.status as CaseListItem["status"],
      plannedOn: pc.plannedOn,
      room: pc.room,
      listPosition: pc.listPosition,
      plannedMinutes: pc.plannedMinutes,
      standby: pc.standby,
      confirmedAt: base?.confirmedAt ?? (!base && opts.onGround ? opts.now : null),
      confirmedByName: base?.confirmedByName ?? (!base && opts.onGround ? opts.draftName ?? null : null),
      cancelledAt: pc.cancelledAt,
      cancelledByName: base?.cancelledByName ?? (pc.cancelledAt ? opts.draftName ?? null : null),
      cancelReason: pc.cancelReason,
      createdAt: base?.createdAt ?? draftStamp(pc.id)?.at ?? opts.now,
      updatedAt: base?.updatedAt ?? opts.now,
      patient,
      assignments,
      openCalls: base?.openCalls ?? [],
      gaps: base && !changed.has(pc.id) ? base.gaps : gapsOf(assignments.filter(isLive).map((a) => a.role)),
      toConfirm: base?.toConfirm ?? false,
    };
    return item;
  });
  return { cases, changed, skipped };
}

// ─── Starting from the dashboard ─────────────────────────────────────────────────────────────

/**
 * The case the dashboard's "Peri-Op / In Surgery" starts (D7: only a start moves the patient):
 * the patient's planned, not cancelled case on `today`, else the nearest day, earlier first.
 */
export function caseToStart<T extends Pick<CaseListItem, "patientId" | "status" | "cancelledAt" | "plannedOn" | "createdAt">>(
  cases: readonly T[],
  patientId: string,
  today: string,
): T | null {
  const open = cases.filter((c) => c.patientId === patientId && c.status === "planned" && !c.cancelledAt && c.plannedOn);
  const gap = (d: string) => Math.abs(Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`));
  open.sort((a, b) => gap(a.plannedOn!) - gap(b.plannedOn!) || a.plannedOn!.localeCompare(b.plannedOn!) || a.createdAt.localeCompare(b.createdAt));
  return open[0] ?? null;
}

// ─── Publish bar ────────────────────────────────────────────────────────────────────────────

/**
 * Unpublished changes across the loaded drafts (the Publish bar's number), counted as publish
 * reports them: a new case is one change whatever fields it was made with, an existing case one
 * per field changed plus its cancel, and one per person put on, taken off or accepted.
 */
export function unpublishedCount(drafts: ReadonlyArray<{ data: DraftData }>): number {
  return drafts.reduce((n, d) => n + changesIn(d.data), 0);
}

function changesIn(draft: DraftData): number {
  if (draftChangeCount(draft) === 0) return 0;
  let n = 0;
  for (const c of Object.values(draft.cases)) {
    if (c.new) n += 1;
    else n += Object.keys(c.fields).length + (c.cancel ? 1 : 0);
  }
  return n + Object.keys(draft.assignments).length;
}

/** The days that have something to publish. */
export function daysToPublish(drafts: ReadonlyArray<{ day: string; data: DraftData }>): string[] {
  return [...new Set(drafts.filter((d) => draftChangeCount(d.data) > 0).map((d) => d.day))].sort();
}

/** The Publish button's words (D17: by itinerary; on the ground by the days it covers). */
export function publishLabel(itinerary: Itinerary, days: readonly string[], today: string): string {
  if (itinerary === "before_arrival") return "Publish the mission's list";
  if (days.length === 1) {
    if (days[0] === addDays(today, 1)) return "Publish tomorrow's list";
    if (days[0] === today) return "Publish today's list";
    return `Publish the list for ${dayLabel(days[0])}`;
  }
  if (days.length === 0) return "Publish tomorrow's list";
  return `Publish ${days.length} days`;
}

/** "3 unpublished changes". */
export function unpublishedLine(n: number): string {
  return plural(n, { one: "# unpublished change", other: "# unpublished changes" });
}

// ─── Moved lines (My cases) ─────────────────────────────────────────────────────────────────

/** What the viewer saw of a case earlier today: where it was. */
export interface SeenPlace {
  day: string | null;
  room: string | null;
}

export type SeenPlaces = Record<string, SeenPlace>;

/**
 * "Moved to Room 2" / "Moved to Tue 30 Dec": a case the viewer saw earlier on this day that now
 * sits elsewhere (kept for the rest of the day instead of vanishing).
 */
export function movedLine(seen: SeenPlace | undefined, now: Pick<CaseListItem, "plannedOn" | "room">): string | null {
  if (!seen) return null;
  if (seen.day && now.plannedOn && seen.day !== now.plannedOn) return `Moved to ${dayLabel(now.plannedOn)}`;
  const was = seen.room?.trim() || null;
  const is = now.room?.trim() || null;
  if (was !== is && is) return `Moved to ${is}`;
  if (was !== is && !is) return "Room taken off";
  return null;
}

/**
 * Remember where the viewer's cases are, for the moved lines. Places already remembered stay
 * (the first sighting of the day is what a move is measured from).
 */
export function rememberPlaces(previous: SeenPlaces, cases: ReadonlyArray<Pick<CaseListItem, "id" | "plannedOn" | "room">>): SeenPlaces {
  const out: SeenPlaces = { ...previous };
  for (const c of cases) if (!out[c.id]) out[c.id] = { day: c.plannedOn, room: c.room };
  return out;
}

// ─── Small things the rows show ─────────────────────────────────────────────────────────────

/** "45 min", "2 h", "1 h 30 min". */
export function minutesWord(m: number | null | undefined): string | null {
  if (!m || m <= 0) return null;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Planned start times per case: each room's first case at `start`, then by planned minutes. */
export function plannedTimes(rooms: ReadonlyArray<RoomGroup<Pick<CaseListItem, "id" | "plannedMinutes">>>, start: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!start || !/^\d{2}:\d{2}$/.test(start)) return out;
  const [h, m] = start.split(":").map(Number);
  for (const g of rooms) {
    let at = h * 60 + m;
    for (const c of g.cases) {
      out.set(c.id, `${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`);
      at += c.plannedMinutes ?? 0;
    }
  }
  return out;
}

/** Other people on the case (live), the viewer left out, as "Name (Role)". */
export function othersLine(c: Pick<CaseListItem, "assignments">, userId?: string | null): string {
  return liveAssignments(c)
    .filter((a) => !userId || a.userId !== userId)
    .map((a) => `${a.name} (${ROLE_WORDS[a.role]})`)
    .join(", ");
}

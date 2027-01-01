// lib/my-cases/list.ts
// Reading the case list (contract: Cases, GET /cases; Import, day list): cases with their
// patient, people, open calls and gaps; the patients waiting for a case; the "tomorrow has no
// list" banner; warnings. Patients are read in the caller's demo space only.
import { and, asc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import {
  gapsOf,
  initialsOf,
  minutesOfClock,
  minutesOfDayIn,
  todayIn,
  tomorrowIn,
  addDays,
  zoneOrUtc,
  dayListRows,
  dayListText,
  dayLabel,
  expectedMinutes,
  type AssignmentRow,
  type CallRow,
  type CaseListItem,
  type CaseStatus,
  type CaseWarning,
  type DayListResponse,
  type DurationsTable,
  type PlanTeamSlot,
  type SpecialtyMinutes,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { dobToDateOnly } from "@firstline/shared/patient-utils";
import { isShortCase } from "@firstline/shared/anesthesia";
import { caseAssignments, caseCalls, caseListDrafts, caseRoomTeams, patients, surgicalCases, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { profileImageUrl } from "@/lib/profile/imageUrl";
import { caseKindOf, shortCaseKindOf } from "@firstline/shared/anesthesia";
import { patientSpecialtyNames } from "@/lib/specialties/read";
import { durationsTable } from "./durations";
import { iso, type DbOrTx, type MissionScope } from "./scope";

type CaseDb = typeof surgicalCases.$inferSelect;
type AssignmentDb = typeof caseAssignments.$inferSelect;
type CallDb = typeof caseCalls.$inferSelect;

export function assignmentRow(a: AssignmentDb): AssignmentRow {
  return {
    id: a.id,
    caseId: a.caseId,
    patientId: a.patientId,
    missionId: a.missionId,
    userId: a.userId,
    name: a.name,
    localStaffId: a.localStaffId,
    role: a.role,
    state: a.state,
    via: a.via,
    addedById: a.addedById,
    addedByName: a.addedByName,
    publishedAt: iso(a.publishedAt),
    removedAt: iso(a.removedAt),
    removedByName: a.removedByName,
    createdAt: iso(a.createdAt)!,
    updatedAt: iso(a.updatedAt)!,
  };
}

export function callRow(c: CallDb): CallRow {
  return {
    id: c.id,
    caseId: c.caseId,
    patientId: c.patientId,
    missionId: c.missionId,
    gap: c.gap,
    sentById: c.sentById,
    sentByName: c.sentByName,
    sentAt: iso(c.sentAt)!,
    recipientCount: c.recipientCount,
    closedAt: iso(c.closedAt),
    closedByName: c.closedByName,
    closeReason: c.closeReason,
  };
}

/** A live place: on, published, not removed. */
export const isLive = (a: Pick<AssignmentDb, "state" | "publishedAt" | "removedAt">) =>
  a.state === "on" && a.publishedAt != null && a.removedAt == null;

/** The mission's cases (mission_id = X, or none for the organization). */
export function missionFilter(missionId: string | null): SQL {
  return missionId ? eq(surgicalCases.missionId, missionId) : isNull(surgicalCases.missionId);
}

interface CaseWithPatient {
  c: CaseDb;
  p: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    mrn: number | null;
    status: string | null;
    dob: Date | null;
    weightValue: number | null;
    weightUnit: string | null;
    specialties: string[] | null;
  };
}

/** Round 2 extras of a list read (contract: Round 2). */
export interface CaseItemOptions {
  /** Q43: whether the caller sees date of birth and weight of this mission's patients. */
  seesPrivate?: (missionId: string | null) => boolean;
  /** Q38: the durations table; read once here when left out. */
  durations?: DurationsTable;
  /** The specialty defaults when `durations` is left out. */
  specialtyMinutes?: SpecialtyMinutes;
}

/** Weight in kilograms (pounds converted; any other unit unknown). */
export function weightInKg(value: number | null, unit: string | null): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  const u = (unit ?? "kg").trim().toLowerCase();
  if (u === "kg" || u === "kgs" || u === "kilograms") return value;
  if (u === "lb" || u === "lbs" || u === "pounds") return Math.round(value * 0.453592 * 10) / 10;
  return null;
}

/** Q31: photos of these accounts as loadable URLs (staff only; patients never get one). */
export async function staffImages(handle: DbOrTx, userIds: readonly (string | null)[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (ids.length === 0) return new Map();
  const found = await handle.select({ id: users.id, image: users.image }).from(users).where(inArray(users.id, ids));
  return new Map(await Promise.all(found.map(async (u) => [u.id, await profileImageUrl(u.image)] as const)));
}

/** Cases matching `where`, in the caller's space, as list items (sorted by day, room, order). */
export async function caseItems(
  handle: DbOrTx,
  where: SQL | undefined,
  session: Pick<UserSession, "demoSpace">,
  today: string,
  opts: CaseItemOptions = {},
): Promise<CaseListItem[]> {
  const rows: CaseWithPatient[] = await handle
    .select({
      c: surgicalCases,
      p: {
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        mrn: patients.mrn,
        status: patients.status,
        dob: patients.dob,
        weightValue: patients.weightValue,
        weightUnit: patients.weightUnit,
        specialties: patientSpecialtyNames("patients"),
      },
    })
    .from(surgicalCases)
    .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
    .where(and(where, demoSpaceFilter(patients.demoSpace, session)))
    .orderBy(asc(surgicalCases.plannedOn), asc(surgicalCases.room), asc(surgicalCases.listPosition), asc(surgicalCases.createdAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.c.id);
  const people = await handle
    .select()
    .from(caseAssignments)
    .where(inArray(caseAssignments.caseId, ids))
    .orderBy(asc(caseAssignments.createdAt));
  const calls = await handle
    .select()
    .from(caseCalls)
    .where(and(inArray(caseCalls.caseId, ids), isNull(caseCalls.closedAt)))
    .orderBy(asc(caseCalls.sentAt));
  const images = await staffImages(handle, people.map((a) => a.userId));
  const table = opts.durations ?? (await durationsTable(handle, session, opts.specialtyMinutes ?? {}));
  return rows.map(({ c, p }) => {
    const day = c.plannedOn;
    // Live and asked rows, and rows removed on or after the case's day ("taken off by").
    const mine = people.filter(
      (a) => a.caseId === c.id && (a.removedAt == null || (day != null && iso(a.removedAt)!.slice(0, 10) >= day)),
    );
    const liveRows = mine.filter(isLive);
    const liveRoles = liveRows.map((a) => a.role);
    const surgeonId = liveRows.find((a) => a.role === "surgeon" && a.userId)?.userId ?? null;
    const seesPrivate = opts.seesPrivate?.(c.missionId) ?? false;
    const item: CaseListItem = {
      id: c.id,
      patientId: c.patientId,
      missionId: c.missionId,
      operation: c.operation,
      hospital: c.hospital,
      status: c.status as CaseStatus,
      plannedOn: c.plannedOn,
      room: c.room,
      listPosition: c.listPosition,
      plannedMinutes: c.plannedMinutes,
      standby: c.standby,
      confirmedAt: iso(c.confirmedAt),
      confirmedByName: c.confirmedByName,
      cancelledAt: iso(c.cancelledAt),
      cancelledByName: c.cancelledByName,
      cancelReason: c.cancelReason,
      createdAt: iso(c.createdAt)!,
      updatedAt: iso(c.updatedAt)!,
      patient: {
        id: p.id,
        firstName: p.firstName ?? "",
        lastName: p.lastName ?? "",
        initials: initialsOf(p.firstName, p.lastName),
        mrn: p.mrn == null ? null : String(p.mrn),
        status: p.status,
        // Q43: planners and admins only.
        ...(seesPrivate ? { dob: dobToDateOnly(p.dob), weightKg: weightInKg(p.weightValue, p.weightUnit) } : {}),
      },
      assignments: mine.map((a) => ({ ...assignmentRow(a), image: a.userId ? (images.get(a.userId) ?? null) : null })),
      openCalls: calls.filter((k) => k.caseId === c.id).map(callRow),
      gaps: c.cancelledAt ? [] : gapsOf(liveRoles, { shortCase: isShortCase(c) }),
      toConfirm: !c.confirmedAt && !c.cancelledAt && c.status === "planned" && day != null && day <= today,
      startedAt: iso(c.startedAt),
      endedAt: iso(c.endedAt),
      kind: caseKindOf(c.kind),
      shortKind: shortCaseKindOf(c),
      expected: expectedMinutes(
        { plannedMinutes: c.plannedMinutes, operation: c.operation, surgeonId, specialties: p.specialties ?? [] },
        table,
      ),
    };
    return item;
  });
}

/** One case as a list item (404 handled by the caller: null when missing or outside the space). */
export async function caseItem(
  handle: DbOrTx,
  caseId: string,
  session: Pick<UserSession, "demoSpace">,
  today: string,
  opts: CaseItemOptions = {},
) {
  const [item] = await caseItems(handle, eq(surgicalCases.id, caseId), session, today, opts);
  return item ?? null;
}

/** Patients cleared for surgery with no case that isn't cancelled (the Needs a surgeon queue). */
export async function waitingPatients(
  handle: DbOrTx,
  missionId: string | null,
  session: Pick<UserSession, "demoSpace">,
  seesPrivate = false,
): Promise<WaitingPatient[]> {
  const rows = await handle
    .select({
      id: patients.id,
      firstName: patients.firstName,
      lastName: patients.lastName,
      mrn: patients.mrn,
      specialties: patientSpecialtyNames("patients"),
      plannedOperation: patients.plannedOperation,
      plannedMinutes: patients.plannedMinutes,
      priority: patients.priority,
      dob: patients.dob,
      weightValue: patients.weightValue,
      weightUnit: patients.weightUnit,
    })
    .from(patients)
    .where(
      and(
        missionId ? eq(patients.missionId, missionId) : isNull(patients.missionId),
        eq(patients.status, "Pre-Op / Cleared"),
        demoSpaceFilter(patients.demoSpace, session),
        sql`NOT EXISTS (SELECT 1 FROM surgical_cases sc WHERE sc.patient_id = ${patients.id} AND sc.cancelled_at IS NULL)`,
      ),
    )
    .orderBy(asc(patients.lastName), asc(patients.firstName));
  return rows.map((r) => ({
    id: r.id,
    firstName: r.firstName ?? "",
    lastName: r.lastName ?? "",
    initials: initialsOf(r.firstName, r.lastName),
    mrn: r.mrn == null ? null : String(r.mrn),
    specialties: r.specialties ?? [],
    plannedOperation: r.plannedOperation ?? null,
    plannedMinutes: r.plannedMinutes ?? null,
    priority: r.priority ?? null,
    ...(seesPrivate ? { dob: dobToDateOnly(r.dob), weightKg: weightInKg(r.weightValue, r.weightUnit) } : {}),
  }));
}

/** A room's cases start together at this time for the overlap check (no start time is stored). */
const OVERLAP_DAY_START = "08:00";
const DEFAULT_MINUTES = 60;

/** Warnings only, never refusals (contract: CaseListResponse.warnings). */
export function caseWarnings(cases: readonly CaseListItem[]): CaseWarning[] {
  const out: CaseWarning[] = [];
  const live = cases.filter((c) => !c.cancelledAt && c.plannedOn);
  // Two cases of one patient on one day with different surgeons.
  const byPatientDay = new Map<string, CaseListItem[]>();
  for (const c of live) {
    const k = `${c.patientId}|${c.plannedOn}`;
    byPatientDay.set(k, [...(byPatientDay.get(k) ?? []), c]);
  }
  for (const group of byPatientDay.values()) {
    if (group.length < 2) continue;
    const surgeons = new Set(
      group.flatMap((c) =>
        c.assignments.filter((a) => a.role === "surgeon" && a.state === "on" && !a.removedAt).map((a) => a.userId ?? a.name),
      ),
    );
    if (surgeons.size > 1) {
      out.push({
        kind: "two_surgeons_same_patient_day",
        day: group[0]!.plannedOn!,
        caseIds: group.map((c) => c.id),
        subjectId: group[0]!.patientId,
        text: `${group[0]!.patient.initials} has ${group.length} cases on ${dayLabel(group[0]!.plannedOn!)} with different surgeons.`,
      });
    }
  }
  // One person on two cases of the same day whose planned times overlap.
  const times = new Map<string, { start: number; end: number }>();
  const byDayRoom = new Map<string, CaseListItem[]>();
  for (const c of live.filter((x) => !x.standby)) {
    const k = `${c.plannedOn}|${c.room ?? ""}`;
    byDayRoom.set(k, [...(byDayRoom.get(k) ?? []), c]);
  }
  for (const group of byDayRoom.values()) {
    group.sort((a, b) => (a.listPosition ?? 1e9) - (b.listPosition ?? 1e9) || a.createdAt.localeCompare(b.createdAt));
    let t = minutesOfClock(OVERLAP_DAY_START);
    for (const c of group) {
      const len = c.plannedMinutes ?? DEFAULT_MINUTES;
      times.set(c.id, { start: t, end: t + len });
      t += len;
    }
  }
  const byPersonDay = new Map<string, CaseListItem[]>();
  for (const c of live.filter((x) => !x.standby)) {
    for (const a of c.assignments) {
      if (!a.userId || a.removedAt || a.state !== "on") continue;
      const k = `${a.userId}|${c.plannedOn}`;
      const list = byPersonDay.get(k) ?? [];
      if (!list.includes(c)) list.push(c);
      byPersonDay.set(k, list);
    }
  }
  for (const [k, group] of byPersonDay) {
    if (group.length < 2) continue;
    const clash = group.filter((c, i) =>
      group.some((d, j) => {
        if (i === j || c.room === d.room) return false;
        const x = times.get(c.id)!;
        const y = times.get(d.id)!;
        return x.start < y.end && y.start < x.end;
      }),
    );
    if (clash.length < 2) continue;
    const userId = k.split("|")[0]!;
    const name = clash[0]!.assignments.find((a) => a.userId === userId)?.name ?? "Someone";
    out.push({
      kind: "person_double_booked",
      day: clash[0]!.plannedOn!,
      caseIds: clash.map((c) => c.id),
      subjectId: userId,
      text: `${name} is on ${clash.length} cases at the same time on ${dayLabel(clash[0]!.plannedOn!)}.`,
    });
  }
  return out;
}

/**
 * D10's banner, for planners and admins: in draft mode, at or after the reminder time in mission
 * time, tomorrow has no case that isn't cancelled, and someone is waiting or tomorrow has a draft.
 */
export async function noListTomorrow(
  handle: DbOrTx,
  scope: MissionScope,
  session: Pick<UserSession, "demoSpace">,
  waitingCount: number,
  now: Date = new Date(),
): Promise<boolean> {
  const tz = scope.settings.timeZone;
  if (minutesOfDayIn(now, tz) < minutesOfClock(scope.settings.reminderTime)) return false;
  if (scope.mission?.startDate && scope.settings.itinerary === "before_arrival") {
    // Before the team arrives there is no "tomorrow" list to nag about.
    if (todayIn(tz, now) < todayIn(tz, scope.mission.startDate)) return false;
  }
  const tomorrow = tomorrowIn(tz, now);
  const [published] = await handle
    .select({ n: sql<number>`count(*)::int` })
    .from(surgicalCases)
    .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
    .where(
      and(
        missionFilter(scope.missionId),
        eq(surgicalCases.plannedOn, tomorrow),
        isNull(surgicalCases.cancelledAt),
        demoSpaceFilter(patients.demoSpace, session),
      ),
    );
  if ((published?.n ?? 0) > 0) return false;
  if (waitingCount > 0) return true;
  const [draft] = await handle
    .select({ id: caseListDrafts.id })
    .from(caseListDrafts)
    .where(
      and(
        eq(caseListDrafts.scopeKey, scope.scopeKey),
        eq(caseListDrafts.day, tomorrow),
        demoSpaceFilter(caseListDrafts.demoSpace, session),
      ),
    )
    .limit(1);
  return !!draft;
}

export function defaultRange(timeZone: string | null, now: Date = new Date()) {
  const today = todayIn(timeZone, now);
  return { today, from: today, to: addDays(today, 1) };
}

export function rangeFilter(from: string, to: string): SQL {
  return and(gte(surgicalCases.plannedOn, from), lte(surgicalCases.plannedOn, to))!;
}

/** Cases the account is on, has asked for, or answered a call on (mine=1). */
export function mineFilter(userId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM case_assignments a WHERE a.case_id = ${surgicalCases.id} AND a.user_id = ${userId} AND a.removed_at IS NULL)`;
}

/** The day's published room team slots (roomTeams.ts reads the same rows; it imports this file). */
async function dayTeamSlots(handle: DbOrTx, scope: MissionScope, day: string, session: Pick<UserSession, "demoSpace">): Promise<PlanTeamSlot[]> {
  const rows = await handle
    .select({ room: caseRoomTeams.room, role: caseRoomTeams.role, userId: caseRoomTeams.userId, localStaffId: caseRoomTeams.localStaffId, name: caseRoomTeams.name })
    .from(caseRoomTeams)
    .where(and(eq(caseRoomTeams.scopeKey, scope.scopeKey), eq(caseRoomTeams.day, day), demoSpaceFilter(caseRoomTeams.demoSpace, session)));
  return rows;
}

export async function dayList(
  handle: DbOrTx,
  scope: MissionScope,
  day: string,
  session: Pick<UserSession, "demoSpace">,
): Promise<DayListResponse> {
  const today = todayIn(scope.settings.timeZone);
  const items = await caseItems(handle, and(missionFilter(scope.missionId), eq(surgicalCases.plannedOn, day)), session, today, {
    specialtyMinutes: scope.settings.specialtyMinutes,
  });
  const rows = dayListRows(
    items.map((c) => ({
      id: c.id,
      room: c.room,
      listPosition: c.listPosition,
      plannedMinutes: c.plannedMinutes,
      standby: c.standby,
      cancelledAt: c.cancelledAt,
      operation: c.operation,
      createdAt: c.createdAt,
      patient: { firstName: c.patient.firstName, lastName: c.patient.lastName, mrn: c.patient.mrn },
      assignments: c.assignments,
      status: c.status,
    })),
    // The day's published room teams: the people they fill print as on the board.
    { roomOrder: scope.settings.rooms, teams: await dayTeamSlots(handle, scope, day, session) },
  );
  return { day, title: scope.missionName, rows, text: dayListText(day, scope.missionName, rows) };
}

export { zoneOrUtc };

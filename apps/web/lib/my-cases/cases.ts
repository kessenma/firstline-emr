// lib/my-cases/cases.ts
// Cases and their people (contract: Cases, Assignments; D3, D6, D7, D8, D16, D17): plan, move,
// cancel, confirm, start, put on, take off. Each write runs the planning rule first, in one
// transaction with the case row locked; notices and care-team follow-ups run after it commits.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  decide,
  MY_CASES_LIMITS,
  rolesForGap,
  startStaffRole,
  todayIn,
  zoneOrUtc,
  type AssignInput,
  type AssignmentRole,
  type CaseListResponse,
  type CasePlanPatch,
  type Decision,
  type PlanCaseInput,
  type RuleAction,
  type RuleContext,
  type StartCaseInput,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import {
  caseAssignments,
  caseCalls,
  caseStaff,
  missionLocalStaff,
  patientEncounters,
  patients,
  surgicalCases,
  users,
} from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { MyCasesError, invalid, notFound, sessionName } from "./http";
import {
  caseItem,
  caseItems,
  caseWarnings,
  defaultRange,
  isLive,
  mineFilter,
  missionFilter,
  noListTomorrow,
  rangeFilter,
  waitingPatients,
} from "./list";
import { sendCaseNotice, noticeText } from "./notices";
import { actorOf, assertCanWrite, loadReadableScope, loadScope, loadWritableScope, plannersOf, privateViewer, type MissionScope, type MyCasesTx } from "./scope";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "./careTeam";
import { afterFill, emptyFill, fillFromTeams } from "./roomTeams";
import { initialsOf } from "@firstline/shared/my-cases";

type CaseDb = typeof surgicalCases.$inferSelect;
type AssignmentDb = typeof caseAssignments.$inferSelect;

export interface LockedCase {
  c: CaseDb;
  patient: { id: string; firstName: string | null; lastName: string | null; initials: string };
  scope: MissionScope;
  people: AssignmentDb[];
}

/**
 * Who may get past lockCase (S2c): `member` (the default) the mission's members, planners,
 * anesthesia leads and admins; `member_or_on_case` also someone on the case (starting your own
 * case); `checked_by_caller` lets the caller decide (taking yourself off, answering a call).
 */
export type CaseAccess = "member" | "member_or_on_case" | "checked_by_caller";

/** The case, locked, with its patient in the caller's space (404 otherwise) and its mission. */
export async function lockCase(
  tx: MyCasesTx,
  caseId: string,
  session: UserSession,
  access: CaseAccess = "member",
): Promise<LockedCase> {
  const [row] = await tx
    .select({ c: surgicalCases, p: { id: patients.id, firstName: patients.firstName, lastName: patients.lastName } })
    .from(surgicalCases)
    .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
    .where(and(eq(surgicalCases.id, caseId), demoSpaceFilter(patients.demoSpace, session)))
    .for("update", { of: surgicalCases })
    .limit(1);
  if (!row) throw notFound("Case Not Found");
  const scope = await loadScope(tx, row.c.missionId, session);
  const people = await tx.select().from(caseAssignments).where(eq(caseAssignments.caseId, caseId));
  if (access !== "checked_by_caller") {
    const onCase = access === "member_or_on_case" && onCaseOf(people, session.userId).onCase;
    if (!onCase) await assertCanWrite(tx, scope, session);
  }
  return {
    c: row.c,
    patient: { ...row.p, initials: initialsOf(row.p.firstName, row.p.lastName) },
    scope,
    people,
  };
}

export function onCaseOf(people: readonly AssignmentDb[], userId: string) {
  const mine = people.filter((a) => a.userId === userId && isLive(a));
  return { onCase: mine.length > 0, onCaseRoles: mine.map((a) => a.role) };
}

export type Allowed = Extract<Decision, { allowed: true }>;

export function rule(
  action: RuleAction,
  session: UserSession,
  locked: Pick<LockedCase, "scope" | "people">,
  extra: Partial<RuleContext> = {},
  sentCall = false,
): Allowed {
  const actor = actorOf(session, locked.scope, { ...onCaseOf(locked.people, session.userId), sentCall });
  const d = decide(action, actor, { settings: locked.scope.settings, hasPlanner: locked.scope.hasPlanner, ...extra });
  if (!d.allowed) throw new MyCasesError(d.code, d.reason);
  return d;
}

export function assertPlanned(c: CaseDb) {
  if (c.cancelledAt) throw new MyCasesError("case_cancelled", "This case is cancelled.");
  if (c.status !== "planned") throw new MyCasesError("case_started", "This case has started: its plan no longer changes.");
}

const today = (scope: MissionScope) => todayIn(scope.settings.timeZone);

async function itemOrThrow(tx: MyCasesTx | typeof db, caseId: string, session: UserSession, scope: MissionScope) {
  const item = await caseItem(tx, caseId, session, today(scope), {
    seesPrivate: await privateViewer(tx, session),
    specialtyMinutes: scope.settings.specialtyMinutes,
  });
  if (!item) throw notFound("Case Not Found");
  return item;
}

/** Closes open calls of the case whose gap the live roles now fill. */
export async function closeFilledCalls(tx: MyCasesTx, caseId: string, session: UserSession) {
  const people = await tx.select().from(caseAssignments).where(eq(caseAssignments.caseId, caseId));
  const liveRoles = new Set(people.filter(isLive).map((a) => a.role));
  const open = await tx.select().from(caseCalls).where(and(eq(caseCalls.caseId, caseId), isNull(caseCalls.closedAt)));
  const filled = open.filter((k) => rolesForGap(k.gap).some((r) => liveRoles.has(r)));
  if (filled.length === 0) return;
  await tx
    .update(caseCalls)
    .set({ closedAt: new Date(), closedById: session.userId, closedByName: sessionName(session), closeReason: "filled" })
    .where(inArray(caseCalls.id, filled.map((k) => k.id)));
}

// ── List ───────────────────────────────────────────────────────────────────────────────────

export interface ListQuery {
  missionId: string | null;
  from?: string;
  to?: string;
  mine: boolean;
}

export async function listCases(q: ListQuery, session: UserSession): Promise<CaseListResponse> {
  // Q24: a mission's list for its members, planners, anesthesia leads and admins; anyone else
  // gets the unknown-mission 404. My cases (mine=1) lists the caller's own cases only, so it
  // stays open (the reminder and the waiting queue are left out there anyway).
  const scope = q.mine ? await loadScope(db, q.missionId, session) : await loadReadableScope(db, q.missionId, session);
  const range = defaultRange(scope.settings.timeZone);
  const from = q.from ?? range.from;
  const to = q.to ?? (q.from ? q.from : range.to);
  if (to < from) throw invalid(["to must not be before from"]);
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (span > MY_CASES_LIMITS.rangeDaysMax) throw invalid([`at most ${MY_CASES_LIMITS.rangeDaysMax} days`]);
  const where = q.mine
    ? and(mineFilter(session.userId), rangeFilter(from, to), q.missionId ? missionFilter(q.missionId) : undefined)
    : and(missionFilter(q.missionId), rangeFilter(from, to));
  const seesPrivate = await privateViewer(db, session);
  const cases = await caseItems(db, where, session, range.today, {
    seesPrivate,
    specialtyMinutes: scope.settings.specialtyMinutes,
  });
  const waiting = q.mine ? [] : await waitingPatients(db, q.missionId, session, seesPrivate(q.missionId));
  const me = actorOf(session, scope);
  // D10: missions in draft mode with a planner marked; shown to planners and admins.
  const wantsReminder = !q.mine && scope.hasPlanner && (me.isAdmin || me.isPlanner);
  const reminder =
    wantsReminder && (await noListTomorrow(db, scope, session, waiting.length)) ? ("no_list_tomorrow" as const) : null;
  return {
    missionId: q.missionId,
    today: range.today,
    timeZone: zoneOrUtc(scope.settings.timeZone),
    cases,
    waiting,
    reminder,
    warnings: caseWarnings(cases),
  };
}

// ── Plan, move, cancel, confirm ────────────────────────────────────────────────────────────

async function accountName(tx: MyCasesTx, userId: string, session: UserSession): Promise<string | null> {
  const [u] = await tx
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)))
    .limit(1);
  return u ? [u.firstName, u.lastName].filter(Boolean).join(" ") : null;
}

export async function planCase(input: PlanCaseInput, session: UserSession) {
  const name = sessionName(session);
  const adds: (CareTeamAdd | null)[] = [];
  const fill = emptyFill();
  const result = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    const [patient] = await tx
      .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
      .from(patients)
      .where(and(eq(patients.id, input.patientId), demoSpaceFilter(patients.demoSpace, session)))
      .limit(1);
    if (!patient) throw notFound("Patient Not Found");
    if (input.id) {
      const [existing] = await tx.select().from(surgicalCases).where(eq(surgicalCases.id, input.id)).limit(1);
      if (existing) {
        if (existing.patientId !== input.patientId) throw invalid(["id belongs to another case"]);
        return { id: existing.id, created: false, scope, asked: false };
      }
    }
    const myRole: AssignmentRole = input.myRole ?? "surgeon";
    const d = rule("plan_case", session, { scope, people: [] }, { role: myRole });
    let encounterId: string | null = null;
    if (input.encounterId) {
      const [enc] = await tx
        .select({ patientId: patientEncounters.patientId })
        .from(patientEncounters)
        .where(eq(patientEncounters.id, input.encounterId))
        .limit(1);
      if (enc && enc.patientId !== input.patientId) throw invalid(["encounterId belongs to another patient"]);
      if (enc) encounterId = input.encounterId;
    }
    const now = new Date();
    const id = input.id ?? randomUUID();
    const onGround = scope.settings.itinerary === "on_ground";
    await tx.insert(surgicalCases).values({
      id,
      patientId: input.patientId,
      encounterId,
      missionId: scope.missionId,
      hospital: input.hospital ?? null,
      operation: input.operation,
      status: "planned",
      createdAt: now,
      createdById: session.userId,
      createdByName: name,
      deviceId: "web",
      plannedOn: input.plannedOn,
      room: input.room ?? null,
      listPosition: input.listPosition ?? null,
      plannedMinutes: input.plannedMinutes ?? null,
      standby: input.standby ?? false,
      ...(onGround ? { confirmedAt: now, confirmedById: session.userId, confirmedByName: name } : {}),
      planChangedAt: now,
      planChangedByName: name,
    });
    let asked = false;
    // A clinician planning live is put on in the state the rule gives.
    if (d.state) {
      await tx.insert(caseAssignments).values({
        caseId: id,
        patientId: input.patientId,
        missionId: scope.missionId,
        scopeKey: scope.scopeKey,
        userId: session.userId,
        name,
        role: myRole,
        state: d.state,
        via: "self",
        addedById: session.userId,
        addedByName: name,
        publishedAt: d.state === "on" ? now : null,
      });
      if (d.state === "on") adds.push(await addCareTeamPlace(tx, input.patientId, session.userId, myRole, session.userId));
      asked = d.state === "asked";
    }
    // Round 2 (Q37): a case planned into a room takes the room's team for empty roles.
    if (input.room) await fillFromTeams(tx, scope, input.plannedOn, input.room, session, fill, now);
    return { id, created: true, scope, asked };
  });
  await afterCareTeamAdds(adds);
  await afterFill(fill, result.scope, session);
  const item = await itemOrThrow(db, result.id, session, result.scope);
  if (result.asked) {
    await sendCaseNotice({
      kind: "asked",
      to: plannersOrAdmins(result.scope),
      actorId: session.userId,
      message: noticeText.asked(name, item.operation, item.patient.initials, item.plannedOn),
      missionId: result.scope.missionId,
      day: item.plannedOn,
      patientId: item.patientId,
    });
  }
  return { created: result.created, case: item };
}

/** Who hears about asks and leaves: the mission's planners (none marked: nobody, admins plan). */
export function plannersOrAdmins(scope: MissionScope): string[] {
  return plannersOf(scope);
}

const liveUserIds = (people: readonly AssignmentDb[]) => people.filter(isLive).map((a) => a.userId);

export async function patchCase(caseId: string, patch: CasePlanPatch, session: UserSession) {
  const name = sessionName(session);
  const fill = emptyFill();
  const out = await db.transaction(async (tx) => {
    const locked = await lockCase(tx, caseId, session);
    assertPlanned(locked.c);
    rule("arrange", session, locked);
    const now = new Date();
    await tx
      .update(surgicalCases)
      .set({ ...patch, planChangedAt: now, planChangedByName: name, updatedAt: now })
      .where(eq(surgicalCases.id, caseId));
    const moved =
      (patch.plannedOn !== undefined && patch.plannedOn !== locked.c.plannedOn) ||
      (patch.room !== undefined && patch.room !== locked.c.room) ||
      (patch.listPosition !== undefined && patch.listPosition !== locked.c.listPosition);
    // Round 2 (Q37): a case given a day or room takes the room's team for empty roles.
    const day = patch.plannedOn !== undefined ? patch.plannedOn : locked.c.plannedOn;
    const room = patch.room !== undefined ? patch.room : locked.c.room;
    const placed = (patch.plannedOn !== undefined && patch.plannedOn !== locked.c.plannedOn) || (patch.room !== undefined && patch.room !== locked.c.room);
    if (placed && day && room) await fillFromTeams(tx, locked.scope, day, room, session, fill, now);
    return { locked, moved };
  });
  await afterFill(fill, out.locked.scope, session);
  const item = await itemOrThrow(db, caseId, session, out.locked.scope);
  if (out.moved) {
    await sendCaseNotice({
      kind: "moved",
      to: liveUserIds(out.locked.people),
      actorId: session.userId,
      message: noticeText.moved(item.operation, item.patient.initials, item.plannedOn, item.room),
      missionId: item.missionId,
      day: item.plannedOn,
      patientId: item.patientId,
    });
  }
  return item;
}

export function readReason(body: unknown): string {
  const r = body && typeof body === "object" ? (body as Record<string, unknown>).reason : undefined;
  const reason = typeof r === "string" ? r.trim() : "";
  if (!reason || reason.length > MY_CASES_LIMITS.reasonLength) {
    throw invalid([`reason is needed, up to ${MY_CASES_LIMITS.reasonLength} characters`]);
  }
  return reason;
}

export async function cancelCase(caseId: string, reason: string, session: UserSession) {
  const name = sessionName(session);
  const locked = await db.transaction(async (tx) => {
    const locked = await lockCase(tx, caseId, session);
    assertPlanned(locked.c);
    rule("cancel", session, locked);
    const now = new Date();
    await tx
      .update(surgicalCases)
      .set({
        cancelledAt: now,
        cancelledById: session.userId,
        cancelledByName: name,
        cancelReason: reason,
        planChangedAt: now,
        planChangedByName: name,
        updatedAt: now,
      })
      .where(eq(surgicalCases.id, caseId));
    await tx
      .update(caseCalls)
      .set({ closedAt: now, closedById: session.userId, closedByName: name, closeReason: "withdrawn" })
      .where(and(eq(caseCalls.caseId, caseId), isNull(caseCalls.closedAt)));
    return locked;
  });
  const item = await itemOrThrow(db, caseId, session, locked.scope);
  await sendCaseNotice({
    kind: "cancelled",
    to: liveUserIds(locked.people),
    actorId: session.userId,
    message: noticeText.cancelled(name, item.operation, item.patient.initials, item.plannedOn, reason),
    missionId: item.missionId,
    day: item.plannedOn,
    patientId: item.patientId,
  });
  return item;
}

export async function confirmCase(caseId: string, session: UserSession) {
  const name = sessionName(session);
  const locked = await db.transaction(async (tx) => {
    const locked = await lockCase(tx, caseId, session);
    if (locked.c.cancelledAt) throw new MyCasesError("case_cancelled", "This case is cancelled.");
    rule("confirm", session, locked);
    if (!locked.c.confirmedAt) {
      const now = new Date();
      await tx
        .update(surgicalCases)
        .set({ confirmedAt: now, confirmedById: session.userId, confirmedByName: name, updatedAt: now })
        .where(eq(surgicalCases.id, caseId));
    }
    return locked;
  });
  return itemOrThrow(db, caseId, session, locked.scope);
}

// ── Start (D7) ─────────────────────────────────────────────────────────────────────────────

export async function startCase(caseId: string, input: StartCaseInput, session: UserSession) {
  const name = sessionName(session);
  const out = await db.transaction(async (tx) => {
    const locked = await lockCase(tx, caseId, session, "member_or_on_case");
    if (locked.c.cancelledAt) throw new MyCasesError("case_cancelled", "This case is cancelled.");
    // Already started: 200, unchanged.
    if (locked.c.status !== "planned") return { locked, staffAdded: 0 };
    rule("start", session, locked);
    const now = new Date();
    const startedAt = input.startedAt ? new Date(input.startedAt) : now;
    const deviceId = input.deviceId ?? "web";
    await tx
      .update(surgicalCases)
      .set({
        status: "running",
        // Q38: set once, never moved.
        ...(locked.c.startedAt ? {} : { startedAt }),
        chartingUserId: session.userId,
        chartingUserName: name,
        chartingDeviceId: deviceId,
        chartingSince: startedAt,
        ...(input.staffingMode ? { staffingMode: input.staffingMode } : {}),
        ...(input.monitors ? { monitors: input.monitors as CaseDb["monitors"] } : {}),
        ...(locked.c.confirmedAt ? {} : { confirmedAt: now, confirmedById: session.userId, confirmedByName: name }),
        updatedAt: now,
      })
      .where(eq(surgicalCases.id, caseId));
    const live = locked.people.filter(isLive);
    if (live.length) {
      await tx.insert(caseStaff).values(
        live.map((a) => ({
          id: randomUUID(),
          caseId,
          patientId: locked.c.patientId,
          userId: a.userId,
          name: a.name,
          role: startStaffRole(a.role),
          fromAt: startedAt,
          createdAt: now,
          authorId: session.userId,
          authorName: name,
          deviceId,
          uploadedById: session.userId,
        })),
      );
    }
    await tx
      .update(patients)
      .set({ status: "Peri-Op / In Surgery", updatedAt: now })
      .where(eq(patients.id, locked.c.patientId));
    return { locked, staffAdded: live.length };
  });
  return { case: await itemOrThrow(db, caseId, session, out.locked.scope), staffAdded: out.staffAdded };
}

// ── People ─────────────────────────────────────────────────────────────────────────────────

export async function assign(caseId: string, input: AssignInput, session: UserSession) {
  const name = sessionName(session);
  const adds: (CareTeamAdd | null)[] = [];
  const out = await db.transaction(async (tx) => {
    const locked = await lockCase(tx, caseId, session);
    if (input.id) {
      const [existing] = await tx.select().from(caseAssignments).where(eq(caseAssignments.id, input.id)).limit(1);
      if (existing) {
        if (existing.caseId !== caseId) throw invalid(["id belongs to another case"]);
        return { locked, row: existing, created: false, other: false };
      }
    }
    assertPlanned(locked.c);
    const self = !input.localStaffId && !input.name && (!input.userId || input.userId === session.userId);
    let userId: string | null = null;
    let personName: string;
    let localStaffId: string | null = null;
    let state: "on" | "asked";
    if (self) {
      const d = rule("put_me_on", session, locked, { role: input.role });
      state = d.state === "asked" ? "asked" : "on";
      userId = session.userId;
      personName = name;
    } else {
      rule("assign_other", session, locked, { role: input.role });
      state = "on";
      if (input.userId) {
        const n = await accountName(tx, input.userId, session);
        if (!n) throw notFound("Account Not Found");
        userId = input.userId;
        personName = n;
      } else if (input.localStaffId) {
        const [s] = await tx
          .select({ name: missionLocalStaff.name })
          .from(missionLocalStaff)
          .where(
            and(
              eq(missionLocalStaff.id, input.localStaffId),
              eq(missionLocalStaff.scopeKey, locked.scope.scopeKey),
              demoSpaceFilter(missionLocalStaff.demoSpace, session),
            ),
          )
          .limit(1);
        if (!s) throw notFound("Local staff Not Found");
        localStaffId = input.localStaffId;
        personName = input.name ?? s.name;
      } else {
        personName = input.name!;
      }
    }
    if (userId && locked.people.some((a) => a.userId === userId && a.removedAt == null)) {
      throw new MyCasesError("already_on", "This person is already on this case.");
    }
    const now = new Date();
    const [row] = await tx
      .insert(caseAssignments)
      .values({
        ...(input.id ? { id: input.id } : {}),
        caseId,
        patientId: locked.c.patientId,
        missionId: locked.c.missionId,
        scopeKey: locked.scope.scopeKey,
        userId,
        name: personName,
        localStaffId,
        role: input.role,
        state,
        via: self ? "self" : "planner",
        addedById: session.userId,
        addedByName: name,
        publishedAt: state === "on" ? now : null,
      })
      .returning();
    if (state === "on") {
      await tx
        .update(surgicalCases)
        .set({ planChangedAt: now, planChangedByName: name, updatedAt: now })
        .where(eq(surgicalCases.id, caseId));
      if (userId) adds.push(await addCareTeamPlace(tx, locked.c.patientId, userId, input.role, session.userId));
      await closeFilledCalls(tx, caseId, session);
    }
    return { locked, row: row!, created: true, other: !self };
  });
  await afterCareTeamAdds(adds);
  if (out.created) {
    const { c, patient, scope } = out.locked;
    if (out.row.state === "asked") {
      await sendCaseNotice({
        kind: "asked",
        to: plannersOrAdmins(scope),
        actorId: session.userId,
        message: noticeText.asked(name, c.operation, patient.initials, c.plannedOn),
        missionId: c.missionId,
        day: c.plannedOn,
        patientId: c.patientId,
      });
    } else if (out.other && out.row.userId) {
      await sendCaseNotice({
        kind: "put_on",
        to: [out.row.userId],
        actorId: session.userId,
        message: noticeText.putOn(name, c.plannedOn, c.room, c.operation, patient.initials),
        missionId: c.missionId,
        day: c.plannedOn,
        patientId: c.patientId,
      });
    }
  }
  return { created: out.created, row: out.row };
}

export async function removeAssignment(assignmentId: string, session: UserSession) {
  const name = sessionName(session);
  const out = await db.transaction(async (tx) => {
    const [a] = await tx.select().from(caseAssignments).where(eq(caseAssignments.id, assignmentId)).limit(1);
    if (!a) throw notFound("Assignment Not Found");
    const locked = await lockCase(tx, a.caseId, session, "checked_by_caller");
    const row = locked.people.find((x) => x.id === assignmentId)!;
    // S2c: anyone may take themselves off; anything else needs the mission (members and up).
    if (row.userId !== session.userId) await assertCanWrite(tx, locked.scope, session);
    if (row.removedAt) return { locked, row, changed: false, wasLive: false, self: false };
    assertPlanned(locked.c);
    const self = row.userId === session.userId;
    if (self) rule("remove_self", session, locked, { role: row.role });
    else rule("remove_other", session, locked, { role: row.role });
    const now = new Date();
    const [updated] = await tx
      .update(caseAssignments)
      .set({ removedAt: now, removedById: session.userId, removedByName: name, updatedAt: now })
      .where(eq(caseAssignments.id, assignmentId))
      .returning();
    const wasLive = isLive(row);
    if (wasLive) {
      await tx
        .update(surgicalCases)
        .set({ planChangedAt: now, planChangedByName: name, updatedAt: now })
        .where(eq(surgicalCases.id, a.caseId));
    }
    return { locked, row: updated!, changed: true, wasLive, self };
  });
  if (out.changed && out.wasLive) {
    const { c, patient, scope } = out.locked;
    if (!out.self && out.row.userId) {
      await sendCaseNotice({
        kind: "taken_off",
        to: [out.row.userId],
        actorId: session.userId,
        message: noticeText.takenOff(name, c.plannedOn, c.operation, patient.initials),
        missionId: c.missionId,
        day: c.plannedOn,
        patientId: c.patientId,
      });
    } else if (out.self && (scope.settings.style !== "pick_own" || scope.hasPlanner)) {
      await sendCaseNotice({
        kind: "left",
        to: plannersOrAdmins(scope),
        actorId: session.userId,
        message: noticeText.left(name, c.operation, patient.initials, c.plannedOn),
        missionId: c.missionId,
        day: c.plannedOn,
        patientId: c.patientId,
      });
    }
  }
  return out.row;
}

// lib/my-cases/patientStart.ts
// Round 2 routes on a patient (contract: Round 2): the clearing plan (Q41) and "In Surgery"
// starting today's case, or making one when none is planned (Q26).
import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import {
  decide,
  todayIn,
  type ClearingPlanInput,
  type ClearingPlanResponse,
  type StartTodayInput,
  type StartTodayResponse,
} from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { db } from "@/db";
import { caseAssignments, patients, surgicalCases } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { patientSpecialtyNames } from "@/lib/specialties/read";
import { MyCasesError, notFound, sessionName } from "./http";
import { actorOf, assertCanWrite, canWriteMission, loadScope } from "./scope";
import { caseItem, isLive } from "./list";
import { startCase } from "./cases";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "./careTeam";

/** PATCH /patients/{id}/clearing-plan. The route has checked the chart rule. */
export async function setClearingPlan(patientId: string, input: ClearingPlanInput, session: UserSession): Promise<ClearingPlanResponse> {
  const set: Partial<typeof patients.$inferInsert> = {};
  if (input.plannedOperation !== undefined) set.plannedOperation = input.plannedOperation;
  if (input.plannedMinutes !== undefined) set.plannedMinutes = input.plannedMinutes;
  const where = and(eq(patients.id, patientId), demoSpaceFilter(patients.demoSpace, session));
  const [row] = Object.keys(set).length
    ? await db
        .update(patients)
        .set({ ...set, updatedAt: new Date() })
        .where(where)
        .returning({ id: patients.id, plannedOperation: patients.plannedOperation, plannedMinutes: patients.plannedMinutes })
    : await db
        .select({ id: patients.id, plannedOperation: patients.plannedOperation, plannedMinutes: patients.plannedMinutes })
        .from(patients)
        .where(where)
        .limit(1);
  if (!row) throw notFound("Patient Not Found");
  return { patientId: row.id, plannedOperation: row.plannedOperation ?? null, plannedMinutes: row.plannedMinutes ?? null };
}

/** POST /patients/{id}/start. The route has checked the chart rule. */
export async function startToday(patientId: string, input: StartTodayInput, session: UserSession): Promise<{ status: 200 | 201; body: StartTodayResponse }> {
  const [patient] = await db
    .select({
      id: patients.id,
      missionId: patients.missionId,
      plannedOperation: patients.plannedOperation,
      plannedMinutes: patients.plannedMinutes,
      specialties: patientSpecialtyNames("patients"),
    })
    .from(patients)
    .where(and(eq(patients.id, patientId), demoSpaceFilter(patients.demoSpace, session)))
    .limit(1);
  if (!patient) throw notFound("Patient Not Found");
  const missionId = input.missionId !== undefined ? input.missionId : (patient.missionId ?? null);
  const scope = await loadScope(db, missionId, session);
  const today = todayIn(scope.settings.timeZone);
  const missionWhere = missionId ? eq(surgicalCases.missionId, missionId) : isNull(surgicalCases.missionId);
  const todays = await db
    .select()
    .from(surgicalCases)
    .where(and(eq(surgicalCases.patientId, patientId), missionWhere, eq(surgicalCases.plannedOn, today), isNull(surgicalCases.cancelledAt)))
    .orderBy(asc(surgicalCases.room), asc(surgicalCases.listPosition), asc(surgicalCases.createdAt));
  const { caseId: _caseId, missionId: _m, operation: _o, myRole: _r, ...startInput } = input;

  // Already running today: unchanged.
  const running = todays.find((c) => c.status !== "planned");
  if (running) {
    // S2c: the mission's people, or someone on that case.
    const onIt = (await db.select({ id: caseAssignments.id }).from(caseAssignments).where(and(eq(caseAssignments.caseId, running.id), eq(caseAssignments.userId, session.userId), isNull(caseAssignments.removedAt))).limit(1)).length > 0;
    if (!onIt && !(await canWriteMission(db, scope, session))) throw notFound("Mission Not Found");
    const item = await caseItem(db, running.id, session, today);
    if (!item) throw notFound("Case Not Found");
    return { status: 200, body: { case: item, staffAdded: 0, made: false, laterCase: null } };
  }
  const planned = todays.filter((c) => c.status === "planned");
  if (planned.length) {
    const people = await db.select().from(caseAssignments).where(eq(caseAssignments.userId, session.userId));
    const mine = planned.find((c) => people.some((a) => a.caseId === c.id && isLive(a)));
    const chosen = mine ?? planned[0]!;
    const out = await startCase(chosen.id, startInput, session);
    return { status: 200, body: { ...out, made: false, laterCase: null } };
  }

  // None: make one, live in every style (Q26), then start it.
  await assertCanWrite(db, scope, session);
  const d = decide("start_new", actorOf(session, scope), { settings: scope.settings, hasPlanner: scope.hasPlanner });
  if (!d.allowed) throw new MyCasesError(d.code, d.reason);
  const name = sessionName(session);
  const operation = input.operation ?? patient.plannedOperation ?? patient.specialties?.[0] ?? "Surgery";
  const id = input.caseId ?? randomUUID();
  const adds: (CareTeamAdd | null)[] = [];
  await db.transaction(async (tx) => {
    const [clash] = await tx.select({ id: surgicalCases.id }).from(surgicalCases).where(eq(surgicalCases.id, id)).limit(1);
    if (clash) throw new MyCasesError("invalid", "Invalid request", ["caseId is already a case"]);
    const now = new Date();
    await tx.insert(surgicalCases).values({
      id,
      patientId,
      missionId,
      operation,
      status: "planned",
      createdAt: now,
      createdById: session.userId,
      createdByName: name,
      deviceId: input.deviceId ?? "web",
      plannedOn: today,
      plannedMinutes: patient.plannedMinutes ?? null,
      confirmedAt: now,
      confirmedById: session.userId,
      confirmedByName: name,
      planChangedAt: now,
      planChangedByName: name,
    });
    if (isClinician(session.accountType)) {
      const role = input.myRole ?? "surgeon";
      await tx.insert(caseAssignments).values({
        caseId: id,
        patientId,
        missionId,
        scopeKey: scope.scopeKey,
        userId: session.userId,
        name,
        role,
        state: "on",
        via: "self",
        addedById: session.userId,
        addedByName: name,
        publishedAt: now,
      });
      adds.push(await addCareTeamPlace(tx, patientId, session.userId, role, session.userId));
    }
  });
  await afterCareTeamAdds(adds);
  const out = await startCase(id, startInput, session);
  // A later planned case for the patient stays as it is (S2d); its day goes back to the client.
  const [later] = await db
    .select({ plannedOn: surgicalCases.plannedOn })
    .from(surgicalCases)
    .where(and(eq(surgicalCases.patientId, patientId), missionWhere, gt(surgicalCases.plannedOn, today), eq(surgicalCases.status, "planned"), isNull(surgicalCases.cancelledAt)))
    .orderBy(asc(surgicalCases.plannedOn))
    .limit(1);
  return { status: 201, body: { ...out, made: true, laterCase: later?.plannedOn ? { plannedOn: later.plannedOn } : null } };
}

// lib/my-cases/calls.ts
// "Ask who can take this" (D16; contract: Calls): send, answer, close. Recipients are approved
// clinicians on the mission (every approved clinician when the mission has no members), not
// already on the case, holding a specialty of the patient
// (surgeon, assistant) or Anesthesia (anesthesia). Under Pick your own the first answer takes the
// place; under the planner styles an answer is an ask.
import { and, eq, isNull } from "drizzle-orm";
import {
  callRecipients,
  CASE_LIST_CATEGORY,
  gapsOf,
  MY_CASES_LIMITS,
  roleForGap,
  rolesForGap,
  type CallGap,
} from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { db } from "@/db";
import { caseAssignments, caseCalls, notifications, patients, userNotifications, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { patientSpecialtyNames, personSpecialtyNames } from "@/lib/specialties/read";
import { addMember, missionIdsSql } from "@/lib/missions/membership";
import { MyCasesError, invalid, notFound, sessionName } from "./http";
import { assertPlanned, closeFilledCalls, lockCase, plannersOrAdmins, rule, type CaseAccess, type LockedCase } from "./cases";
import { isLive } from "./list";
import { addCareTeamPlace, afterCareTeamAdds, type CareTeamAdd } from "./careTeam";
import { noticeText, sendCaseNotice } from "./notices";
import { canWriteMission, type MyCasesTx } from "./scope";

/** The specialty an anesthesia call goes to (lib/specialties/builtin.ts). */
export const ANESTHESIA_SPECIALTY = "Anesthesia";

export function readGap(body: unknown): CallGap {
  const g = body && typeof body === "object" ? (body as Record<string, unknown>).gap : undefined;
  if (g !== "surgeon" && g !== "assistant" && g !== "anesthesia") throw invalid(["gap must be surgeon, assistant or anesthesia"]);
  return g;
}

interface Candidate {
  userId: string;
  isClinician: boolean;
  approved: boolean;
  specialties: string[];
}

/**
 * Approved accounts of the mission, or every approved account for the organization. A mission
 * nobody is a member of (no membership rows, common on installs that don't keep membership)
 * counts as having every approved account; the specialty rule still applies.
 */
async function candidatesOf(tx: MyCasesTx, missionId: string | null, session: UserSession): Promise<Candidate[]> {
  const all = await tx
    .select({ id: users.id, accountType: users.accountType, missions: missionIdsSql(users.id), specialties: personSpecialtyNames("users") })
    .from(users)
    .where(and(eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)));
  const members = missionId ? all.filter((r) => (r.missions ?? []).includes(missionId)) : all;
  const rows = members.length > 0 ? members : all;
  return rows.map((r) => ({
    userId: r.id,
    isClinician: isClinician(r.accountType),
    approved: true,
    specialties: r.specialties ?? [],
  }));
}

async function patientSpecialties(tx: MyCasesTx, patientId: string): Promise<string[]> {
  const [p] = await tx.select({ s: patientSpecialtyNames("patients") }).from(patients).where(eq(patients.id, patientId)).limit(1);
  return p?.s ?? [];
}

async function recipientsFor(tx: MyCasesTx, locked: LockedCase, gap: CallGap, session: UserSession) {
  const onCase = locked.people.filter((a) => a.userId && a.removedAt == null).map((a) => a.userId!);
  return callRecipients(
    await candidatesOf(tx, locked.c.missionId, session),
    gap,
    await patientSpecialties(tx, locked.c.patientId),
    onCase,
    ANESTHESIA_SPECIALTY,
  );
}

const gapFilled = (locked: LockedCase, gap: CallGap) =>
  !gapsOf(locked.people.filter(isLive).map((a) => a.role), { wantsAssistant: true }).includes(gap);

export async function sendCall(caseId: string, gap: CallGap, session: UserSession) {
  const name = sessionName(session);
  const out = await db.transaction(async (tx) => {
    const locked = await lockCase(tx, caseId, session);
    assertPlanned(locked.c);
    rule("call", session, locked, { gap });
    if (gapFilled(locked, gap)) throw new MyCasesError("gap_filled", "This case already has that person.");
    const now = new Date();
    const [open] = await tx
      .select()
      .from(caseCalls)
      .where(and(eq(caseCalls.caseId, caseId), eq(caseCalls.gap, gap), isNull(caseCalls.closedAt)))
      .limit(1);
    if (open) {
      if (now.getTime() - open.sentAt.getTime() < MY_CASES_LIMITS.callBlockMinutes * 60_000) {
        throw new MyCasesError("call_open", "A call for this place is already open.");
      }
      await tx.update(caseCalls).set({ closedAt: now, closeReason: "expired" }).where(eq(caseCalls.id, open.id));
    }
    const recipients = (await recipientsFor(tx, locked, gap, session)).filter((id) => id !== session.userId);
    if (recipients.length === 0) {
      const what = gap === "anesthesia" ? ANESTHESIA_SPECIALTY : "the patient's specialty";
      throw new MyCasesError("nobody_to_call", `Nobody on this mission holds ${what}.`);
    }
    const [call] = await tx
      .insert(caseCalls)
      .values({
        caseId,
        patientId: locked.c.patientId,
        missionId: locked.c.missionId,
        scopeKey: locked.scope.scopeKey,
        gap,
        sentById: session.userId,
        sentByName: name,
        sentAt: now,
        recipientCount: recipients.length,
      })
      .returning();
    return { locked, call: call!, recipients };
  });
  const { c, patient } = out.locked;
  await sendCaseNotice({
    kind: "call",
    to: out.recipients,
    actorId: session.userId,
    // The call is the notice's source: answering checks that its notice reached you (S2c).
    sourceId: out.call.id,
    message: noticeText.call(gap, c.plannedOn, c.room, c.operation, patient.initials),
    missionId: c.missionId,
    day: c.plannedOn,
    patientId: c.patientId,
  });
  return { call: out.call, recipients: out.recipients.length };
}

async function lockCall(tx: MyCasesTx, callId: string, session: UserSession, access: CaseAccess = "member") {
  const [call] = await tx.select().from(caseCalls).where(eq(caseCalls.id, callId)).limit(1);
  if (!call) throw notFound("Call Not Found");
  const locked = await lockCase(tx, call.caseId, session, access);
  const [fresh] = await tx.select().from(caseCalls).where(eq(caseCalls.id, callId)).for("update").limit(1);
  return { call: fresh!, locked };
}

/** The call's notice reached this account (its notification names the call as its source). */
async function wasSentCall(tx: MyCasesTx, callId: string, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: userNotifications.id })
    .from(userNotifications)
    .innerJoin(notifications, eq(notifications.id, userNotifications.notificationId))
    .where(and(eq(notifications.sourceId, callId), eq(notifications.category, CASE_LIST_CATEGORY), eq(userNotifications.userId, userId)))
    .limit(1);
  return !!row;
}

/** Who holds the call's place now (for a late answer), or who closed the call. */
function takenByOf(locked: LockedCase, call: typeof caseCalls.$inferSelect): string | null {
  const roles = rolesForGap(call.gap);
  const holder = locked.people.find((a) => isLive(a) && roles.includes(a.role));
  return holder?.name ?? call.closedByName ?? null;
}

export type AnswerOutcome =
  | { outcome: "on" | "offered"; row: typeof caseAssignments.$inferSelect }
  | { outcome: "taken"; row: null; takenByName: string | null };

/**
 * Answers a call. `answeredAt` (round 2, Q28): the answer was queued offline; when the place was
 * filled meanwhile the answer is `taken` (200) and the person is told, instead of 409 `taken`.
 * S2c: someone who isn't on the mission may answer a call whose notice reached them; when the
 * answer goes through they become a member (`team_members.how = 'call'`). Anyone else gets the
 * unknown-mission 404.
 */
export async function answerCall(callId: string, session: UserSession, answeredAt?: string): Promise<AnswerOutcome> {
  const name = sessionName(session);
  const adds: (CareTeamAdd | null)[] = [];
  const out = await db.transaction(async (tx) => {
    const { call, locked } = await lockCall(tx, callId, session, "checked_by_caller");
    const member = await canWriteMission(tx, locked.scope, session);
    const sent = await wasSentCall(tx, call.id, session.userId);
    if (!member && !sent) throw notFound("Mission Not Found");
    const late = answeredAt !== undefined;
    if (call.closedAt) {
      if (late) return { call, locked, row: null, takenByName: takenByOf(locked, call) };
      throw new MyCasesError("taken", "Taken");
    }
    assertPlanned(locked.c);
    const eligible = sent || (await recipientsFor(tx, locked, call.gap, session)).includes(session.userId);
    const d = rule("answer_call", session, locked, { gap: call.gap, eligible });
    if (locked.people.some((a) => a.userId === session.userId && a.removedAt == null)) {
      throw new MyCasesError("already_on", "You are already on this case.");
    }
    if (gapFilled(locked, call.gap)) {
      if (late) return { call, locked, row: null, takenByName: takenByOf(locked, call) };
      throw new MyCasesError("taken", "Taken");
    }
    const now = new Date();
    // S2c: the answer goes through, so someone the call reached becomes a member of the mission.
    if (!member && locked.scope.missionId) {
      await addMember(tx, { userId: session.userId, missionId: locked.scope.missionId, how: "call", byId: call.sentById, byName: call.sentByName });
    }
    const state = d.state === "asked" ? "asked" : "on";
    const role = roleForGap(call.gap);
    const [row] = await tx
      .insert(caseAssignments)
      .values({
        caseId: locked.c.id,
        patientId: locked.c.patientId,
        missionId: locked.c.missionId,
        scopeKey: locked.scope.scopeKey,
        userId: session.userId,
        name,
        role,
        state,
        via: "call",
        addedById: session.userId,
        addedByName: name,
        publishedAt: state === "on" ? now : null,
      })
      .returning();
    if (state === "on") {
      adds.push(await addCareTeamPlace(tx, locked.c.patientId, session.userId, role, session.userId));
      await closeFilledCalls(tx, locked.c.id, session);
    }
    return { call, locked, row: row!, takenByName: null };
  });
  await afterCareTeamAdds(adds);
  const { c, patient, scope } = out.locked;
  if (!out.row) {
    await sendCaseNotice({
      kind: "call_already_taken",
      to: [session.userId],
      actorId: null,
      message: noticeText.callAlreadyTaken(out.call.gap, c.operation, patient.initials, c.plannedOn),
      missionId: c.missionId,
      day: c.plannedOn,
      patientId: c.patientId,
    });
    return { outcome: "taken", row: null, takenByName: out.takenByName };
  }
  if (out.row.state === "on") {
    await sendCaseNotice({
      kind: "call_taken",
      to: [out.call.sentById],
      actorId: session.userId,
      message: noticeText.callTaken(name, out.call.gap, c.operation, patient.initials),
      missionId: c.missionId,
      day: c.plannedOn,
      patientId: c.patientId,
    });
  } else {
    await sendCaseNotice({
      kind: "asked",
      to: plannersOrAdmins(scope),
      actorId: session.userId,
      message: noticeText.asked(name, c.operation, patient.initials, c.plannedOn),
      missionId: c.missionId,
      day: c.plannedOn,
      patientId: c.patientId,
    });
  }
  return out.row.state === "on" ? { outcome: "on", row: out.row } : { outcome: "offered", row: out.row };
}

export async function closeCall(callId: string, session: UserSession) {
  return db.transaction(async (tx) => {
    const { call, locked } = await lockCall(tx, callId, session);
    rule("close_call", session, locked, { gap: call.gap }, call.sentById === session.userId);
    if (call.closedAt) return call;
    const [closed] = await tx
      .update(caseCalls)
      .set({ closedAt: new Date(), closedById: session.userId, closedByName: sessionName(session), closeReason: "withdrawn" })
      .where(eq(caseCalls.id, callId))
      .returning();
    return closed!;
  });
}


// apps/web/lib/my-cases/filledCalls.ts
//
// Open calls a fill closed, and telling who sent them. Any fill closes the call for that place:
// someone answering, a planner putting someone on, publish, or the room team filling an empty
// place (S2d). The sender is told who took the place as an answer tells them (`call_taken`),
// unless they made the fill themselves. Kept apart from cases.ts so roomTeams.ts can use it.

import { and, eq, inArray, isNull } from "drizzle-orm";
import { initialsOf, rolesForGap, type CallGap } from "@firstline/shared/my-cases";
import { db } from "@/db";
import { caseAssignments, caseCalls, patients, surgicalCases } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { sessionName } from "./http";
import { isLive } from "./list";
import { noticeText, sendCaseNotice } from "./notices";
import type { MyCasesTx } from "./scope";

/** A call a fill closed. */
export interface FilledCall {
  callId: string;
  caseId: string;
  sentById: string | null;
  gap: CallGap;
  /** Who now holds the place (the newest live person in a role the call asked for). */
  filledByName: string;
}

/** Closes the case's open calls whose place now has someone (reason `filled`); returns them. */
export async function closeFilledCalls(tx: MyCasesTx, caseId: string, session: UserSession): Promise<FilledCall[]> {
  const people = await tx.select().from(caseAssignments).where(eq(caseAssignments.caseId, caseId));
  const live = people.filter(isLive);
  const open = await tx.select().from(caseCalls).where(and(eq(caseCalls.caseId, caseId), isNull(caseCalls.closedAt)));
  const out: FilledCall[] = [];
  for (const call of open) {
    const roles = new Set<string>(rolesForGap(call.gap));
    const holders = live
      .filter((a) => roles.has(a.role))
      .sort((a, b) => +(b.publishedAt ?? b.createdAt) - +(a.publishedAt ?? a.createdAt));
    if (holders.length === 0) continue;
    out.push({ callId: call.id, caseId, sentById: call.sentById, gap: call.gap, filledByName: holders[0]!.name });
  }
  if (out.length === 0) return out;
  await tx
    .update(caseCalls)
    .set({ closedAt: new Date(), closedById: session.userId, closedByName: sessionName(session), closeReason: "filled" })
    .where(inArray(caseCalls.id, out.map((k) => k.callId)));
  return out;
}

/** After the transaction: tells each call's sender who took the place (not the one who filled it). */
export async function tellCallers(filled: readonly FilledCall[], session: UserSession): Promise<number> {
  const toTell = filled.filter((f): f is FilledCall & { sentById: string } => !!f.sentById && f.sentById !== session.userId);
  if (toTell.length === 0) return 0;
  const rows = await db
    .select({
      id: surgicalCases.id,
      operation: surgicalCases.operation,
      plannedOn: surgicalCases.plannedOn,
      missionId: surgicalCases.missionId,
      patientId: surgicalCases.patientId,
      firstName: patients.firstName,
      lastName: patients.lastName,
    })
    .from(surgicalCases)
    .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
    .where(inArray(surgicalCases.id, [...new Set(toTell.map((f) => f.caseId))]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  let told = 0;
  for (const f of toTell) {
    const c = byId.get(f.caseId);
    if (!c) continue;
    told += await sendCaseNotice({
      kind: "call_taken",
      to: [f.sentById],
      actorId: session.userId,
      message: noticeText.callTaken(f.filledByName, f.gap, c.operation, initialsOf(c.firstName, c.lastName)),
      missionId: c.missionId,
      day: c.plannedOn,
      patientId: c.patientId,
    });
  }
  return told;
}

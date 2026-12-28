// lib/my-cases/careTeam.ts
// D8: being put on a case live (own pick, by a planner, a publish, an answered call) adds a
// care-team row: `surgeon` → role surgeon, lead only when the patient has no lead; every other
// role → assistant. A person already on the care team keeps their row as it is. Coming off a
// case leaves the care-team row. Typed and local staff names get none.
import { and, eq, isNull, sql } from "drizzle-orm";
import { careTeamRoleFor, type AssignmentRole } from "@firstline/shared/my-cases";
import { patientCareTeam } from "@/db/schema";
import { lockCareTeamPlace } from "@/lib/server/careTeamPlace";
import { syncCareTeamToPatient } from "@/lib/server/syncCareTeamToPatient";
import { addUserToPatientTelegramThread } from "@/lib/telegram-thread-sync";
import { errorSummary } from "@/lib/errorSummary";
import type { MyCasesTx } from "./scope";

export interface CareTeamAdd {
  patientId: string;
  userId: string;
}

/** Inside the write's transaction. Answers the pair when a row was added or brought back. */
export async function addCareTeamPlace(
  tx: MyCasesTx,
  patientId: string,
  userId: string,
  role: AssignmentRole,
  addedBy: string,
): Promise<CareTeamAdd | null> {
  await lockCareTeamPlace(tx, patientId, userId);
  const [existing] = await tx
    .select({ id: patientCareTeam.id, removedAt: patientCareTeam.removedAt })
    .from(patientCareTeam)
    .where(and(eq(patientCareTeam.patientId, patientId), eq(patientCareTeam.userId, userId)))
    .orderBy(sql`${patientCareTeam.removedAt} IS NULL DESC`)
    .limit(1);
  if (existing && existing.removedAt == null) return null;
  const [lead] = await tx
    .select({ id: patientCareTeam.id })
    .from(patientCareTeam)
    .where(and(eq(patientCareTeam.patientId, patientId), eq(patientCareTeam.isLead, true), isNull(patientCareTeam.removedAt)))
    .limit(1);
  const place = careTeamRoleFor(role, !!lead);
  const now = new Date();
  if (existing) {
    await tx
      .update(patientCareTeam)
      .set({ role: place.role, isLead: place.isLead, removedAt: null, updatedAt: now, assignedBy: addedBy, assignedAt: now })
      .where(eq(patientCareTeam.id, existing.id));
  } else {
    await tx.insert(patientCareTeam).values({
      patientId,
      userId,
      role: place.role,
      isLead: place.isLead,
      assignedAt: now,
      assignedBy: addedBy,
    });
  }
  return { patientId, userId };
}

/** After the transaction: the patient's care-team copy and the patient's chat thread. */
export async function afterCareTeamAdds(adds: readonly (CareTeamAdd | null)[]): Promise<void> {
  const done = new Set<string>();
  for (const add of adds) {
    if (!add) continue;
    try {
      if (!done.has(add.patientId)) {
        done.add(add.patientId);
        await syncCareTeamToPatient(add.patientId);
      }
      await addUserToPatientTelegramThread(add.patientId, add.userId);
    } catch (error) {
      console.error("[my-cases][care team] follow-up failed (non-fatal):", errorSummary(error));
    }
  }
}

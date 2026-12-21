// apps/web/lib/account/denyAccounts.ts
//
// What denying an account does, for both deny routes (pending sign-ups and
// accounts approved earlier). Every way in closes at once:
//
// - the account is not approved any more (every session check refuses it:
//   lib/dal.ts), its phone tokens (token_version) and web cookies
//   (web_session_version) stop working, also if it is approved again later;
// - its push devices are removed, so nothing more reaches its phones;
// - it leaves the care teams, patient conversations and staff conversations it
//   was in (care-team rows are soft-removed, so the history stays), which also
//   empties the sync buckets chosen by membership;
// - its Telegram staff-bot link is dropped.
//
// One user_profile_logs row per account records who denied it, and the
// patients whose care teams it left (so an admin can put it back after a
// mistaken denial).

import { and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  internalMessageThreadParticipants,
  patientCareTeam,
  pushDevices,
  telegramThreadParticipants,
  telegramThreads,
  userProfileLogs,
  users,
} from "@/db/schema";
import { nextTokenVersion } from "@/lib/sessionTokenAccount";
import { nextWebSessionVersion } from "@/lib/webSessions";
import { disconnectStaffBot } from "@/lib/staff-bot/linking";
import { syncCareTeamToPatient } from "@/lib/server/syncCareTeamToPatient";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DenyResult {
  denied: string[];
  careTeamPatientIds: string[];
}

export async function denyAccounts(userIds: unknown[], deniedBy: string): Promise<DenyResult> {
  const ids = [...new Set(userIds.map(String).filter((id) => UUID.test(id)))];
  if (ids.length === 0) return { denied: [], careTeamPatientIds: [] };

  const before = await db
    .select({ id: users.id, authorized: users.authorized })
    .from(users)
    .where(inArray(users.id, ids));
  const wasAuthorized = new Map(before.map((u) => [u.id, u.authorized]));
  const now = new Date();

  const leftTeams = await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        authorized: false,
        tokenVersion: nextTokenVersion(),
        webSessionVersion: nextWebSessionVersion(),
        denialDate: now,
        updatedAt: now,
      })
      .where(inArray(users.id, ids));

    await tx.delete(pushDevices).where(inArray(pushDevices.userId, ids));

    const teams = await tx
      .update(patientCareTeam)
      .set({ removedAt: now, updatedAt: now })
      .where(and(inArray(patientCareTeam.userId, ids), isNull(patientCareTeam.removedAt)))
      .returning({ patientId: patientCareTeam.patientId, userId: patientCareTeam.userId });

    await tx
      .delete(telegramThreadParticipants)
      .where(inArray(telegramThreadParticipants.userId, ids));
    for (const id of ids) {
      await tx
        .update(telegramThreads)
        .set({ participants: sql`array_remove(${telegramThreads.participants}, ${id})` })
        .where(sql`${id} = ANY(${telegramThreads.participants})`);
    }

    await tx
      .update(internalMessageThreadParticipants)
      .set({ leftAt: now })
      .where(
        and(
          inArray(internalMessageThreadParticipants.userId, ids),
          isNull(internalMessageThreadParticipants.leftAt),
        ),
      );

    const rows = Array.isArray(teams) ? teams : [];
    await tx.insert(userProfileLogs).values(
      ids.map((id) => ({
        userId: id,
        changedBy: deniedBy,
        isAdminAction: true,
        changes: [
          { field: "authorized", oldValue: wasAuthorized.get(id) ?? null, newValue: false },
          {
            field: "careTeams",
            oldValue: rows.filter((r) => r.userId === id).map((r) => r.patientId),
            newValue: [],
          },
        ],
      })),
    );
    return rows;
  });

  // The patients' JSON copy of their care team, after the commit.
  const patientIds = [...new Set(leftTeams.map((r) => r.patientId))];
  for (const patientId of patientIds) {
    try {
      await syncCareTeamToPatient(patientId);
    } catch (error) {
      console.error("[deny] care team copy not refreshed:", error instanceof Error ? error.message : error);
    }
  }
  await disconnectStaffBot(ids);

  return { denied: ids, careTeamPatientIds: patientIds };
}

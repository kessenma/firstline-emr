// apps/web/lib/account/denyAccounts.ts
//
// What denying an account does, for both deny routes (pending sign-ups and
// accounts approved earlier). Every way in closes at once:
//
// - the account is not approved any more (every session check refuses it:
//   lib/dal.ts), its phone tokens (token_version) and web cookies
//   (web_session_version) stop working, also if it is approved again later,
//   and its staff sessions end (lib/sessions/, after the commit);
// - its push devices are removed, so nothing more reaches its phones;
// - it leaves the care teams, patient conversations and staff conversations it
//   was in (care-team rows are soft-removed, so the history stays), which also
//   empties the sync buckets chosen by membership;
// - its Telegram staff-bot link is dropped.
//
// One user_profile_logs row per account records who denied it and exactly what was removed
// (care-team rows, patient-conversation rows and lists, staff-conversation rows), so approving
// it again within DENIAL_RESTORE_DAYS puts them back (lib/account/approveAccounts.ts).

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
import { endStaffSessionsAfter } from "@/lib/sessions";
import { syncCareTeamToPatient } from "@/lib/server/syncCareTeamToPatient";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a denial removed, kept on its log entry (the "authorized" change's `removed`). */
export interface DenialRemoved {
  /** The denial's moment: also users.denial_date, care_team.removed_at and staff left_at. */
  at: string;
  careTeamRows: Array<{ id: string; patientId: string; isLead: boolean }>;
  /** telegram_thread_participants rows (deleted). */
  patientThreadRows: Array<{ threadId: string; joinedAt: string | null }>;
  /** telegram_threads whose participants array listed the account. */
  patientThreadsListedIn: string[];
  /** internal_message_thread_participants rows (left_at set). */
  staffThreadRows: Array<{ id: string; threadId: string }>;
}

function asRows<T>(value: T[]): T[] {
  // The route tests' recording database answers writes with whatever they set up.
  return Array.isArray(value) ? value : [];
}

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
      .returning({
        id: patientCareTeam.id,
        patientId: patientCareTeam.patientId,
        userId: patientCareTeam.userId,
        isLead: patientCareTeam.isLead,
      });

    const patientThreads = await tx
      .delete(telegramThreadParticipants)
      .where(inArray(telegramThreadParticipants.userId, ids))
      .returning({
        threadId: telegramThreadParticipants.threadId,
        userId: telegramThreadParticipants.userId,
        joinedAt: telegramThreadParticipants.joinedAt,
      });
    // Threads that listed the account in their participants array (with or without a row).
    const listedIn = new Map<string, string[]>();
    for (const id of ids) {
      const listed = await tx
        .update(telegramThreads)
        .set({ participants: sql`array_remove(${telegramThreads.participants}, ${id})` })
        .where(sql`${id} = ANY(${telegramThreads.participants})`)
        .returning({ id: telegramThreads.id });
      listedIn.set(id, asRows(listed).map((t) => t.id));
    }

    const staffThreads = await tx
      .update(internalMessageThreadParticipants)
      .set({ leftAt: now })
      .where(
        and(
          inArray(internalMessageThreadParticipants.userId, ids),
          isNull(internalMessageThreadParticipants.leftAt),
        ),
      )
      .returning({
        id: internalMessageThreadParticipants.id,
        threadId: internalMessageThreadParticipants.threadId,
        userId: internalMessageThreadParticipants.userId,
      });

    const rows = asRows(teams);
    const patientRows = asRows(patientThreads);
    const staffRows = asRows(staffThreads);
    // Exactly what was removed, so approving the account again within DENIAL_RESTORE_DAYS
    // puts it back (lib/account/approveAccounts.ts).
    await tx.insert(userProfileLogs).values(
      ids.map((id) => {
        const mine = rows.filter((r) => r.userId === id);
        const myPatientRows = patientRows.filter((r) => r.userId === id);
        const myListed = listedIn.get(id) ?? [];
        const myStaffRows = staffRows.filter((r) => r.userId === id);
        const removed: DenialRemoved = {
          at: now.toISOString(),
          careTeamRows: mine.map((r) => ({ id: r.id, patientId: r.patientId, isLead: r.isLead })),
          patientThreadRows: myPatientRows.map((r) => ({
            threadId: r.threadId,
            joinedAt: r.joinedAt ? new Date(r.joinedAt).toISOString() : null,
          })),
          patientThreadsListedIn: myListed,
          staffThreadRows: myStaffRows.map((r) => ({ id: r.id, threadId: r.threadId })),
        };
        return {
          userId: id,
          changedBy: deniedBy,
          isAdminAction: true,
          changes: [
            { field: "authorized", oldValue: wasAuthorized.get(id) ?? null, newValue: false, removed },
            {
              field: "careTeams",
              oldValue: mine.map((r) => r.patientId),
              newValue: [],
            },
            {
              field: "patientConversations",
              oldValue: [...new Set([...myPatientRows.map((r) => r.threadId), ...myListed])],
              newValue: [],
            },
            {
              field: "staffConversations",
              oldValue: myStaffRows.map((r) => r.threadId),
              newValue: [],
            },
          ],
        };
      }),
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
  // The version numbers above already refuse every token; a failure here is logged.
  await endStaffSessionsAfter(ids, { reason: "ended_by_admin", now });

  return { denied: ids, careTeamPatientIds: patientIds };
}

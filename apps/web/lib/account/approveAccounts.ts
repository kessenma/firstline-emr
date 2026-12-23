// Docs: https://docs.firstline.care/admin/users/
// apps/web/lib/account/approveAccounts.ts
//
// Approving accounts (POST /api/admin/POST/approve-users and re-approve-users). Kyle's rule:
// approving a DENIED account again within DENIAL_RESTORE_DAYS of the denial puts back the
// memberships the denial removed (care teams, patient conversations, staff conversations),
// read from what the denial logged (lib/account/denyAccounts.ts). Sessions and push devices are
// not restored: they come back when the person signs in. After the window nothing is put back,
// and the log says so.
//
// Only rows still exactly as the denial left them come back: a care-team row whose removed_at
// is still the denial's moment (and no newer active row for that patient), a staff-thread row
// whose left_at is still that moment, a patient thread that still exists. A restored lead
// stays lead only while the patient has no other active lead.
//
// One user_profile_logs row per account: the approval, plus what was put back.

import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  internalMessageThreadParticipants,
  patientCareTeam,
  telegramThreadParticipants,
  telegramThreads,
  userProfileLogs,
  users,
} from "@/db/schema";
import type { ProfileChange } from "@/db/schema/userProfileLogs";
import { MEMBERSHIP_LOG_FIELDS, withinRestoreWindow } from "@firstline/shared/user";
import { syncCareTeamToPatient } from "@/lib/server/syncCareTeamToPatient";
import type { DenialRemoved } from "./denyAccounts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RestoredMemberships {
  careTeams: string[];
  patientConversations: string[];
  staffConversations: string[];
}

export interface ApproveResult {
  approved: string[];
  /** Per account that was denied and approved again within the window. */
  restored: Record<string, RestoredMemberships>;
  /** Accounts approved again too late for anything to be put back. */
  tooLate: string[];
}

/** The `removed` record of an account's latest denial log entry, if any. */
async function latestDenial(tx: typeof db, userId: string): Promise<DenialRemoved | null> {
  const rows = await tx
    .select({ changes: userProfileLogs.changes })
    .from(userProfileLogs)
    .where(eq(userProfileLogs.userId, userId))
    .orderBy(desc(userProfileLogs.changedAt))
    .limit(50);
  for (const row of rows) {
    const changes = Array.isArray(row.changes) ? row.changes : [];
    const authorized = changes.find((c) => c.field === "authorized");
    if (!authorized) continue;
    if (authorized.newValue === true) return null; // approved since: nothing pending
    if (authorized.newValue === false) return isDenialRemoved(authorized.removed) ? authorized.removed : null;
  }
  return null;
}

function isDenialRemoved(value: unknown): value is DenialRemoved {
  const v = value as DenialRemoved | null;
  return (
    !!v &&
    typeof v.at === "string" &&
    Array.isArray(v.careTeamRows) &&
    Array.isArray(v.patientThreadRows) &&
    Array.isArray(v.patientThreadsListedIn) &&
    Array.isArray(v.staffThreadRows)
  );
}

/** Put back what one denial removed. Runs inside the approval's transaction. */
async function restore(tx: typeof db, userId: string, removed: DenialRemoved, now: Date): Promise<RestoredMemberships> {
  const at = new Date(removed.at);
  const out: RestoredMemberships = { careTeams: [], patientConversations: [], staffConversations: [] };

  // Care teams: the denial's own soft-removed rows, unless the patient has an active row for
  // this account again.
  for (const row of removed.careTeamRows) {
    const leadTaken =
      row.isLead &&
      (
        await tx
          .select({ id: patientCareTeam.id })
          .from(patientCareTeam)
          .where(
            and(
              eq(patientCareTeam.patientId, row.patientId),
              eq(patientCareTeam.isLead, true),
              isNull(patientCareTeam.removedAt),
            ),
          )
          .limit(1)
      ).length > 0;
    const back = await tx
      .update(patientCareTeam)
      .set({ removedAt: null, updatedAt: now, ...(leadTaken ? { isLead: false } : {}) })
      .where(
        and(
          eq(patientCareTeam.id, row.id),
          eq(patientCareTeam.userId, userId),
          eq(patientCareTeam.removedAt, at),
          sql`not exists (select 1 from patient_care_team a where a.patient_id = ${row.patientId} and a.user_id = ${userId} and a.removed_at is null)`,
        ),
      )
      .returning({ patientId: patientCareTeam.patientId });
    for (const r of Array.isArray(back) ? back : []) out.careTeams.push(r.patientId);
  }

  // Patient conversations: rows were deleted, so add them again where the thread still
  // exists and has no row for this account; the threads' participant lists too.
  const threadIds = [
    ...new Set([...removed.patientThreadRows.map((r) => r.threadId), ...removed.patientThreadsListedIn]),
  ].filter((id) => UUID.test(id));
  if (threadIds.length > 0) {
    const existing = await tx
      .select({ id: telegramThreads.id })
      .from(telegramThreads)
      .where(inArray(telegramThreads.id, threadIds));
    const alive = new Set(existing.map((t) => t.id));
    const haveRow = new Set(
      (
        await tx
          .select({ threadId: telegramThreadParticipants.threadId })
          .from(telegramThreadParticipants)
          .where(
            and(
              eq(telegramThreadParticipants.userId, userId),
              inArray(telegramThreadParticipants.threadId, threadIds),
            ),
          )
      ).map((r) => r.threadId),
    );
    const rowsBack = removed.patientThreadRows.filter((r) => alive.has(r.threadId) && !haveRow.has(r.threadId));
    if (rowsBack.length > 0) {
      await tx.insert(telegramThreadParticipants).values(
        rowsBack.map((r) => ({
          threadId: r.threadId,
          userId,
          ...(r.joinedAt ? { joinedAt: new Date(r.joinedAt) } : {}),
        })),
      );
    }
    const listsBack = removed.patientThreadsListedIn.filter((id) => alive.has(id));
    if (listsBack.length > 0) {
      await tx
        .update(telegramThreads)
        .set({ participants: sql`array_append(${telegramThreads.participants}, ${userId})` })
        .where(
          and(
            inArray(telegramThreads.id, listsBack),
            sql`not (${userId} = ANY(coalesce(${telegramThreads.participants}, '{}')))`,
          ),
        );
    }
    out.patientConversations = [
      ...new Set([...rowsBack.map((r) => r.threadId), ...listsBack]),
    ];
  }

  // Staff conversations: the rows the denial marked as left, still left at that moment.
  const staffIds = removed.staffThreadRows.map((r) => r.id).filter((id) => UUID.test(id));
  if (staffIds.length > 0) {
    const back = await tx
      .update(internalMessageThreadParticipants)
      .set({ leftAt: null })
      .where(
        and(
          inArray(internalMessageThreadParticipants.id, staffIds),
          eq(internalMessageThreadParticipants.userId, userId),
          eq(internalMessageThreadParticipants.leftAt, at),
        ),
      )
      .returning({ threadId: internalMessageThreadParticipants.threadId });
    out.staffConversations = (Array.isArray(back) ? back : []).map((r) => r.threadId);
  }

  return out;
}

/**
 * Approve `userIds` (pending or denied). Denied accounts approved again within the window get
 * their memberships back. `extraChanges` adds entries to an account's log row (missions).
 */
export async function approveAccounts(
  userIds: unknown[],
  approvedBy: string,
  options: { now?: Date; extraChanges?: (userId: string) => ProfileChange[] } = {},
): Promise<ApproveResult> {
  const ids = [...new Set(userIds.map(String).filter((id) => UUID.test(id)))];
  const result: ApproveResult = { approved: [], restored: {}, tooLate: [] };
  if (ids.length === 0) return result;
  const now = options.now ?? new Date();

  const before = await db
    .select({ id: users.id, authorized: users.authorized, denialDate: users.denialDate })
    .from(users)
    .where(inArray(users.id, ids));
  if (before.length === 0) return result;

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ authorized: true, approvalDate: now, denialDate: null, updatedAt: now })
      .where(inArray(users.id, before.map((u) => u.id)));

    const logs = [];
    for (const account of before) {
      const changes: ProfileChange[] = [];
      if (account.authorized !== true) {
        changes.push({ field: "authorized", oldValue: account.authorized ?? null, newValue: true });
      }
      if (account.authorized === false) {
        const removed = await latestDenial(tx as unknown as typeof db, account.id);
        const removedAnything =
          !!removed &&
          (removed.careTeamRows.length > 0 ||
            removed.patientThreadRows.length > 0 ||
            removed.patientThreadsListedIn.length > 0 ||
            removed.staffThreadRows.length > 0);
        if (removed && removedAnything) {
          if (withinRestoreWindow(account.denialDate ?? removed.at, now)) {
            const back = await restore(tx as unknown as typeof db, account.id, removed, now);
            result.restored[account.id] = back;
            changes.push(
              { field: MEMBERSHIP_LOG_FIELDS.careTeams, oldValue: [], newValue: back.careTeams, decision: "restored" },
              {
                field: MEMBERSHIP_LOG_FIELDS.patientConversations,
                oldValue: [],
                newValue: back.patientConversations,
                decision: "restored",
              },
              {
                field: MEMBERSHIP_LOG_FIELDS.staffConversations,
                oldValue: [],
                newValue: back.staffConversations,
                decision: "restored",
              },
            );
          } else {
            result.tooLate.push(account.id);
            changes.push({ field: MEMBERSHIP_LOG_FIELDS.memberships, oldValue: null, newValue: null, decision: "notRestored" });
          }
        }
      }
      changes.push(...(options.extraChanges?.(account.id) ?? []));
      if (changes.length > 0) {
        logs.push({ userId: account.id, changedBy: approvedBy, isAdminAction: true, changes });
      }
      result.approved.push(account.id);
    }
    if (logs.length > 0) await tx.insert(userProfileLogs).values(logs);
  });

  // The patients' JSON copy of their care team, after the commit.
  const patientIds = [...new Set(Object.values(result.restored).flatMap((r) => r.careTeams))];
  for (const patientId of patientIds) {
    try {
      await syncCareTeamToPatient(patientId);
    } catch (error) {
      console.error("[approve] care team copy not refreshed:", error instanceof Error ? error.message : error);
    }
  }
  return result;
}

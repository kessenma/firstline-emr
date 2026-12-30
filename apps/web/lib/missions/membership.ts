// lib/missions/membership.ts
// Who belongs to a mission (My cases round 2, Q24; docs/features/my-cases/contract.md, Round 2,
// Mission membership). The ONE place that reads or writes membership: rows in `team_members`.
// `users.missions` is kept by a database trigger as a copy of each person's current rows
// (db/migrations/my_cases_round2.sql) for code, phones and backups that still read the array;
// nothing in apps/web reads or writes the array outside this file
// (lib/missions/membership.guard.test.ts).
//
// Named for a team in a parent so a later "programs" plan can add its parent beside missions.

import { and, eq, inArray, isNull, sql, type SQL, type AnyColumn } from "drizzle-orm";
import type { MemberHow } from "@firstline/shared/my-cases";
import { db as appDb } from "@/db";
import { teamMembers } from "@/db/schema/myCases";
import { users } from "@/db/schema/users";

type AppDb = typeof appDb;
type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
export type MembershipDb = AppDb | Tx;

const current = (missionId?: string) =>
  and(
    eq(teamMembers.kind, "mission"),
    isNull(teamMembers.leftAt),
    ...(missionId ? [eq(teamMembers.missionId, missionId)] : []),
  );

// ── Reads ──────────────────────────────────────────────────────────────────────────────────

/** SQL true when the account in `userIdColumn` is a current member of the mission. */
export function memberOfMissionSql(userIdColumn: AnyColumn | SQL, missionId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM team_members tm WHERE tm.user_id = ${userIdColumn} AND tm.kind = 'mission' AND tm.mission_id = ${missionId}::uuid AND tm.left_at IS NULL)`;
}

/** The account's current mission ids, as `users.missions` would list them (text[]). */
export function missionIdsSql(userIdColumn: AnyColumn | SQL): SQL<string[]> {
  return sql<string[]>`team_members_mission_ids(${userIdColumn})`;
}

/**
 * `extras` of a relational query on `users` (`db.query.users.findFirst`): the account's current
 * mission ids as `missions`, the shape `users.missions` had.
 */
export const missionIdsExtra = () => ({
  missions: sql<string[]>`team_members_mission_ids(${sql.raw(`"users"."id"`)})`.as("missions"),
});

/** The account's current mission ids, in the order they joined. */
export async function missionIdsOf(handle: MembershipDb, userId: string): Promise<string[]> {
  const rows = await handle
    .select({ missionId: teamMembers.missionId })
    .from(teamMembers)
    .where(and(eq(teamMembers.userId, userId), current()))
    .orderBy(teamMembers.joinedAt, teamMembers.createdAt, teamMembers.id);
  return rows.map((r) => r.missionId).filter((x): x is string => !!x);
}

/** Current mission ids per account. Accounts with none are absent. */
export async function missionIdsByUser(handle: MembershipDb, userIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (userIds.length === 0) return out;
  const rows = await handle
    .select({ userId: teamMembers.userId, missionId: teamMembers.missionId })
    .from(teamMembers)
    .where(and(inArray(teamMembers.userId, [...userIds]), current()))
    .orderBy(teamMembers.joinedAt, teamMembers.createdAt, teamMembers.id);
  for (const r of rows) if (r.missionId) (out.get(r.userId) ?? out.set(r.userId, []).get(r.userId)!).push(r.missionId);
  return out;
}

export async function isMissionMember(handle: MembershipDb, userId: string, missionId: string): Promise<boolean> {
  const [row] = await handle
    .select({ id: teamMembers.id })
    .from(teamMembers)
    .where(and(eq(teamMembers.userId, userId), current(missionId)))
    .limit(1);
  return !!row;
}

/** The mission's current members' account ids. */
export async function memberIdsOf(handle: MembershipDb, missionId: string): Promise<string[]> {
  const rows = await handle.select({ userId: teamMembers.userId }).from(teamMembers).where(current(missionId));
  return rows.map((r) => r.userId);
}

/** Current member counts per mission (missions without members are absent). */
export async function memberCounts(handle: MembershipDb, missionIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (missionIds.length === 0) return out;
  const rows = await handle
    .select({ missionId: teamMembers.missionId, n: sql<number>`count(*)::int` })
    .from(teamMembers)
    .where(and(current(), inArray(teamMembers.missionId, [...missionIds])))
    .groupBy(teamMembers.missionId);
  for (const r of rows) if (r.missionId) out.set(r.missionId, Number(r.n));
  return out;
}

// ── Writes ─────────────────────────────────────────────────────────────────────────────────

export interface MembershipChange {
  /** False when nothing changed (already a member, or not one). */
  changed: boolean;
  /** The account's current missions before and after, as `users.missions` lists them. */
  before: string[];
  after: string[];
}

/** Makes the account a current member (no-op when it is one). */
export async function addMember(
  handle: MembershipDb,
  input: { userId: string; missionId: string; how: MemberHow; byId?: string | null; byName?: string | null; at?: Date },
): Promise<MembershipChange> {
  const before = await missionIdsOf(handle, input.userId);
  if (before.includes(input.missionId)) return { changed: false, before, after: before };
  await handle
    .insert(teamMembers)
    .values({
      kind: "mission",
      missionId: input.missionId,
      userId: input.userId,
      how: input.how,
      addedById: input.byId ?? null,
      addedByName: input.byName ?? null,
      ...(input.at ? { joinedAt: input.at } : {}),
    })
    .onConflictDoNothing();
  return { changed: true, before, after: [...before, input.missionId] };
}

/** Ends the account's current membership (no-op when it has none). The row stays, with left_at. */
export async function removeMember(
  handle: MembershipDb,
  input: { userId: string; missionId: string; byId?: string | null },
): Promise<MembershipChange> {
  const before = await missionIdsOf(handle, input.userId);
  if (!before.includes(input.missionId)) return { changed: false, before, after: before };
  const now = new Date();
  await handle
    .update(teamMembers)
    .set({ leftAt: now, leftById: input.byId ?? null, updatedAt: now })
    .where(and(eq(teamMembers.userId, input.userId), current(input.missionId)));
  return { changed: true, before, after: before.filter((m) => m !== input.missionId) };
}

/** Ends every current membership of the mission (a mission being deleted). Answers who left. */
export async function removeAllMembers(handle: MembershipDb, missionId: string, byId?: string | null): Promise<string[]> {
  const now = new Date();
  const rows = await handle
    .update(teamMembers)
    .set({ leftAt: now, leftById: byId ?? null, updatedAt: now })
    .where(current(missionId))
    .returning({ userId: teamMembers.userId });
  return rows.map((r) => r.userId);
}

/** Accounts on this server with this id (helper for routes that check before writing). */
export async function existingUserIds(handle: MembershipDb, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await handle.select({ id: users.id }).from(users).where(inArray(users.id, [...ids]));
  return rows.map((r) => r.id);
}

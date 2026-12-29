// lib/anesthesia/leadStanding.ts
// The facts the second round's rights are decided on
// (docs/features/anesthesia/round-2/contract.md; the rules are pure, in
// @firstline/shared/anesthesia leadRights.ts): which markers an account holds on a mission, BY
// NAME, whether it is a current member of that mission, and whether the mission is completed.
// Read on every request, with no cache, so a marker taken away, a membership that ended or a
// mission that was completed ends a right at once.
//
// Mission-keyed rows are read in the caller's demo space, as My cases reads them
// (lib/my-cases/scope.ts, whose loadScope this calls).
import { and, eq, sql } from "drizzle-orm";
import {
  ANESTHESIA_LEAD_MARKER,
  leadsMission,
  maySeeMissionAnesthesia,
  type MissionStanding,
  type RequestStanding,
} from "@firstline/shared/anesthesia";
import { isClinician } from "@firstline/shared/user";
import { missionRoles, missions, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { isMissionMember } from "@/lib/missions/membership";
import { MyCasesError } from "@/lib/my-cases/http";
import { canReadMission, loadScope, type DbOrTx, type MissionScope } from "@/lib/my-cases/scope";
import { personSpecialtyNames } from "@/lib/specialties/read";

/** The specialty a person holds to count as anesthesia staff (lib/specialties/builtin.ts). */
export const ANESTHESIA_SPECIALTY = "Anesthesia";

export type Caller = Pick<UserSession, "userId" | "isAdmin" | "demoSpace">;

/** The mission's context in the caller's space, or null for a mission that does not exist. */
export async function scopeOrNull(handle: DbOrTx, missionId: string | null, session: Pick<UserSession, "demoSpace">): Promise<MissionScope | null> {
  try {
    return await loadScope(handle, missionId, session);
  } catch (error) {
    if (error instanceof MyCasesError && error.code === "not_found") return null;
    throw error;
  }
}

/** One account's standing on the scope's mission. The markers are the stored names, never a count. */
export async function standingOf(
  handle: DbOrTx,
  scope: MissionScope,
  who: { userId: string; isAdmin: boolean },
): Promise<MissionStanding> {
  return {
    isAdmin: who.isAdmin,
    markers: scope.roles.filter((r) => r.userId === who.userId).map((r) => String(r.role)),
    isCurrentMember: scope.missionId === null ? true : await isMissionMember(handle, who.userId, scope.missionId),
    missionCompleted: scope.mission?.status === "completed",
  };
}

export interface SeenMission {
  scope: MissionScope;
  standing: MissionStanding;
}

/**
 * The mission as the caller may see it through the second round's routes, or null: for a
 * mission that does not exist, and for one the caller may not see. The two are answered alike.
 * My cases' own reading rule is asked as well, so a mission it hides is hidden here too.
 */
export async function seenMission(handle: DbOrTx, missionId: string | null, session: Caller): Promise<SeenMission | null> {
  const scope = await scopeOrNull(handle, missionId, session);
  if (!scope) return null;
  const standing = await standingOf(handle, scope, { userId: session.userId, isAdmin: session.isAdmin === true });
  if (!maySeeMissionAnesthesia(standing)) return null;
  if (!(await canReadMission(handle, scope, session))) return null;
  return { scope, standing };
}

/** An approved account of the caller's space as the request rules see it on this mission, or null. */
export async function requestStandingOf(
  handle: DbOrTx,
  scope: MissionScope,
  userId: string,
  session: Pick<UserSession, "demoSpace">,
): Promise<(RequestStanding & { name: string }) | null> {
  const [person] = await handle
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      accountType: users.accountType,
      specialties: personSpecialtyNames("users"),
      // Written out with its table names: inside a one-table select a column object is
      // written without its table, and a subquery would then read it as its own column.
      isAdmin: sql<boolean>`EXISTS (SELECT 1 FROM admins a WHERE a.user_id = users.id)`,
    })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.authorized, true), demoSpaceFilter(users.demoSpace, session)))
    .limit(1);
  if (!person) return null;
  const standing = await standingOf(handle, scope, { userId, isAdmin: person.isAdmin === true });
  return {
    ...standing,
    userId,
    isClinician: isClinician(person.accountType),
    holdsAnesthesia: (person.specialties ?? []).includes(ANESTHESIA_SPECIALTY),
    name: [person.firstName, person.lastName].filter(Boolean).join(" ").trim() || person.email || "Someone",
  };
}

/**
 * The missions this account leads today, in its own space: the named marker, a current
 * membership, a mission that is not completed. Oldest marker first. The organization's own list
 * (an organization without missions) counts when the account is marked for it.
 */
export async function ledMissions(handle: DbOrTx, session: Caller): Promise<{ missionId: string | null; scopeKey: string }[]> {
  const rows = await handle
    .select({
      missionId: missionRoles.missionId,
      scopeKey: missionRoles.scopeKey,
      status: missions.status,
    })
    .from(missionRoles)
    .leftJoin(missions, eq(missions.id, missionRoles.missionId))
    .where(
      and(
        eq(missionRoles.userId, session.userId),
        eq(missionRoles.role, ANESTHESIA_LEAD_MARKER),
        demoSpaceFilter(missionRoles.demoSpace, session),
      ),
    )
    .orderBy(missionRoles.createdAt);
  const led: { missionId: string | null; scopeKey: string }[] = [];
  for (const r of rows) {
    const isCurrentMember = r.missionId === null ? true : await isMissionMember(handle, session.userId, r.missionId);
    if (leadsMission({ markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember, missionCompleted: r.status === "completed" })) {
      led.push({ missionId: r.missionId, scopeKey: r.scopeKey });
    }
  }
  return led;
}

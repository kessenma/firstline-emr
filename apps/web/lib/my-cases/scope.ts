// lib/my-cases/scope.ts
// A mission's case-list context: its settings (or the defaults), planner and anesthesia-lead
// markers, local staff, and the caller as the planning rule sees them (contract: Settings, Who
// may do what). Mission-keyed rows are read and written in the caller's demo space only.
import { and, asc, eq, sql } from "drizzle-orm";
import {
  DEFAULT_CASE_SETTINGS,
  assistantRulesOf,
  isPlanningMissionRole,
  specialtyMinutesOf,
  scopeKeyOf,
  type CaseActor,
  type CaseSettings,
  type LocalStaffRow,
  type MissionRoleRow,
} from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { db as appDb } from "@/db";
import { missionCaseSettings, missionLocalStaff, missionRoles, missions, users } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { isMissionMember } from "@/lib/missions/membership";
import { notFound } from "./http";

type AppDb = typeof appDb;
export type MyCasesTx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
export type DbOrTx = AppDb | MyCasesTx;

export interface MissionScope {
  missionId: string | null;
  scopeKey: string;
  missionName: string;
  mission: typeof missions.$inferSelect | null;
  settings: CaseSettings;
  timeZoneSet: boolean;
  settingsId: string | null;
  roles: MissionRoleRow[];
  localStaff: LocalStaffRow[];
  hasPlanner: boolean;
  /** The caller's demo space (null off a demo). Every mission-keyed write stores it. */
  space: string | null;
}

export const iso = (d: Date | string | null | undefined): string | null =>
  d == null ? null : typeof d === "string" ? d : d.toISOString();

export function settingsOf(row: typeof missionCaseSettings.$inferSelect | undefined): CaseSettings {
  if (!row) return { ...DEFAULT_CASE_SETTINGS, rooms: [], assistantRules: assistantRulesOf(null), specialtyMinutes: {} };
  return {
    style: row.style,
    itinerary: row.itinerary,
    dayArrangedBy: row.dayArrangedBy,
    anesthesiaSource: row.anesthesiaSource,
    timeZone: row.timeZone,
    rooms: Array.isArray(row.rooms) ? row.rooms : [],
    reminderTime: row.reminderTime,
    reminderPush: row.reminderPush,
    // Round 2 (contract: Round 2, Settings).
    dayStart: row.dayStart,
    dayEnd: row.dayEnd,
    assistantRules: assistantRulesOf(row.assistantRules),
    peopleMode: row.peopleMode,
    packing: row.packing,
    fillTargetPercent: row.fillTargetPercent,
    useClearingPlan: row.useClearingPlan,
    specialtyMinutes: specialtyMinutesOf(row.specialtyMinutes),
  };
}

/** The mission (404 when it doesn't exist) and its case-list context, in the caller's space. */
export async function loadScope(
  handle: DbOrTx,
  missionId: string | null,
  session: Pick<UserSession, "demoSpace">,
): Promise<MissionScope> {
  let mission: typeof missions.$inferSelect | null = null;
  if (missionId) {
    const [m] = await handle.select().from(missions).where(eq(missions.id, missionId)).limit(1);
    if (!m) throw notFound("Mission Not Found");
    mission = m;
  }
  const scopeKey = scopeKeyOf(missionId);
  const space = session.demoSpace ?? null;
  const [settingsRow] = await handle
    .select()
    .from(missionCaseSettings)
    .where(and(eq(missionCaseSettings.scopeKey, scopeKey), demoSpaceFilter(missionCaseSettings.demoSpace, session)))
    .limit(1);
  const roleRows = await handle
    .select({
      id: missionRoles.id,
      missionId: missionRoles.missionId,
      userId: missionRoles.userId,
      role: missionRoles.role,
      createdAt: missionRoles.createdAt,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(missionRoles)
    .innerJoin(users, eq(users.id, missionRoles.userId))
    .where(and(eq(missionRoles.scopeKey, scopeKey), demoSpaceFilter(missionRoles.demoSpace, session)))
    .orderBy(asc(missionRoles.createdAt));
  const staffRows = await handle
    .select()
    .from(missionLocalStaff)
    .where(and(eq(missionLocalStaff.scopeKey, scopeKey), demoSpaceFilter(missionLocalStaff.demoSpace, session)))
    .orderBy(asc(sql`lower(${missionLocalStaff.name})`));
  const roles: MissionRoleRow[] = roleRows.map((r) => ({
    id: r.id,
    missionId: r.missionId,
    userId: r.userId,
    userName: [r.firstName, r.lastName].filter(Boolean).join(" "),
    role: r.role,
    createdAt: iso(r.createdAt)!,
  }));
  return {
    missionId,
    scopeKey,
    missionName: mission?.name ?? "Organization",
    mission,
    settings: settingsOf(settingsRow),
    timeZoneSet: !!settingsRow?.timeZone,
    settingsId: settingsRow?.id ?? null,
    roles,
    localStaff: staffRows.map((s) => ({
      id: s.id,
      missionId: s.missionId,
      name: s.name,
      role: s.role,
      active: s.active,
    })),
    hasPlanner: roles.some((r) => r.role === "planner"),
    space,
  };
}

export interface CaseOnContext {
  onCase: boolean;
  onCaseRoles: CaseActor["onCaseRoles"];
  sentCall?: boolean;
}

/** The caller as the planning rule sees them on this mission (and case, when given). */
export function actorOf(session: UserSession, scope: MissionScope, onCase: CaseOnContext = { onCase: false, onCaseRoles: [] }): CaseActor {
  const mine = scope.roles.filter((r) => r.userId === session.userId);
  return {
    userId: session.userId,
    isAdmin: session.isAdmin === true,
    isClinician: isClinician(session.accountType),
    isPlanner: mine.some((r) => r.role === "planner"),
    isAnesthesiaLead: mine.some((r) => r.role === "anesthesia_lead"),
    onCase: onCase.onCase,
    onCaseRoles: onCase.onCaseRoles,
    sentCall: onCase.sentCall,
  };
}

/** The mission's planners (user ids), for notices. */
export const plannersOf = (scope: MissionScope) =>
  [...new Set(scope.roles.filter((r) => r.role === "planner").map((r) => r.userId))];

/**
 * Who may read a mission's case list (Q24; contract: Round 2, Who reads a mission's list): its
 * current members (team_members), its planners and anesthesia leads, and admins. The
 * organization's own list (no mission) is open to every approved account, as on phones.
 * A marker counts here only when it is one that plans (PLANNING_MISSION_ROLES).
 */
export async function canReadMission(
  handle: DbOrTx,
  scope: MissionScope,
  session: Pick<UserSession, "userId" | "isAdmin">,
): Promise<boolean> {
  if (scope.missionId === null || session.isAdmin === true) return true;
  if (scope.roles.some((r) => r.userId === session.userId && isPlanningMissionRole(r.role))) return true;
  return isMissionMember(handle, session.userId, scope.missionId);
}

/**
 * loadScope for a read route: someone who may not read the mission gets the same 404 as for a
 * mission that doesn't exist.
 */
export async function loadReadableScope(
  handle: DbOrTx,
  missionId: string | null,
  session: Pick<UserSession, "userId" | "isAdmin" | "demoSpace">,
): Promise<MissionScope> {
  const scope = await loadScope(handle, missionId, session);
  if (!(await canReadMission(handle, scope, session))) throw notFound("Mission Not Found");
  return scope;
}

/**
 * Who may change a mission's list (Q24, S2c; contract: Round 2, Who reads and changes a
 * mission's list): the same people who may read it. The planning rule (`decide`) then says what
 * each of them may do.
 */
export const canWriteMission = canReadMission;

/** The unknown-mission 404 for someone who may not change this mission's list. */
export async function assertCanWrite(
  handle: DbOrTx,
  scope: MissionScope,
  session: Pick<UserSession, "userId" | "isAdmin">,
): Promise<void> {
  if (!(await canWriteMission(handle, scope, session))) throw notFound("Mission Not Found");
}

/** loadScope for a write: the unknown-mission 404 for someone who may not change the list. */
export async function loadWritableScope(
  handle: DbOrTx,
  missionId: string | null,
  session: Pick<UserSession, "userId" | "isAdmin" | "demoSpace">,
): Promise<MissionScope> {
  const scope = await loadScope(handle, missionId, session);
  await assertCanWrite(handle, scope, session);
  return scope;
}

/**
 * Q43 (contract: Round 2, Date of birth and weight): who sees a patient's date of birth and
 * weight in a list. Admins everywhere, planners on their own missions (and the organization's
 * list when they plan it). Read once per request.
 */
export async function privateViewer(
  handle: DbOrTx,
  session: Pick<UserSession, "userId" | "isAdmin" | "demoSpace">,
): Promise<(missionId: string | null) => boolean> {
  if (session.isAdmin === true) return () => true;
  const rows = await handle
    .select({ scopeKey: missionRoles.scopeKey })
    .from(missionRoles)
    .where(
      and(
        eq(missionRoles.userId, session.userId),
        eq(missionRoles.role, "planner"),
        demoSpaceFilter(missionRoles.demoSpace, session),
      ),
    );
  const keys = new Set(rows.map((r) => r.scopeKey));
  return (missionId) => keys.has(scopeKeyOf(missionId));
}

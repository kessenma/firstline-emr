// lib/my-cases/settings.ts
// Settings, planner and anesthesia-lead markers, local staff, and copying a mission's settings
// to another (contract: Settings, roles, local staff, copy; D2, D5, D11, D13). Every row is
// read and written in the caller's demo space.
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  decide,
  mergeCaseSettings,
  MY_CASES_LIMITS,
  type CaseSettings,
  type CaseSettingsInput,
  type CaseSettingsResponse,
  type CopySettingsPreview,
  type LocalStaffInput,
  type MissionRoleInput,
  membersOnlyRefusal,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import {
  caseAssignments,
  missionCaseSettings,
  missionLocalStaff,
  missionRoles,
  patients,
  portalMissionSettings,
  surgicalCases,
  users,
} from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoAccountFilter, demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { copyDrugSheet } from "@/lib/anesthesia/drugSheet";
import { copyMissionAnesthesiaSettings } from "@/lib/anesthesia/missionSettings";
import { isMissionMember } from "@/lib/missions/membership";
import { MyCasesError, invalid, notFound, sessionName } from "./http";
import { actorOf, loadScope, loadWritableScope, type DbOrTx, type MissionScope, type MyCasesTx } from "./scope";
import { afterCareTeamAdds, addCareTeamPlace, type CareTeamAdd } from "./careTeam";
import { noticeText, sendCaseNotice } from "./notices";
import { initialsOf } from "@firstline/shared/my-cases";

export function settingsResponse(scope: MissionScope, session: UserSession): CaseSettingsResponse {
  const me = actorOf(session, scope);
  return {
    missionId: scope.missionId,
    settings: scope.settings,
    timeZoneSet: scope.timeZoneSet,
    roles: scope.roles,
    localStaff: scope.localStaff,
    hasPlanner: scope.hasPlanner,
    mine: { isPlanner: me.isPlanner, isAnesthesiaLead: me.isAnesthesiaLead },
  };
}

function allow(action: Parameters<typeof decide>[0], session: UserSession, scope: MissionScope) {
  const d = decide(action, actorOf(session, scope), { settings: scope.settings, hasPlanner: scope.hasPlanner });
  if (!d.allowed) throw new MyCasesError(d.code, d.reason);
}

/** The settings row for the scope, made with the defaults when there is none yet. */
async function upsertSettings(
  tx: MyCasesTx,
  scope: MissionScope,
  values: Partial<CaseSettings>,
  userId: string,
): Promise<void> {
  const now = new Date();
  if (scope.settingsId) {
    await tx
      .update(missionCaseSettings)
      .set({ ...values, updatedById: userId, updatedAt: now })
      .where(eq(missionCaseSettings.id, scope.settingsId));
  } else {
    await tx.insert(missionCaseSettings).values({
      missionId: scope.missionId,
      scopeKey: scope.scopeKey,
      demoSpace: scope.space,
      ...values,
      updatedById: userId,
      updatedAt: now,
    });
  }
}

export async function getSettings(missionId: string | null, session: UserSession): Promise<CaseSettingsResponse> {
  return settingsResponse(await loadScope(db, missionId, session), session);
}

export async function putSettings(input: CaseSettingsInput, session: UserSession): Promise<CaseSettingsResponse> {
  const { missionId } = input;
  const adds: (CareTeamAdd | null)[] = [];
  const turned: { caseId: string; userId: string | null }[] = [];
  const scope = await db.transaction(async (tx) => {
    const before = await loadWritableScope(tx, missionId, session);
    allow("edit_settings", session, before);
    // Round 2: the body's fields over the stored ones (partial assistant rules merge).
    const merged = mergeCaseSettings(before.settings, input);
    if (merged.dayStart >= merged.dayEnd) throw new MyCasesError("invalid", "The day must start before it ends.", ["dayStart must be before dayEnd"]);
    const values: Partial<CaseSettings> = {};
    for (const k of Object.keys(input) as (keyof CaseSettingsInput)[]) {
      if (k !== "missionId") (values as Record<string, unknown>)[k] = merged[k as keyof CaseSettings];
    }
    await upsertSettings(tx, before, values, session.userId);
    // A style change to Pick your own turns every asked row of the mission into a live one.
    if (values.style === "pick_own" && before.settings.style !== "pick_own") {
      const now = new Date();
      const asked = await tx
        .update(caseAssignments)
        .set({ state: "on", publishedAt: now, updatedAt: now })
        .where(
          and(
            eq(caseAssignments.scopeKey, before.scopeKey),
            eq(caseAssignments.state, "asked"),
            isNull(caseAssignments.removedAt),
            demoSpaceFilter(caseAssignments.demoSpace, session),
          ),
        )
        .returning();
      for (const a of asked) {
        if (a.userId) adds.push(await addCareTeamPlace(tx, a.patientId, a.userId, a.role, session.userId));
        turned.push({ caseId: a.caseId, userId: a.userId });
      }
      if (asked.length) await markPlanChanged(tx, asked.map((a) => a.caseId), sessionName(session), now);
    }
    return loadScope(tx, missionId, session);
  });
  await afterCareTeamAdds(adds);
  await tellTurnedOn(turned, scope.missionId, session);
  return settingsResponse(scope, session);
}

/** The asks a change to Pick your own made live: told as a live put-on. */
async function tellTurnedOn(turned: { caseId: string; userId: string | null }[], missionId: string | null, session: UserSession) {
  const withAccount = turned.filter((t) => t.userId);
  if (withAccount.length === 0) return;
  const rows = await db
    .select({ id: surgicalCases.id, operation: surgicalCases.operation, plannedOn: surgicalCases.plannedOn, room: surgicalCases.room, patientId: patients.id, firstName: patients.firstName, lastName: patients.lastName })
    .from(surgicalCases)
    .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
    .where(inArray(surgicalCases.id, [...new Set(withAccount.map((t) => t.caseId))]));
  const name = sessionName(session);
  for (const t of withAccount) {
    const c = rows.find((r) => r.id === t.caseId);
    if (!c) continue;
    await sendCaseNotice({
      kind: "put_on",
      to: [t.userId],
      actorId: session.userId,
      message: noticeText.putOn(name, c.plannedOn, c.room, c.operation, initialsOf(c.firstName, c.lastName)),
      missionId,
      day: c.plannedOn,
      patientId: c.patientId,
    });
  }
}

export async function markPlanChanged(tx: DbOrTx, caseIds: string[], byName: string, at = new Date()) {
  if (caseIds.length === 0) return;
  await tx
    .update(surgicalCases)
    .set({ planChangedAt: at, planChangedByName: byName, updatedAt: at })
    .where(inArray(surgicalCases.id, [...new Set(caseIds)]));
}

export async function setRole(input: MissionRoleInput, session: UserSession): Promise<CaseSettingsResponse> {
  const scope = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    allow("edit_roles", session, scope);
    const [person] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.authorized, true), demoAccountFilter(session)))
      .limit(1);
    if (!person) throw notFound("Account Not Found");
    // A surgical lead is one of the mission's own members. Planners and anesthesia leads keep
    // their rule (any approved account). Taking a marker away is never refused here.
    if (input.on && input.role === "surgical_lead") {
      const member = scope.missionId !== null && (await isMissionMember(tx, input.userId, scope.missionId));
      if (!member) throw new MyCasesError("invalid", membersOnlyRefusal(input.role), ["userId must be a member of the mission"]);
    }
    const where = and(
      eq(missionRoles.scopeKey, scope.scopeKey),
      eq(missionRoles.userId, input.userId),
      eq(missionRoles.role, input.role),
      demoSpaceFilter(missionRoles.demoSpace, session),
    );
    if (input.on) {
      const [existing] = await tx.select({ id: missionRoles.id }).from(missionRoles).where(where).limit(1);
      if (!existing) {
        await tx.insert(missionRoles).values({
          missionId: scope.missionId,
          scopeKey: scope.scopeKey,
          userId: input.userId,
          role: input.role,
          addedById: session.userId,
          demoSpace: scope.space,
        });
      }
    } else {
      await tx.delete(missionRoles).where(where);
    }
    return loadScope(tx, input.missionId, session);
  });
  return settingsResponse(scope, session);
}

export function validateRoleInput(body: unknown): MissionRoleInput {
  const o = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const details: string[] = [];
  const missionId = o.missionId == null || o.missionId === "" || o.missionId === "org" ? null : o.missionId;
  const uuid = /^[0-9a-f-]{36}$/i;
  if (missionId !== null && (typeof missionId !== "string" || !uuid.test(missionId))) details.push("missionId must be a mission id, or null");
  if (typeof o.userId !== "string" || !uuid.test(o.userId)) details.push("userId must be an account id");
  if (o.role !== "planner" && o.role !== "anesthesia_lead" && o.role !== "surgical_lead") details.push("role must be planner, anesthesia_lead or surgical_lead");
  if (typeof o.on !== "boolean") details.push("on must be true or false");
  if (details.length) throw invalid(details);
  return { missionId: missionId as string | null, userId: o.userId as string, role: o.role as MissionRoleInput["role"], on: o.on as boolean };
}

export function validateLocalStaffInput(body: unknown): LocalStaffInput {
  const o = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const details: string[] = [];
  const uuid = /^[0-9a-f-]{36}$/i;
  const missionId = o.missionId == null || o.missionId === "" || o.missionId === "org" ? null : o.missionId;
  if (missionId !== null && (typeof missionId !== "string" || !uuid.test(missionId))) details.push("missionId must be a mission id, or null");
  if (o.id !== undefined && (typeof o.id !== "string" || !uuid.test(o.id))) details.push("id must be an id");
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (!name || name.length > MY_CASES_LIMITS.nameLength) details.push(`name is needed, up to ${MY_CASES_LIMITS.nameLength} characters`);
  const role = o.role == null ? null : typeof o.role === "string" ? o.role.trim() || null : undefined;
  if (role === undefined || (role && role.length > 64)) details.push("role must be text up to 64 characters");
  if (o.active !== undefined && typeof o.active !== "boolean") details.push("active must be true or false");
  if (details.length) throw invalid(details);
  return {
    missionId: missionId as string | null,
    ...(o.id ? { id: o.id as string } : {}),
    name,
    role: role ?? null,
    ...(typeof o.active === "boolean" ? { active: o.active } : {}),
  };
}

export async function saveLocalStaff(input: LocalStaffInput, session: UserSession): Promise<CaseSettingsResponse> {
  const scope = await db.transaction(async (tx) => {
    const scope = await loadWritableScope(tx, input.missionId, session);
    allow("edit_local_staff", session, scope);
    const now = new Date();
    if (input.id) {
      const [row] = await tx
        .update(missionLocalStaff)
        .set({
          name: input.name,
          role: input.role ?? null,
          ...(input.active !== undefined ? { active: input.active } : {}),
          updatedAt: now,
        })
        .where(
          and(
            eq(missionLocalStaff.id, input.id),
            eq(missionLocalStaff.scopeKey, scope.scopeKey),
            demoSpaceFilter(missionLocalStaff.demoSpace, session),
          ),
        )
        .returning({ id: missionLocalStaff.id });
      if (!row) throw notFound("Local staff Not Found");
    } else {
      await tx.insert(missionLocalStaff).values({
        missionId: scope.missionId,
        scopeKey: scope.scopeKey,
        name: input.name,
        role: input.role ?? null,
        active: input.active ?? true,
        createdById: session.userId,
        demoSpace: scope.space,
      });
    }
    return loadScope(tx, input.missionId, session);
  });
  return settingsResponse(scope, session);
}

const COPIED_FIELDS: (keyof CaseSettings)[] = [
  "style",
  "itinerary",
  "dayArrangedBy",
  "anesthesiaSource",
  "timeZone",
  "rooms",
  "reminderTime",
  "reminderPush",
  // Round 2: the day's hours and the scheduling assistant.
  "dayStart",
  "dayEnd",
  "assistantRules",
  "peopleMode",
  "packing",
  "fillTargetPercent",
  "useClearingPlan",
  "specialtyMinutes",
];

const portalOf = (row: typeof portalMissionSettings.$inferSelect | undefined) =>
  row
    ? { mode: row.mode, idleMinutes: row.idleMinutes, maxHours: row.maxHours, noticeChoice: row.noticeChoice, noticeBasedOn: row.noticeBasedOn }
    : null;

async function copyScopes(handle: DbOrTx, fromMissionId: string, toMissionId: string, session: UserSession) {
  if (fromMissionId === toMissionId) throw invalid(["fromMissionId and toMissionId must differ"]);
  const from = await loadScope(handle, fromMissionId, session);
  const to = await loadScope(handle, toMissionId, session);
  allow("edit_settings", session, to);
  return { from, to };
}

export async function copyPreview(fromMissionId: string, toMissionId: string, session: UserSession): Promise<CopySettingsPreview> {
  const { from, to } = await copyScopes(db, fromMissionId, toMissionId, session);
  const changes = COPIED_FIELDS.filter((f) => JSON.stringify(from.settings[f]) !== JSON.stringify(to.settings[f])).map((f) => ({
    field: f,
    from: to.settings[f],
    to: from.settings[f],
  }));
  const active = from.localStaff.filter((s) => s.active);
  // Portal settings have no demo space: a visitor's copy leaves them out.
  let portal: CopySettingsPreview["portal"] = null;
  if (!session.demoSpace) {
    const [pf] = await db.select().from(portalMissionSettings).where(eq(portalMissionSettings.missionId, fromMissionId)).limit(1);
    const [pt] = await db.select().from(portalMissionSettings).where(eq(portalMissionSettings.missionId, toMissionId)).limit(1);
    const f = portalOf(pf);
    if (f) portal = { from: f, to: portalOf(pt) };
  }
  return {
    changes,
    localStaff: { count: active.length, names: active.map((s) => s.name) },
    portal,
    lastTime: {
      planners: from.roles.filter((r) => r.role === "planner").map((r) => r.userName),
      anesthesiaLeads: from.roles.filter((r) => r.role === "anesthesia_lead").map((r) => r.userName),
      surgicalLeads: from.roles.filter((r) => r.role === "surgical_lead").map((r) => r.userName),
    },
  };
}

export async function copyApply(
  input: { fromMissionId: string; toMissionId: string; includeLocalStaff: boolean },
  session: UserSession,
): Promise<CaseSettingsResponse> {
  let copiedStaff = 0;
  let copiedPortal = false;
  const scope = await db.transaction(async (tx) => {
    const { from, to } = await copyScopes(tx, input.fromMissionId, input.toMissionId, session);
    const values: Partial<CaseSettings> = {};
    for (const f of COPIED_FIELDS) (values as Record<string, unknown>)[f] = from.settings[f];
    await upsertSettings(tx, to, values, session.userId);
    // The mission's Anesthesia settings go with the rest (anesthesia round 2, D17).
    await copyMissionAnesthesiaSettings(tx, input.fromMissionId, input.toMissionId, session, sessionName(session));
    // So do the rows of its drugs sheet: what is needed is kept, what is on site is not known (drugs plan, D1).
    await copyDrugSheet(tx, input.fromMissionId, input.toMissionId, session, sessionName(session));
    if (input.includeLocalStaff) {
      const have = new Set(to.localStaff.map((s) => s.name.toLowerCase()));
      const fresh = from.localStaff.filter((s) => s.active && !have.has(s.name.toLowerCase()));
      if (fresh.length) {
        await tx.insert(missionLocalStaff).values(
          fresh.map((s) => ({
            missionId: to.missionId,
            scopeKey: to.scopeKey,
            name: s.name,
            role: s.role,
            active: true,
            createdById: session.userId,
            demoSpace: to.space,
          })),
        );
      }
      copiedStaff = fresh.length;
    }
    if (!session.demoSpace) {
      const [pf] = await tx.select().from(portalMissionSettings).where(eq(portalMissionSettings.missionId, input.fromMissionId)).limit(1);
      if (pf) {
        const v = { mode: pf.mode, idleMinutes: pf.idleMinutes, maxHours: pf.maxHours, noticeChoice: pf.noticeChoice, noticeBasedOn: pf.noticeBasedOn, updatedBy: session.userId, updatedAt: new Date() };
        await tx
          .insert(portalMissionSettings)
          .values({ missionId: input.toMissionId, ...v })
          .onConflictDoUpdate({ target: portalMissionSettings.missionId, set: v });
        copiedPortal = true;
      }
    }
    return loadScope(tx, input.toMissionId, session);
  });
  return { ...settingsResponse(scope, session), copied: { settings: true, localStaff: copiedStaff, portal: copiedPortal } };
}

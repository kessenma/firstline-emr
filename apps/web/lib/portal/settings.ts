// apps/web/lib/portal/settings.ts
//
// Reads and saves the portal settings: the organization's (`portal_settings`, one row 'org')
// and each mission's (`portal_mission_settings`), docs/features/patient-portal/phases/4-settings-
// and-channel.md. No settings row means Telegram (D19): reads answer the defaults, saves upsert.
//
// A save that takes patients out of the portal ends their portal sign-ins (`mode_changed`) and
// skips their pending doorbells in the same transaction (D26). Rules: lib/portal/settingsRules.ts.

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { missions } from "@/db/schema/missions";
import { patients } from "@/db/schema/patients";
import {
  portalMissionSettings,
  portalNoticeTexts,
  portalPatientState,
  portalSessions,
  portalSettings,
} from "@/db/schema/patientPortal";
import {
  SESSION_BOUNDS,
  toNoticeBoilerplate,
  toNoticeTextChoice,
  toPortalMode,
  type ChannelChoice,
  type PortalMissionSettings,
  type PortalMode,
  type PortalOrgSettings,
} from "@firstline/shared/patient-portal";
import { leftPortal } from "@/lib/portal/notices/queue";
import {
  leavingPortal,
  type MissionSettingsPatch,
  type OrgSettingsPatch,
  type ScopePatient,
} from "./settingsRules";

export * from "./settingsRules";

type AppDb = typeof db;
type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

/** The organization's settings before anyone saved them (the migration writes the same row). */
export const DEFAULT_ORG_SETTINGS: PortalOrgSettings = {
  defaultMode: "telegram",
  idleMinutes: SESSION_BOUNDS.idleMin.default,
  maxHours: SESSION_BOUNDS.maxHours.default,
  noticeChoice: "plain",
  noticeBasedOn: null,
  updatedAt: null,
};

/** What a save did besides storing the settings. */
export interface SaveOutcome {
  /** Portal sign-ins ended because their patients left the portal. */
  endedSessions: number;
  /** Waiting doorbells and invites skipped because their patients left the portal. */
  skippedDoorbells: number;
  /** "Telegram again" notices queued, one per patient who left the portal (Phase 6). */
  modeChangedNotices: number;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function orgFromRow(row: typeof portalSettings.$inferSelect | undefined): PortalOrgSettings {
  if (!row) return { ...DEFAULT_ORG_SETTINGS };
  return {
    defaultMode: toPortalMode(row.defaultMode),
    idleMinutes: row.idleMinutes,
    maxHours: row.maxHours,
    noticeChoice: toNoticeTextChoice(row.noticeChoice),
    noticeBasedOn: toNoticeBoilerplate(row.noticeBasedOn),
    updatedAt: iso(row.updatedAt),
  };
}

function missionFromRow(
  missionId: string,
  row: typeof portalMissionSettings.$inferSelect | undefined,
): PortalMissionSettings {
  return {
    missionId,
    mode: toPortalMode(row?.mode),
    idleMinutes: row?.idleMinutes ?? null,
    maxHours: row?.maxHours ?? null,
    noticeChoice: row?.noticeChoice ? toNoticeTextChoice(row.noticeChoice) : null,
    noticeBasedOn: toNoticeBoilerplate(row?.noticeBasedOn),
    updatedAt: iso(row?.updatedAt),
  };
}

export async function readOrgSettings(): Promise<PortalOrgSettings> {
  const [row] = await db.select().from(portalSettings).where(eq(portalSettings.id, "org")).limit(1);
  return orgFromRow(row);
}

/** A mission's settings for the admin card, or null when there is no such mission. */
export async function readMissionSettings(missionId: string): Promise<
  | (PortalMissionSettings & {
      /** The mission's country, for the country-rules note. */
      country: string | null;
      /** Patients of the mission with a Telegram chat (who an invite would reach). */
      linkedPatients: number;
    })
  | null
> {
  const [mission] = await db
    .select({ id: missions.id, country: missions.country })
    .from(missions)
    .where(eq(missions.id, missionId))
    .limit(1);
  if (!mission) return null;
  const [row] = await db
    .select()
    .from(portalMissionSettings)
    .where(eq(portalMissionSettings.missionId, missionId))
    .limit(1);
  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(patients)
    .where(and(eq(patients.missionId, missionId), sql`coalesce(btrim(${patients.telegramChatId}), '') <> ''`));
  return { ...missionFromRow(missionId, row), country: mission.country ?? null, linkedPatients: count?.n ?? 0 };
}

/** Patients of one mission (or, with null, those without one) who have a Telegram chat. */
async function scopePatients(tx: Tx, missionId: string | null): Promise<ScopePatient[]> {
  const rows = await tx
    .select({ id: patients.id, choice: portalPatientState.channelChoice })
    .from(patients)
    .leftJoin(portalPatientState, eq(portalPatientState.patientId, patients.id))
    .where(
      and(
        missionId === null ? isNull(patients.missionId) : eq(patients.missionId, missionId),
        sql`coalesce(btrim(${patients.telegramChatId}), '') <> ''`,
      ),
    );
  return rows.map((r) => ({
    id: r.id,
    choice: r.choice === "portal" || r.choice === "telegram" ? (r.choice as ChannelChoice) : null,
  }));
}

const CHUNK = 1000;

/** Ends the live portal sign-ins of these patients (`mode_changed`). Returns how many ended. */
async function endSessions(tx: Tx, patientIds: string[]): Promise<number> {
  let ended = 0;
  for (let i = 0; i < patientIds.length; i += CHUNK) {
    const ids = patientIds.slice(i, i + CHUNK);
    const rows = await tx
      .update(portalSessions)
      .set({ endedAt: new Date(), endReason: "mode_changed" })
      .where(and(inArray(portalSessions.patientId, ids), isNull(portalSessions.endedAt)))
      .returning({ id: portalSessions.id });
    ended += rows.length;
  }
  return ended;
}

async function applyModeChange(
  tx: Tx,
  missionId: string | null,
  oldMode: PortalMode,
  newMode: PortalMode,
): Promise<SaveOutcome> {
  if (oldMode === newMode) return { endedSessions: 0, skippedDoorbells: 0, modeChangedNotices: 0 };
  const plan = leavingPortal(oldMode, newMode, await scopePatients(tx, missionId));
  const endedSessions = plan.endSessions.length > 0 ? await endSessions(tx, plan.endSessions) : 0;
  const left =
    plan.skipDoorbells.length > 0 ? await leftPortal(plan.skipDoorbells, tx) : { skipped: 0, modeChanged: 0 };
  return { endedSessions, skippedDoorbells: left.skipped, modeChangedNotices: left.modeChanged };
}

/** Saves the organization's settings. A changed default mode applies to patients without a mission. */
export async function saveOrgSettings(
  patch: OrgSettingsPatch,
  userId: string | null,
): Promise<{ settings: PortalOrgSettings; outcome: SaveOutcome }> {
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(portalSettings)
      .where(eq(portalSettings.id, "org"))
      .for("update");
    const old = orgFromRow(before);
    const next = {
      defaultMode: patch.defaultMode ?? old.defaultMode,
      idleMinutes: patch.idleMinutes ?? old.idleMinutes,
      maxHours: patch.maxHours ?? old.maxHours,
      noticeChoice: patch.noticeChoice ?? old.noticeChoice,
      noticeBasedOn: patch.noticeBasedOn !== undefined ? patch.noticeBasedOn : old.noticeBasedOn,
      updatedBy: userId,
      updatedAt: new Date(),
    };
    const [row] = await tx
      .insert(portalSettings)
      .values({ id: "org", ...next })
      .onConflictDoUpdate({ target: portalSettings.id, set: next })
      .returning();
    const outcome = await applyModeChange(tx, null, old.defaultMode, next.defaultMode);
    return { settings: orgFromRow(row), outcome };
  });
}

/** Saves one mission's settings. Null when there is no such mission. */
export async function saveMissionSettings(
  missionId: string,
  patch: MissionSettingsPatch,
  userId: string | null,
): Promise<{ settings: PortalMissionSettings; outcome: SaveOutcome } | null> {
  return db.transaction(async (tx) => {
    const [mission] = await tx
      .select({ id: missions.id })
      .from(missions)
      .where(eq(missions.id, missionId))
      .for("update");
    if (!mission) return null;
    const [before] = await tx
      .select()
      .from(portalMissionSettings)
      .where(eq(portalMissionSettings.missionId, missionId))
      .limit(1);
    const old = missionFromRow(missionId, before);
    const next = {
      mode: patch.mode ?? old.mode,
      idleMinutes: patch.idleMinutes !== undefined ? patch.idleMinutes : old.idleMinutes,
      maxHours: patch.maxHours !== undefined ? patch.maxHours : old.maxHours,
      noticeChoice: patch.noticeChoice !== undefined ? patch.noticeChoice : old.noticeChoice,
      noticeBasedOn: patch.noticeBasedOn !== undefined ? patch.noticeBasedOn : old.noticeBasedOn,
      updatedBy: userId,
      updatedAt: new Date(),
    };
    const [row] = await tx
      .insert(portalMissionSettings)
      .values({ missionId, ...next })
      .onConflictDoUpdate({ target: portalMissionSettings.missionId, set: next })
      .returning();
    const outcome = await applyModeChange(tx, missionId, old.mode, next.mode);
    return { settings: missionFromRow(missionId, row), outcome };
  });
}

/**
 * Before a mission is deleted (app/api/admin/POST/delete-mission): its own notice texts go
 * (they have no foreign key), and its patients, who then follow the organization default, leave
 * the portal if that default doesn't use it. Its settings row goes with the mission (cascade).
 */
export async function forgetMissionPortal(missionId: string): Promise<SaveOutcome> {
  return db.transaction(async (tx) => {
    await tx.delete(portalNoticeTexts).where(eq(portalNoticeTexts.scopeKey, missionId));
    const [row] = await tx
      .select({ mode: portalMissionSettings.mode })
      .from(portalMissionSettings)
      .where(eq(portalMissionSettings.missionId, missionId))
      .limit(1);
    const [org] = await tx.select().from(portalSettings).where(eq(portalSettings.id, "org")).limit(1);
    return applyModeChange(tx, missionId, toPortalMode(row?.mode), orgFromRow(org).defaultMode);
  });
}

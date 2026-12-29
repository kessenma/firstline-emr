// lib/anesthesia/missionSettings.ts
// A mission's Anesthesia settings (docs/features/anesthesia/round-2/contract.md,
// "mission_anesthesia_settings"; plan D1 to D3): the reader and the one writer of the table.
//
//   read    the mission's current members and admins; the organization's own list (no mission)
//           every approved account. Anyone else gets the answer of a mission that does not exist.
//   change  an admin, or that mission's anesthesia lead (the named marker, a current member, a
//           mission that is not completed), with the Beta feature on. A copy from another
//           mission's settings is a change of the target, under the same rule.
//
// One row per mission key and demo space; no row means the defaults. Nothing here is a dose, a
// rate or a limit: the body reader refuses any field that is not one of the five settings.
import { and, eq } from "drizzle-orm";
import {
  HANDOFF_DESTINATIONS,
  destinationsInForce,
  mayChangeMissionAnesthesia,
  mergeMissionAnesthesiaSettings,
  missionAnesthesiaDefaults,
  missionAnesthesiaSettingsOf,
  type CaseHandoffInput,
  type MissionAnesthesiaSettings,
  type MissionAnesthesiaSettingsInput,
  type MissionAnesthesiaSettingsResponse,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { scopeKeyOf } from "@firstline/shared/my-cases";
import { db } from "@/db";
import { missionAnesthesiaSettings, patients, type SurgicalCase } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import type { DbOrTx, MissionScope, MyCasesTx } from "@/lib/my-cases/scope";
import { seenMission, type Caller } from "./leadStanding";
import { toMissionSettingsRow } from "./round2Rows";

export const SETTINGS_REFUSED_MESSAGE = "Only an admin or this mission's anesthesia lead can change these settings.";

/** What a server with the Beta feature off answers: the defaults, for any mission, to anyone. */
export function settingsWhileOff(): MissionAnesthesiaSettingsResponse {
  return { settings: missionAnesthesiaDefaults(), row: null, canEdit: false };
}

async function storedRow(handle: DbOrTx, scopeKey: string, session: Pick<UserSession, "demoSpace">) {
  const [row] = await handle
    .select()
    .from(missionAnesthesiaSettings)
    .where(and(eq(missionAnesthesiaSettings.scopeKey, scopeKey), demoSpaceFilter(missionAnesthesiaSettings.demoSpace, session)))
    .limit(1);
  return row ?? null;
}

/** The settings in force for a mission, or null when the caller may not see the mission. */
export async function readMissionSettings(missionId: string | null, session: Caller): Promise<MissionAnesthesiaSettingsResponse | null> {
  const seen = await seenMission(db, missionId, session);
  if (!seen) return null;
  const row = await storedRow(db, seen.scope.scopeKey, session);
  return {
    settings: missionAnesthesiaSettingsOf(row),
    row: row ? toMissionSettingsRow(row) : null,
    canEdit: mayChangeMissionAnesthesia(seen.standing),
  };
}

export type SettingsSave =
  | { ok: true; response: MissionAnesthesiaSettingsResponse }
  | { ok: false; why: "not_found" | "not_allowed" };

/** Changes a mission's settings: the fields sent over the stored ones (or over the defaults). */
export async function saveMissionSettings(
  missionId: string | null,
  input: MissionAnesthesiaSettingsInput,
  session: Caller,
  byName: string,
): Promise<SettingsSave> {
  return db.transaction(async (tx) => {
    const seen = await seenMission(tx, missionId, session);
    if (!seen) return { ok: false, why: "not_found" } as const;
    if (!mayChangeMissionAnesthesia(seen.standing)) return { ok: false, why: "not_allowed" } as const;
    const row = await writeSettings(tx, seen.scope, (stored) => mergeMissionAnesthesiaSettings(stored, input), session, byName);
    return {
      ok: true,
      response: { settings: missionAnesthesiaSettingsOf(row), row: toMissionSettingsRow(row), canEdit: true },
    } as const;
  });
}

/** The one place the row is written: locked, changed (or made), with who and when. */
async function writeSettings(
  tx: MyCasesTx,
  scope: MissionScope,
  change: (stored: MissionAnesthesiaSettings | null) => MissionAnesthesiaSettings,
  session: Pick<UserSession, "userId" | "demoSpace">,
  byName: string,
) {
  const [existing] = await tx
    .select()
    .from(missionAnesthesiaSettings)
    .where(and(eq(missionAnesthesiaSettings.scopeKey, scope.scopeKey), demoSpaceFilter(missionAnesthesiaSettings.demoSpace, session)))
    .for("update")
    .limit(1);
  const values = {
    ...change(existing ? missionAnesthesiaSettingsOf(existing) : null),
    updatedById: session.userId,
    updatedByName: byName,
    updatedAt: new Date(),
  };
  const [row] = existing
    ? await tx.update(missionAnesthesiaSettings).set(values).where(eq(missionAnesthesiaSettings.id, existing.id)).returning()
    : await tx
        .insert(missionAnesthesiaSettings)
        .values({ missionId: scope.missionId, scopeKey: scope.scopeKey, demoSpace: scope.space, ...values })
        .onConflictDoUpdate({
          target: [missionAnesthesiaSettings.scopeKey, missionAnesthesiaSettings.demoSpace],
          set: values,
        })
        .returning();
  return row;
}

/**
 * "Copy settings from" (plan D17): one mission's Anesthesia settings written over another's,
 * inside the transaction of the copy that calls it. The same rule as a save: the caller must
 * see both missions and may change the target's settings (an admin, or the target's lead), with
 * the Beta feature on. Otherwise, and when the source has no row of its own, nothing is copied
 * and the target keeps what it has. Answers whether a row was written.
 */
export async function copyMissionAnesthesiaSettings(
  tx: MyCasesTx,
  fromMissionId: string | null,
  toMissionId: string | null,
  session: Caller,
  byName: string,
): Promise<boolean> {
  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) return false;
  const from = await seenMission(tx, fromMissionId, session);
  const to = await seenMission(tx, toMissionId, session);
  if (!from || !to || from.scope.scopeKey === to.scope.scopeKey || !mayChangeMissionAnesthesia(to.standing)) return false;
  const source = await storedRow(tx, from.scope.scopeKey, session);
  if (!source) return false;
  await writeSettings(tx, to.scope, () => missionAnesthesiaSettingsOf(source), session, byName);
  return true;
}

export const NOT_A_DESTINATION = "wentTo is not a place on this mission's list.";

/**
 * Whether a handoff's destination is one the case's mission offers (the patient's mission when
 * the case names none): a place on the mission's list in force, or a built-in one. A key that is on neither is still taken when the mission's
 * list was changed after the entry was typed: a phone charts against the list it holds, and an
 * entry charted offline is never lost to a later change of the list. Null: no problem.
 */
export async function handoffDestinationProblem(
  handle: DbOrTx,
  c: Pick<SurgicalCase, "missionId" | "patientId">,
  input: Pick<CaseHandoffInput, "wentTo" | "enteredAt">,
): Promise<string | null> {
  if ((HANDOFF_DESTINATIONS as readonly string[]).includes(input.wentTo)) return null;
  const [patient] = await handle
    .select({ demoSpace: patients.demoSpace, missionId: patients.missionId })
    .from(patients)
    .where(eq(patients.id, c.patientId))
    .limit(1);
  // The case's mission; a case that names none is its patient's mission's.
  const row = await storedRow(handle, scopeKeyOf(c.missionId ?? patient?.missionId ?? null), { demoSpace: patient?.demoSpace ?? null });
  if (destinationsInForce(missionAnesthesiaSettingsOf(row)).some((d) => d.key === input.wentTo)) return null;
  if (row && row.updatedAt.getTime() > new Date(input.enteredAt).getTime()) return null;
  return NOT_A_DESTINATION;
}

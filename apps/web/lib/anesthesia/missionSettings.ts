// lib/anesthesia/missionSettings.ts
// A mission's Anesthesia settings (docs/features/anesthesia/round-2/contract.md,
// "mission_anesthesia_settings"; plan D1 to D3): the reader and the one writer of the table.
//
//   read    the mission's current members and admins; the organization's own list (no mission)
//           every approved account. Anyone else gets the answer of a mission that does not exist.
//   change  an admin, or that mission's anesthesia lead (the named marker, a current member, a
//           mission that is not completed), with the Beta feature on.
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
  type MissionAnesthesiaSettingsInput,
  type MissionAnesthesiaSettingsResponse,
} from "@firstline/shared/anesthesia";
import { scopeKeyOf } from "@firstline/shared/my-cases";
import { db } from "@/db";
import { missionAnesthesiaSettings, patients, type SurgicalCase } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import type { DbOrTx } from "@/lib/my-cases/scope";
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
    const { scope } = seen;
    const [existing] = await tx
      .select()
      .from(missionAnesthesiaSettings)
      .where(and(eq(missionAnesthesiaSettings.scopeKey, scope.scopeKey), demoSpaceFilter(missionAnesthesiaSettings.demoSpace, session)))
      .for("update")
      .limit(1);
    const merged = mergeMissionAnesthesiaSettings(existing ? missionAnesthesiaSettingsOf(existing) : null, input);
    const now = new Date();
    const values = { ...merged, updatedById: session.userId, updatedByName: byName, updatedAt: now };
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
    return {
      ok: true,
      response: { settings: missionAnesthesiaSettingsOf(row), row: toMissionSettingsRow(row), canEdit: true },
    } as const;
  });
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

// apps/web/lib/patient-channel/decide.ts
//
// Which channel a patient's replies take (docs/features/patient-portal/contract.md → The channel
// decision). One query reads the facts; the pure rule `decideChannel`
// (@firstline/shared/patient-portal) decides. Nothing else in the web decides.
//
// No settings row means Telegram (D19): a mission without a `portal_mission_settings` row is a
// Telegram mission, and a database without the organization's `portal_settings` row (a demo
// right after its reset) defaults to Telegram too.

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema/patients";
import { portalMissionSettings, portalPatientState, portalSettings } from "@/db/schema/patientPortal";
import {
  decideChannel,
  toPortalMode,
  type ChannelChoice,
  type PatientChannel,
  type PortalMode,
} from "@firstline/shared/patient-portal";

/** The facts the channel rule reads, for one patient. */
export interface PatientChannelFacts {
  /** False when there is no such patient (the channel is then `none`). */
  found: boolean;
  hasTelegramChat: boolean;
  /** Null: the patient has no mission. */
  missionMode: PortalMode | null;
  orgDefaultMode: PortalMode;
  choice: ChannelChoice | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOT_FOUND: PatientChannelFacts = {
  found: false,
  hasTelegramChat: false,
  missionMode: null,
  orgDefaultMode: "telegram",
  choice: null,
};

/** One stored row of the facts query, as words (the pure part of readChannelFacts). */
export function channelFactsFromRow(row: {
  telegramChatId: string | null;
  missionId: string | null;
  missionMode: string | null;
  orgDefaultMode: string | null;
  choice: string | null;
} | undefined): PatientChannelFacts {
  if (!row) return NOT_FOUND;
  return {
    found: true,
    hasTelegramChat: typeof row.telegramChatId === "string" && row.telegramChatId.trim() !== "",
    missionMode: row.missionId === null ? null : toPortalMode(row.missionMode),
    orgDefaultMode: toPortalMode(row.orgDefaultMode),
    choice: row.choice === "portal" || row.choice === "telegram" ? row.choice : null,
  };
}

/** The facts for one patient, in one query. */
export async function readChannelFacts(patientId: string): Promise<PatientChannelFacts> {
  if (!UUID.test(patientId)) return NOT_FOUND;
  const rows = await db
    .select({
      telegramChatId: patients.telegramChatId,
      missionId: patients.missionId,
      missionMode: portalMissionSettings.mode,
      orgDefaultMode: portalSettings.defaultMode,
      choice: portalPatientState.channelChoice,
    })
    .from(patients)
    .leftJoin(portalMissionSettings, eq(portalMissionSettings.missionId, patients.missionId))
    .leftJoin(portalSettings, sql`${portalSettings.id} = 'org'`)
    .leftJoin(portalPatientState, eq(portalPatientState.patientId, patients.id))
    .where(eq(patients.id, patientId))
    .limit(1);
  return channelFactsFromRow(rows[0]);
}

/** The mode that applies to the patient: the mission's, or the organization default. */
export function modeFromFacts(facts: PatientChannelFacts): PortalMode {
  return facts.missionMode ?? facts.orgDefaultMode;
}

/** Where staff replies to this patient go: `telegram`, `portal` or `none`. */
export async function channelForPatient(patientId: string): Promise<PatientChannel> {
  return decideChannel(await readChannelFacts(patientId));
}

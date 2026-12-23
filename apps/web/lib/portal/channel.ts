// apps/web/lib/portal/channel.ts
//
// What the staff chart shows about where a patient's messages go (GET /api/patient/{id}/channel,
// docs/features/patient-portal/contract.md → Staff side). The channel comes from the one rule
// (lib/patient-channel/decide.ts); the doorbell state and the last portal visit from
// `portal_patient_state`; the "sent on Telegram" marks from `portal_message_meta`.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema/patients";
import { portalPatientState } from "@/db/schema/patientPortal";
import { decideChannel, type PatientChannelAnswer } from "@firstline/shared/patient-portal";
import { modeFromFacts, readChannelFacts } from "@/lib/patient-channel/decide";
import { sentOnTelegramIds } from "./messageVia";

/**
 * The contract's answer plus the ids of messages the patient sent on Telegram while on the
 * portal (the chart marks them "sent on Telegram"). Empty for patients who never used it.
 */
export interface StaffChannelAnswer extends PatientChannelAnswer {
  sentOnTelegram: string[];
}

export async function readStaffChannel(patientId: string): Promise<StaffChannelAnswer> {
  const facts = await readChannelFacts(patientId);
  const channel = decideChannel(facts);
  const mode = modeFromFacts(facts);
  const [state] = facts.found
    ? await db
        .select({
          doorbell: portalPatientState.doorbellState,
          lastOpenedAt: portalPatientState.lastOpenedAt,
          chatId: patients.telegramChatId,
        })
        .from(patients)
        .leftJoin(portalPatientState, eq(portalPatientState.patientId, patients.id))
        .where(eq(patients.id, patientId))
        .limit(1)
    : [];
  // Kept after a mission goes back to Telegram: the marks describe how those messages came in.
  const chatId = typeof state?.chatId === "string" ? state.chatId.trim() : "";
  return {
    channel,
    mode,
    doorbell: state?.doorbell === "blocked" ? "blocked" : state?.doorbell === "ok" ? "ok" : null,
    portalLastSeenAt: state?.lastOpenedAt ? state.lastOpenedAt.toISOString() : null,
    sentOnTelegram: chatId ? await sentOnTelegramIds(chatId) : [],
  };
}

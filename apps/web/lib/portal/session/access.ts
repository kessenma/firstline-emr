// apps/web/lib/portal/session/access.ts
//
// Who may sign in to the portal (docs/features/patient-portal/phases/2-sign-in.md → Channel
// check): a patient whose channel is `portal` (channelForPatient, lib/patient-channel/decide.ts),
// or whose mission is "Patient chooses" (they may sign in to choose). Always with a Telegram chat:
// Telegram is the only proof of identity (D2). No settings row means Telegram (D19), so on a
// server where no admin switched a mission nobody passes.

import { getPool } from "@/db/connection";
import { readChannelFacts, modeFromFacts, type PatientChannelFacts } from "@/lib/patient-channel/decide";
import { decideChannel, type PatientChannel, type PortalMode } from "@firstline/shared/patient-portal";
import { toPatientLanguage, type PatientLanguage } from "@firstline/shared/org";
import { isChatId, isUuid } from "./tokens";

/** The pure rule: may a patient with these facts sign in to the portal? */
export function mayUsePortal(facts: PatientChannelFacts): boolean {
  if (!facts.found || !facts.hasTelegramChat) return false;
  return decideChannel(facts) === "portal" || modeFromFacts(facts) === "chooser";
}

export interface PortalAccess {
  allowed: boolean;
  channel: PatientChannel;
  mode: PortalMode;
}

/** Whether this patient may use the portal now, with the channel and mode it was decided on. */
export async function portalAccessFor(patientId: string): Promise<PortalAccess> {
  const facts = await readChannelFacts(patientId);
  return { allowed: mayUsePortal(facts), channel: decideChannel(facts), mode: modeFromFacts(facts) };
}

export interface ChatPatient {
  patientId: string;
  firstName: string | null;
  /** The stored value (free text); `language` is what the portal shows. */
  storedLanguage: string | null;
  language: PatientLanguage;
}

/**
 * The one patient linked to a Telegram chat, or null when none is, or when more than one is
 * (one chat links to one patient, F7; anything else is refused rather than guessed).
 */
export async function patientForChat(chatId: string): Promise<ChatPatient | null> {
  if (!isChatId(chatId)) return null;
  const { rows } = await getPool().query<{ id: string; first_name: string | null; language: string | null }>(
    `select id, first_name, language from patients where telegram_chat_id = $1 limit 2`,
    [chatId],
  );
  if (rows.length !== 1) return null;
  const row = rows[0]!;
  return {
    patientId: row.id,
    firstName: row.first_name,
    storedLanguage: row.language,
    language: toPatientLanguage(row.language),
  };
}

/** The patient's current Telegram chat, or null (no such patient, or no chat). */
export async function currentChatOf(patientId: string): Promise<string | null> {
  if (!isUuid(patientId)) return null;
  const { rows } = await getPool().query<{ telegram_chat_id: string | null }>(
    `select telegram_chat_id from patients where id = $1`,
    [patientId],
  );
  const chat = rows[0]?.telegram_chat_id?.trim();
  return chat ? chat : null;
}

/**
 * May this patient sign in now through this chat? The chat a link or pairing was made for must
 * still be the patient's chat (a relink ends sign-ins, but a check here costs one query).
 */
export async function maySignInThrough(patientId: string, chatId: string): Promise<boolean> {
  const [chat, access] = await Promise.all([currentChatOf(patientId), portalAccessFor(patientId)]);
  return chat !== null && chat === chatId && access.allowed;
}

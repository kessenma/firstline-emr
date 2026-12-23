// apps/web/lib/portal/choice.ts
//
// "Where we talk" on a Patient chooses mission (README → Switching mode; contract: POST
// /api/portal/channel, callback data `pp:ch:portal` / `pp:ch:telegram`). The patient's pick is
// `portal_patient_state.channel_choice` with when and where it was made; the one channel rule
// (lib/patient-channel/decide.ts) reads it for every send. Picking Telegram ends the patient's
// portal sign-ins (`mode_changed`, D26); they may sign in again to pick the portal.

import { getPool } from "@/db/connection";
import { modeFromFacts, readChannelFacts } from "@/lib/patient-channel/decide";
import { endPatientSessions } from "@/lib/portal/session/sessions";
import type { ChannelChoice, ChoiceVia } from "@firstline/shared/patient-portal";

export type ChoiceResult = { saved: true; endedSessions: number } | { saved: false };

/** Saves the patient's pick; refused (saved: false) unless their mission lets them choose. */
export async function saveChannelChoice(
  patientId: string,
  channel: ChannelChoice,
  via: ChoiceVia,
): Promise<ChoiceResult> {
  const facts = await readChannelFacts(patientId);
  if (!facts.found || !facts.hasTelegramChat || modeFromFacts(facts) !== "chooser") return { saved: false };
  await getPool().query(
    `insert into portal_patient_state (patient_id, channel_choice, choice_at, choice_via)
     values ($1, $2, now(), $3)
     on conflict (patient_id) do update
       set channel_choice = excluded.channel_choice, choice_at = excluded.choice_at,
           choice_via = excluded.choice_via`,
    [patientId, channel, via],
  );
  const endedSessions = channel === "telegram" ? await endPatientSessions(patientId, "mode_changed") : 0;
  return { saved: true, endedSessions };
}

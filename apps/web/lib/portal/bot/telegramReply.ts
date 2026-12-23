// apps/web/lib/portal/bot/telegramReply.ts
//
// A portal patient wrote in Telegram anyway (README → D7, Q5): the message is kept in the chart
// (save-message, unchanged) and the bot answers with a fixed text and [Open my portal], at most
// once per chat in PORTAL_TIMINGS.portalReplyEveryMin, so a burst of photos gets one reply. The
// time is `portal_patient_state.portal_reply_at`, claimed in one statement so two saves at once
// can't both answer.
//
// A message from the patient also shows that the bot reaches them again: a `blocked` notice
// state goes back to `ok` (they unblocked the bot to write).

import { getPool } from "@/db/connection";
import { errorSummary } from "@/lib/errorSummary";
import { getOrgDisplayName } from "@/lib/org/profile";
import { readChannelFacts } from "@/lib/patient-channel/decide";
import { telegramReply } from "@/lib/portal/notices/texts";
import { decideChannel, PORTAL_TIMINGS, type BotReply } from "@firstline/shared/patient-portal";
import { toPatientLanguage } from "@firstline/shared/org";

/** Claims the reply slot: true when no reply went to this patient within the interval. */
async function claimReplySlot(patientId: string): Promise<boolean> {
  const { rowCount } = await getPool().query(
    `insert into portal_patient_state (patient_id, portal_reply_at) values ($1, now())
     on conflict (patient_id) do update set portal_reply_at = excluded.portal_reply_at
      where portal_patient_state.portal_reply_at is null
         or portal_patient_state.portal_reply_at <= now() - make_interval(mins => $2)`,
    [patientId, PORTAL_TIMINGS.portalReplyEveryMin],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * The reply save-message adds for a patient message (sender "patient"), or undefined: not a
 * portal patient, or a reply went out within the interval. Never throws (the message is saved).
 */
export async function portalReplyFor(patientId: string | null): Promise<BotReply | undefined> {
  if (!patientId) return undefined;
  try {
    await getPool().query(
      `update portal_patient_state set doorbell_state = 'ok' where patient_id = $1 and doorbell_state = 'blocked'`,
      [patientId],
    );
    if (decideChannel(await readChannelFacts(patientId)) !== "portal") return undefined;
    if (!(await claimReplySlot(patientId))) return undefined;
    const { rows } = await getPool().query<{ language: string | null }>(`select language from patients where id = $1`, [
      patientId,
    ]);
    return telegramReply(toPatientLanguage(rows[0]?.language ?? null), await getOrgDisplayName());
  } catch (error) {
    console.error("[portal][reply] Could not build the portal reply:", errorSummary(error));
    return undefined;
  }
}

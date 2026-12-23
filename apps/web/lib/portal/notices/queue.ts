// apps/web/lib/portal/notices/queue.ts
//
// The notice queue (docs/features/patient-portal/README.md → Flows → "Doorbell (D9), precisely"
// and "Switching mode"). Rows in `portal_notices`; the tick (tick.ts, POST /api/portal-bot/tick)
// sends them. Nothing here talks to Telegram.
//
//   queueDoorbell        deliverToPatient() stored a staff message for a portal patient: one
//                        pending doorbell per patient gathers every message until it is due
//                        (new: due after the gather time; existing: one more event, same due time)
//   queueNotice          one invite or mode-change notice, due now
//   leftPortal           a settings save took patients out of the portal: their waiting
//                        doorbells and invites are skipped and each gets one mode-change notice
//   queueMissionInvites  "Invite this mission's patients" (POST /api/admin/portal/missions/{id}/invite)

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { errorSummary } from "@/lib/errorSummary";
import { noticeStore, type QueueResult } from "./store";

type AppDb = typeof db;
type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

/**
 * A staff message was stored for a portal patient: gather it into the patient's one pending
 * doorbell. Never throws (the message is already stored; a missed doorbell is only a missed
 * reminder, the patient still sees the message in the portal).
 */
export async function queueDoorbell(patientId: string, now: Date = new Date()): Promise<QueueResult | null> {
  try {
    return await noticeStore().queueDoorbell(patientId, now);
  } catch (error) {
    console.error("[portal][notices] Could not queue a doorbell:", errorSummary(error));
    return null;
  }
}

/** One invite or mode-change notice for a patient, due now. False when none was queued. */
export async function queueNotice(
  patientId: string,
  kind: "invite" | "mode_changed",
  now: Date = new Date(),
): Promise<boolean> {
  return noticeStore().queueNotice(patientId, kind, now);
}

const CHUNK = 1000;

/**
 * An id list as one uuid[] parameter. A drizzle `sql` template would spread a JS array into
 * `($1, $2, …)`, which `any(…)` can't take, so the ids travel as one comma-joined text.
 */
const uuidArray = (ids: string[]) => sql`string_to_array(${ids.join(",")}, ',')::uuid[]`;

/** Skips the pending doorbells of these patients. Returns how many were skipped. */
export async function skipPendingDoorbells(patientIds: string[], tx?: Tx): Promise<number> {
  let skipped = 0;
  for (let i = 0; i < patientIds.length; i += CHUNK) {
    const ids = patientIds.slice(i, i + CHUNK);
    const result = await (tx ?? db).execute(
      sql`update portal_notices set status = 'skipped', error_code = 'left_portal'
           where patient_id = any(${uuidArray(ids)}) and kind = 'doorbell' and status = 'pending'`,
    );
    skipped += result.rowCount ?? 0;
  }
  return skipped;
}

/**
 * These patients' replies no longer go to the portal (their mission or the organization default
 * changed, inside that save's transaction): waiting doorbells and invites are skipped, and each
 * patient with a Telegram chat who heard of the portal (a sign-in or a sent notice since their last
 * "Telegram again" notice) gets one "<clinic> writes to you here in Telegram again" notice
 * (README → Switching mode). Messages sent in the portal are not sent again.
 */
export async function leftPortal(
  patientIds: string[],
  tx: Tx,
  now: Date = new Date(),
): Promise<{ skipped: number; modeChanged: number }> {
  let skipped = 0;
  let modeChanged = 0;
  for (let i = 0; i < patientIds.length; i += CHUNK) {
    const ids = patientIds.slice(i, i + CHUNK);
    const skip = await tx.execute(
      sql`update portal_notices set status = 'skipped', error_code = 'left_portal'
           where patient_id = any(${uuidArray(ids)}) and kind in ('doorbell', 'invite') and status = 'pending'`,
    );
    skipped += skip.rowCount ?? 0;
    const queued = await tx.execute(
      sql`insert into portal_notices (patient_id, chat_id, kind, status, due_at, first_event_at, created_at)
          select p.id, btrim(p.telegram_chat_id), 'mode_changed', 'pending', ${now}, ${now}, ${now}
            from patients p
           where p.id = any(${uuidArray(ids)}) and coalesce(btrim(p.telegram_chat_id), '') <> ''
             and not exists (select 1 from portal_notices n where n.patient_id = p.id
                              and n.kind = 'mode_changed' and n.status in ('pending', 'sending'))
             -- Only patients who heard of the portal (signed in, or got a notice about it) since
             -- the last "Telegram again" notice they got: the rest never left Telegram.
             and greatest(
                   (select max(s.created_at) from portal_sessions s where s.patient_id = p.id),
                   (select max(n.sent_at) from portal_notices n
                     where n.patient_id = p.id and n.kind <> 'mode_changed' and n.status = 'sent')
                 ) > coalesce(
                   (select max(n.sent_at) from portal_notices n
                     where n.patient_id = p.id and n.kind = 'mode_changed' and n.status = 'sent'),
                   '-infinity'::timestamptz)`,
    );
    modeChanged += queued.rowCount ?? 0;
  }
  return { skipped, modeChanged };
}

/** An invite isn't queued again for a patient who got one this recently. */
export const INVITE_AGAIN_AFTER_HOURS = 24;

/**
 * "Invite this mission's patients": one invite per patient of the mission with a Telegram chat
 * whose notices reach them (not `blocked`), unless one is waiting or went out in the last
 * INVITE_AGAIN_AFTER_HOURS. On a "Patient chooses" mission, patients who already chose are left
 * out. The tick sends them, at most PORTAL_TIMINGS.tickMaxNotices per tick. Returns how many
 * were queued; null when the mission isn't in portal or chooser mode (or doesn't exist).
 */
export async function queueMissionInvites(missionId: string, now: Date = new Date()): Promise<number | null> {
  return db.transaction(async (tx) => {
    const mode = await tx.execute<{ mode: string }>(
      sql`select mode from portal_mission_settings where mission_id = ${missionId} for update`,
    );
    const m = mode.rows[0]?.mode;
    if (m !== "portal" && m !== "chooser") return null;
    const result = await tx.execute(
      sql`insert into portal_notices (patient_id, chat_id, kind, status, due_at, first_event_at, created_at)
          select p.id, btrim(p.telegram_chat_id), 'invite', 'pending', ${now}, ${now}, ${now}
            from patients p
            left join portal_patient_state st on st.patient_id = p.id
           where p.mission_id = ${missionId}
             and coalesce(btrim(p.telegram_chat_id), '') <> ''
             and coalesce(st.doorbell_state, 'ok') <> 'blocked'
             and (${m} <> 'chooser' or st.channel_choice is null)
             and not exists (
               select 1 from portal_notices n
                where n.patient_id = p.id and n.kind = 'invite'
                  and (n.status in ('pending', 'sending')
                       or (n.status = 'sent'
                           and n.sent_at > ${now}::timestamptz - make_interval(hours => ${INVITE_AGAIN_AFTER_HOURS}))))`,
    );
    return result.rowCount ?? 0;
  });
}

/** For the mission card: invites of the mission's patients waiting, and sent (last 30 days). */
export async function missionInviteCounts(missionId: string): Promise<{ queued: number; sent: number }> {
  const result = await db.execute<{ queued: number; sent: number }>(
    sql`select count(*) filter (where n.status in ('pending', 'sending'))::int as queued,
               count(*) filter (where n.status = 'sent')::int as sent
          from portal_notices n
          join patients p on p.id = n.patient_id
         where p.mission_id = ${missionId} and n.kind = 'invite'`,
  );
  return { queued: result.rows[0]?.queued ?? 0, sent: result.rows[0]?.sent ?? 0 };
}

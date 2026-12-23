// apps/web/lib/portal/calls.ts
//
// The video call waiting for the patient, for the chip above the portal conversation: the newest
// invite of theirs that can still be used (not revoked, not expired, not ended). The link is the
// one the invite message carries (buildInviteUrl, same base and language as
// app/api/video-call/start), so the chip and the Join card open the same page.

import { getPool } from "@/db/connection";
import { buildInviteUrl } from "@firstline/shared/video-call";
import { normalizeLanguage } from "@firstline/shared/constants/languages";
import { getAppBaseUrl } from "@/lib/server/videoCall";

export async function openCallInvite(patientId: string): Promise<string | null> {
  const { rows } = await getPool().query<{ invite_token: string; language: string | null }>(
    `select v.invite_token, p.language
       from video_call_sessions v join patients p on p.id = v.patient_id
      where v.patient_id = $1 and not v.is_revoked and v.expires_at > now() and v.ended_at is null
        and v.status in ('pending', 'active')
      order by v.created_at desc limit 1`,
    [patientId],
  );
  const row = rows[0];
  return row ? buildInviteUrl(getAppBaseUrl(), row.invite_token, normalizeLanguage(row.language)) : null;
}

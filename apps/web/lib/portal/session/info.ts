// apps/web/lib/portal/session/info.ts
//
// GET /api/portal/session: what the portal page needs to draw itself for the signed-in patient
// (PortalSessionInfo, contract → Patient portal API). Read after requirePortalSession.

import { getPool } from "@/db/connection";
import { isPatientLanguage, RTL_LANGUAGES, toPatientLanguage } from "@firstline/shared/org";
import type { PortalSessionInfo } from "@firstline/shared/patient-portal";
import { getOrgProfile, logoUrls } from "@/lib/org/profile";
import type { PortalSession } from "./read";

export async function portalSessionInfo(session: PortalSession): Promise<PortalSessionInfo> {
  const [{ rows }, org] = await Promise.all([
    getPool().query<{ first_name: string | null; language: string | null; mission_name: string | null }>(
      `select p.first_name, p.language, m.name as mission_name
         from patients p left join missions m on m.id = p.mission_id
        where p.id = $1`,
      [session.patientId],
    ),
    getOrgProfile(),
  ]);
  const row = rows[0];
  const language = toPatientLanguage(row?.language);
  const sessionLanguage = isPatientLanguage(session.language) ? session.language : null;
  const shown = sessionLanguage ?? language;
  return {
    patient: { firstName: row?.first_name ?? null, language, storedLanguage: row?.language ?? null },
    sessionLanguage,
    rtl: RTL_LANGUAGES.includes(shown),
    clinic: { name: org.displayName, logoUrl: logoUrls(org)?.["192"] ?? null },
    mission: row?.mission_name ? { name: row.mission_name } : null,
    channel: session.channel,
    mode: session.mode,
    session: { idleMinutes: session.idleMinutes, expiresAt: session.expiresAt.toISOString() },
  };
}

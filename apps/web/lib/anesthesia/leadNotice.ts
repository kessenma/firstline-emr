// lib/anesthesia/leadNotice.ts
// The one notice a person gets when an admin marks them as a mission's anesthesia lead
// (docs/features/anesthesia/round-2/contract.md, Notices; plan D5). Once per marking: the
// notice is kept under the marker row's id, so marking the same person again while the marker
// stands sends nothing, and a marker taken away and given again is a new marking.
//
// Called by the route that marks leads (app/api/my-cases/roles/route.ts), after the marker is
// stored. It gives no right and reads none: it only tells. The text is in round2Notices.ts.
import { noticeLinks } from "@firstline/shared/notifications";
import { and, eq } from "drizzle-orm";
import { ANESTHESIA_LEAD_MARKER } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { scopeKeyOf } from "@firstline/shared/my-cases";
import { db } from "@/db";
import { missionRoles, missions, notifications } from "@/db/schema";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import { publicBaseUrl } from "@/lib/delivery/staffBot";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { errorSummary } from "@/lib/errorSummary";
import { sessionName } from "@/lib/my-cases/http";
import { round2NoticeText, sendRound2Notice } from "./round2Notices";

export interface MarkedRole {
  missionId: string | null;
  userId: string;
  role: string;
  on: boolean;
}

/** Tells a newly marked anesthesia lead. Answers how many people were told (0 or 1). Never throws. */
export async function tellLeadMarked(marked: MarkedRole, session: UserSession): Promise<number> {
  try {
    if (marked.role !== ANESTHESIA_LEAD_MARKER || !marked.on) return 0;
    // No Beta feature, no notice (plan D5).
    if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) return 0;
    const [marker] = await db
      .select({ id: missionRoles.id })
      .from(missionRoles)
      .where(
        and(
          eq(missionRoles.scopeKey, scopeKeyOf(marked.missionId)),
          eq(missionRoles.userId, marked.userId),
          eq(missionRoles.role, ANESTHESIA_LEAD_MARKER),
          demoSpaceFilter(missionRoles.demoSpace, session),
        ),
      )
      .limit(1);
    if (!marker) return 0;
    const [told] = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.sourceId, marker.id)).limit(1);
    if (told) return 0;
    let missionName = "your organization";
    if (marked.missionId) {
      const [m] = await db.select({ name: missions.name }).from(missions).where(eq(missions.id, marked.missionId)).limit(1);
      if (m) missionName = m.name;
    }
    // The notice opens the mission's Anesthesia settings page on the web; the sentence carries
    // the page's full address for a phone, which has no such page yet.
    const path = noticeLinks.anesthesiaSettings(marked.missionId);
    const base = publicBaseUrl();
    return await sendRound2Notice({
      kind: "lead_marked",
      to: [marked.userId],
      actorId: session.userId,
      message: round2NoticeText.leadMarked(sessionName(session), missionName, base ? `${base}${path}` : null),
      missionId: marked.missionId,
      // About no patient: kept to the accounts of the caller's own space on a demo.
      space: session.demoSpace ?? null,
      sourceId: marker.id,
    });
  } catch (error) {
    console.error("[anesthesia][notice lead_marked] failed:", errorSummary(error));
    return 0;
  }
}

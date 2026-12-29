// lib/anesthesia-settings/open.ts
// Opening a mission's Anesthesia settings page (app/anesthesia-settings/[missionId]): what the
// server component needs before it draws anything.
//
// The page exists for whoever may see the mission's Anesthesia settings: its current members
// and admins (seenMission, lib/anesthesia/leadStanding.ts). For anyone else, for an address
// that names no mission, and while the Beta feature is off, the answer is null and the page is
// the app's own not-found page: the same for a mission that is not there and for one the
// caller may not see.
//
// Nothing here says whether the caller may CHANGE the settings. That is the settings route's
// answer (`canEdit`, GET /api/anesthesia/mission-settings), asked by the page when it loads.
import { isUuid } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { db } from "@/db";
import { seenMission, type Caller } from "@/lib/anesthesia/leadStanding";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";

export interface OpenedSettingsPage {
  mission: {
    /** Null for an organization that keeps no missions. */
    id: string | null;
    name: string;
    /** The mission's status is completed: said on the page when the settings are read-only. */
    completed: boolean;
  };
}

/** `org` (or nothing) names the organization's own list; anything else must be a mission's id. */
export function missionOfAddress(param: string | null | undefined): string | null | undefined {
  if (param === null || param === undefined || param === "" || param === "org") return null;
  return isUuid(param) ? param.toLowerCase() : undefined;
}

export async function openSettingsPage(param: string, session: Caller): Promise<OpenedSettingsPage | null> {
  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) return null;
  const missionId = missionOfAddress(param);
  if (missionId === undefined) return null;
  const seen = await seenMission(db, missionId, session);
  if (!seen) return null;
  return {
    mission: {
      id: seen.scope.missionId,
      name: seen.scope.missionName,
      completed: seen.standing.missionCompleted,
    },
  };
}

// lib/anesthesia/listRights.ts
// Who may change the organization's lists of the anesthesia record
// (docs/features/anesthesia/round-2/contract.md; plan D22). The rule is pure
// (@firstline/shared/anesthesia decideListWrite); this file reads its three facts: an admin,
// a person who leads a mission today, and the organization's switch.
//
// The switch is the column `organization_profile.anesthesia_leads_edit_lists`, off until an
// admin turns it on (the admin's screen saves it through the organization's profile). It is
// read straight from the database on every save, with no cache, so switching it off refuses a
// lead's next save.
import { eq } from "drizzle-orm";
import { decideListWrite, type GuardedList, type ListWriteDecision } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { organizationProfile } from "@/db/schema";
import { ledMissions, type Caller } from "./leadStanding";

const PROFILE_ID = 1;

/** The switch as saved. A server without a profile row yet has it off. */
export async function leadsEditListsSwitch(): Promise<boolean> {
  const [row] = await db
    .select({ on: organizationProfile.anesthesiaLeadsEditLists })
    .from(organizationProfile)
    .where(eq(organizationProfile.id, PROFILE_ID))
    .limit(1);
  return row?.on === true;
}

export type ListWrite = ListWriteDecision & { missionId: string | null };

/**
 * May this caller change this list now? An admin: yes, and nothing else is read. Anyone else:
 * only a person who leads a mission today, only the two lists a lead may change, and only while
 * the switch is on. `missionId` is the mission the lead leads (the oldest marking), for the
 * history line.
 */
export async function listWriteDecision(list: GuardedList, session: Caller): Promise<ListWrite> {
  if (session.isAdmin === true) {
    return { ...decideListWrite(list, { isAdmin: true, leadsAMission: false, switchOn: false }), missionId: null };
  }
  const led = await ledMissions(db, session);
  const switchOn = led.length > 0 ? await leadsEditListsSwitch() : false;
  return {
    ...decideListWrite(list, { isAdmin: false, leadsAMission: led.length > 0, switchOn }),
    missionId: led[0]?.missionId ?? null,
  };
}

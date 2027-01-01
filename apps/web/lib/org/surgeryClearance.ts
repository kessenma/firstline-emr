// apps/web/lib/org/surgeryClearance.ts
//
// The organization's setting for which clearances a patient needs before surgery (anesthesia
// plan D16): the column `organization_profile.surgery_clearance`. The rule itself and its three
// values live in @firstline/shared/anesthesia (webClearance.ts); lib/anesthesia/clearance.ts
// applies it, and only while the anesthesia beta feature is on.
//
// Read straight from the database on every call, with no cache: a change by an admin takes
// effect on the next status change, and the read is one primary-key lookup that happens only
// when a status is being set to cleared or a chart asks for the marks.

import { eq } from "drizzle-orm";
import { surgeryClearanceOr, type SurgeryClearanceRule } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_MODULE } from "@firstline/shared/modules";
import { db } from "@/db";
import { organizationProfile } from "@/db/schema";
import { invalidateOrgProfile } from "./profile";

const PROFILE_ID = 1;

/** The setting as saved. A server without a profile row yet has the default. */
export async function getStoredSurgeryClearance(): Promise<SurgeryClearanceRule> {
  const [row] = await db
    .select({ rule: organizationProfile.surgeryClearance })
    .from(organizationProfile)
    .where(eq(organizationProfile.id, PROFILE_ID))
    .limit(1);
  return surgeryClearanceOr(row?.rule);
}

/** Saves the setting, with who changed the profile and when. Makes the profile row if needed. */
export async function setStoredSurgeryClearance(rule: SurgeryClearanceRule, userId: string): Promise<void> {
  const values = { surgeryClearance: rule, updatedBy: userId, updatedAt: new Date() };
  await db
    .insert(organizationProfile)
    .values({ id: PROFILE_ID, ...values })
    .onConflictDoUpdate({ target: organizationProfile.id, set: values });
  invalidateOrgProfile();
}

/**
 * What GET /api/org/profile adds: `surgeryClearance`, only while the anesthesia record is on.
 * Pass the modules that are on (lib/modules.ts, profileSwitches). With the record off the
 * profile is exactly as before. Never throws: a failed read adds nothing, and a client then
 * reads the default.
 */
export async function surgeryClearanceProfileField(
  modulesOn: readonly string[],
): Promise<{ surgeryClearance?: SurgeryClearanceRule }> {
  if (!modulesOn.includes(ANESTHESIA_RECORD_MODULE)) return {};
  try {
    return { surgeryClearance: await getStoredSurgeryClearance() };
  } catch {
    return {};
  }
}

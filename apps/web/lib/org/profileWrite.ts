// apps/web/lib/org/profileWrite.ts
//
// The one statement that writes the organization's profile row. It takes the
// connection or transaction to write through, and imports no database
// connection of its own, so the demo seed can use it inside its transaction
// (lib/demo/seed.ts). Everything else saves through updateOrgProfile() in
// ./profile, which calls this and then clears the cache.

import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PhoneCodeList, PushDetailLevel } from "@firstline/shared/org";
import * as schema from "@/db/schema";
import { organizationProfile, type OrganizationProfileRow } from "@/db/schema";
import type { MissionFileAccess } from "@firstline/shared/media";
import type { TwoFactorResetPolicy } from "@firstline/shared/2fa";
import type { StoredMonthNames } from "@firstline/shared/patient-utils";
import type { MissionWordKey, WorkStyle } from "@firstline/shared/org";
import type { ModulePresetKey } from "@firstline/shared/modules";

export const PROFILE_ID = 1;

export type OrgProfilePatch = Partial<{
  name: string | null;
  shortName: string | null;
  legalName: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  logoOriginalKey: string | null;
  logoKeys: OrganizationProfileRow["logoKeys"];
  logoHash: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  brandPatientPages: boolean;
  showPoweredBy: boolean;
  phoneCodeList: PhoneCodeList;
  missionFileAccess: MissionFileAccess;
  pushDetailLevel: PushDetailLevel;
  blockScreenshots: boolean;
  leadsDeletePatients: boolean;
  /** A mission's anesthesia lead may change the drug list and the case templates (anesthesia round 2, D22). */
  anesthesiaLeadsEditLists: boolean;
  chartAccessRetentionDays: number | null;
  twoFactorResetPolicy: TwoFactorResetPolicy;
  arabicMonthNames: string;
  patientLanguagesOff: string[];
  monthNames: StoredMonthNames;
  /** Organization modules (D18): the preset last applied; lib/moduleSwitches.ts writes it with the two below. */
  modulePreset: ModulePresetKey | null;
  /** Programs D5: work style and the word for "mission". Written by a module preset (org-modules D3). */
  workStyle: WorkStyle;
  missionWord: MissionWordKey;
}>;

/** A connection, or the transaction `db.transaction()` hands its callback. */
export type OrgProfileWriter = Pick<NodePgDatabase<typeof schema>, "insert">;

/**
 * Upsert the single profile row through `writer`. The caller clears the
 * profile cache (invalidateOrgProfile) once its transaction has committed.
 */
export async function writeOrgProfile(
  writer: OrgProfileWriter,
  patch: OrgProfilePatch,
  userId: string | null,
): Promise<void> {
  const values = { ...patch, updatedBy: userId, updatedAt: new Date() };
  await writer
    .insert(organizationProfile)
    .values({ id: PROFILE_ID, ...values })
    .onConflictDoUpdate({ target: organizationProfile.id, set: values });
}

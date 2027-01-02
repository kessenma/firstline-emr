// apps/web/lib/org/profile.ts
//
// The one way to read the organization's identity (plan D3). Cached in-process
// for 60 s and cleared on save; never throws (a fresh install, or a database
// hiccup, falls back to the product defaults).

import { eq } from "drizzle-orm";
import { BRAND_NAME } from "@firstline/shared/constants";
import {
  LOGO_SIZES,
  isHexColor,
  phoneCodeListOr,
  type PhoneCodeList,
  type PublicOrgProfile,
} from "@firstline/shared/org";
import {
  missionFileAccessOrDefault,
  type MissionFileAccess,
} from "@firstline/shared/media";
import {
  DEFAULT_BLOCK_SCREENSHOTS,
  DEFAULT_LEADS_DELETE_PATIENTS,
  pushDetailLevelOr,
  type OrgPrivacySettings,
  type PushDetailLevel,
} from "@firstline/shared/org";
import {
  cycleStartMonthOr,
  missionWordOr,
  orgTimeZoneOr,
  workStyleOr,
  type OrgWorkSettings,
} from "@firstline/shared/org";
import {
  twoFactorResetPolicyOrDefault,
  type TwoFactorResetPolicy,
} from "@firstline/shared/2fa";
import { isArabicMonthNames, type ArabicMonthNames } from "@firstline/shared/i18n";
import {
  parsePatientLanguagesOff,
  setPatientLanguagesOff,
  type MachineWrittenPatientLanguage,
} from "@firstline/shared/constants/patientDraftLanguages";
import { monthNameSettingsOr, type MonthNameSettings } from "@firstline/shared/patient-utils";
import { isModulePresetKey, type ModulePresetKey } from "@firstline/shared/modules";
import { db } from "@/db";
import { organizationProfile, type OrganizationProfileRow } from "@/db/schema";
import { PROFILE_ID, writeOrgProfile, type OrgProfilePatch } from "./profileWrite";
import { servedAddress } from "./serviceAddress";
import { logoVariantUrls, themeVersionOf } from "./theme";

export { PROFILE_ID };
export type { OrgProfilePatch };

export interface OrgProfile {
  /** Null until an admin sets it. */
  name: string | null;
  /** `name`, or the product name. What readers see. */
  displayName: string;
  shortName: string;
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
  /** Offline ICD-10-CM list phones search (Q93). */
  phoneCodeList: PhoneCodeList;
  /** Who opens a mission's files besides its members and admins. */
  missionFileAccess: MissionFileAccess;
  /** Admin Privacy Settings: how much a phone push about a patient says. */
  pushDetailLevel: PushDetailLevel;
  /** Phones keep chart, message and media screens out of screenshots. */
  blockScreenshots: boolean;
  /** The patient's care-team lead may delete the patient as well as admins. */
  leadsDeletePatients: boolean;
  /**
   * A mission's anesthesia lead may change the drug list and the case templates (anesthesia
   * round 2, D22). Shown and saved here for the admin's card; the rule that lets a save
   * through reads the column itself on every save (lib/anesthesia/listRights.ts).
   */
  anesthesiaLeadsEditLists: boolean;
  /** Who may reset someone's two-factor sign-in (lib/twoFactorResetPolicy.ts). */
  twoFactorResetPolicy: TwoFactorResetPolicy;
  /** Which Arabic month names dates show (docs/features/languages D22). */
  arabicMonthNames: ArabicMonthNames;
  /** Machine-written patient languages an admin switched off (D23). Empty: all on. */
  patientLanguagesOff: MachineWrittenPatientLanguage[];
  /** Programs groundwork (dark): how the organisation works, its word, quarters, zone. */
  work: OrgWorkSettings;
  /** Which month names each form's date field shows by default (PR-Q20), defaults filled in. */
  monthNames: MonthNameSettings;
  /** The module preset last applied (org-modules D18); null: never chosen (works as Surgical missions). */
  modulePreset: ModulePresetKey | null;
  updatedBy: string | null;
  updatedAt: Date | null;
}

const clean = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t ? t : null;
};

export function profileFromRow(row: OrganizationProfileRow | null | undefined): OrgProfile {
  const name = clean(row?.name);
  const displayName = name ?? BRAND_NAME;
  return {
    name,
    displayName,
    shortName: clean(row?.shortName) ?? displayName,
    legalName: clean(row?.legalName),
    address: clean(row?.address),
    contactEmail: clean(row?.contactEmail),
    contactPhone: clean(row?.contactPhone),
    website: clean(row?.website),
    logoOriginalKey: clean(row?.logoOriginalKey),
    logoKeys: row?.logoKeys ?? null,
    logoHash: row?.logoHash && row?.logoKeys ? row.logoHash : null,
    primaryColor: isHexColor(row?.primaryColor) ? row!.primaryColor : null,
    secondaryColor: isHexColor(row?.secondaryColor) ? row!.secondaryColor : null,
    brandPatientPages: row?.brandPatientPages ?? false,
    showPoweredBy: row?.showPoweredBy ?? true,
    phoneCodeList: phoneCodeListOr(row?.phoneCodeList),
    missionFileAccess: missionFileAccessOrDefault(row?.missionFileAccess),
    pushDetailLevel: pushDetailLevelOr(row?.pushDetailLevel),
    blockScreenshots: row?.blockScreenshots ?? DEFAULT_BLOCK_SCREENSHOTS,
    leadsDeletePatients: row?.leadsDeletePatients ?? DEFAULT_LEADS_DELETE_PATIENTS,
    anesthesiaLeadsEditLists: row?.anesthesiaLeadsEditLists ?? false,
    twoFactorResetPolicy: twoFactorResetPolicyOrDefault(row?.twoFactorResetPolicy),
    arabicMonthNames: isArabicMonthNames(row?.arabicMonthNames) ? row!.arabicMonthNames : "gulf",
    patientLanguagesOff: parsePatientLanguagesOff(row?.patientLanguagesOff),
    work: {
      workStyle: workStyleOr(row?.workStyle),
      missionWord: missionWordOr(row?.missionWord),
      cycleStartMonth: cycleStartMonthOr(row?.cycleStartMonth),
      timeZone: orgTimeZoneOr(row?.timeZone),
    },
    monthNames: monthNameSettingsOr(row?.monthNames),
    modulePreset: isModulePresetKey(row?.modulePreset) ? row!.modulePreset : null,
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

type Cache = { value: OrgProfile; at: number };
const TTL_MS = 60_000;
const g = globalThis as unknown as { __orgProfileCache?: Cache };

export async function getOrgProfile(): Promise<OrgProfile> {
  const cached = g.__orgProfileCache;
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const row = await db.query.organizationProfile.findFirst({
      where: eq(organizationProfile.id, PROFILE_ID),
    });
    const value = profileFromRow(row);
    g.__orgProfileCache = { value, at: Date.now() };
    // Every reader of a patient's language on this server follows the admin's switches (D23).
    setPatientLanguagesOff(value.patientLanguagesOff);
    return value;
  } catch (error) {
    // Table missing (migration not applied yet) or database down: show defaults
    // rather than failing the page. Don't cache, so it recovers on its own.
    console.error("[org] Could not read organization profile:", error);
    return cached?.value ?? profileFromRow(null);
  }
}

export function invalidateOrgProfile(): void {
  g.__orgProfileCache = undefined;
}

/** The organization's name as patients and staff should see it. */
export async function getOrgDisplayName(): Promise<string> {
  return (await getOrgProfile()).displayName;
}

export function logoUrls(profile: OrgProfile): PublicOrgProfile["logoUrls"] {
  if (!profile.logoHash || !profile.logoKeys) return null;
  const out = {} as Record<`${(typeof LOGO_SIZES)[number]}`, string>;
  for (const size of LOGO_SIZES) out[`${size}`] = `/api/org/logo/${size}?v=${profile.logoHash}`;
  return out;
}

export function toPublicProfile(
  profile: OrgProfile,
  staffDocumentVersions: PublicOrgProfile["staffDocumentVersions"] = {
    staff_terms: null,
    staff_privacy: null,
  },
): PublicOrgProfile {
  return {
    name: profile.name,
    displayName: profile.displayName,
    shortName: profile.shortName,
    contactEmail: profile.contactEmail,
    contactPhone: profile.contactPhone,
    website: profile.website,
    logoHash: profile.logoHash,
    logoUrls: logoUrls(profile),
    primaryColor: profile.primaryColor,
    secondaryColor: profile.secondaryColor,
    brandPatientPages: profile.brandPatientPages,
    showPoweredBy: profile.showPoweredBy,
    themeVersion: themeVersionOf(profile),
    ...(logoVariantUrls(profile) ? { logoVariants: logoVariantUrls(profile) } : {}),
    staffDocumentVersions,
    services: publicServiceUrls(),
    phoneCodeList: profile.phoneCodeList,
    blockScreenshots: profile.blockScreenshots,
    // Present only when not the default, so the profile is the same bytes as before (D22, D23).
    ...(profile.patientLanguagesOff.length > 0 ? { patientLanguagesOff: [...profile.patientLanguagesOff] } : {}),
    ...(profile.arabicMonthNames !== "gulf" ? { arabicMonthNames: profile.arabicMonthNames } : {}),
    monthNames: profile.monthNames,
  };
}

/**
 * The organisation's work settings (programs groundwork, PRG6): how it works, its word for
 * "mission", the month quarters start and its time zone. Nothing reads them yet (Phase 1, 2).
 */
export async function getOrgWorkSettings(): Promise<OrgWorkSettings> {
  return (await getOrgProfile()).work;
}

/** The admin Privacy Settings part of the profile. */
export function privacySettingsOf(profile: OrgProfile): OrgPrivacySettings {
  return {
    pushDetailLevel: profile.pushDetailLevel,
    blockScreenshots: profile.blockScreenshots,
    leadsDeletePatients: profile.leadsDeletePatients,
  };
}

/** An http(s) address from the environment, without a trailing slash, or null. */
function envUrl(name: string): string | null {
  const v = process.env[name]?.trim();
  if (!v || !/^(https?|wss?):\/\/[^\s]+$/i.test(v)) return null;
  return v.replace(/\/+$/, "");
}

/**
 * Where the app finds offline sync and video calls for this server. A production server
 * leaves out a plain http:// or ws:// address (lib/org/serviceAddress.ts).
 */
export function publicServiceUrls(): NonNullable<PublicOrgProfile["services"]> {
  return {
    powersync: servedAddress("PUBLIC_POWERSYNC_URL", envUrl("PUBLIC_POWERSYNC_URL")),
    livekit: servedAddress("NEXT_PUBLIC_LIVEKIT_URL", envUrl("NEXT_PUBLIC_LIVEKIT_URL")),
  };
}

/** Upsert the single profile row. Returns the fresh profile. */
export async function updateOrgProfile(patch: OrgProfilePatch, userId: string | null): Promise<OrgProfile> {
  await writeOrgProfile(db, patch, userId);
  invalidateOrgProfile();
  return getOrgProfile();
}

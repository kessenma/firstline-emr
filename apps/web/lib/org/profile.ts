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
  type PublicOrgProfile,
} from "@firstline/shared/org";
import {
  missionFileAccessOrDefault,
  type MissionFileAccess,
} from "@firstline/shared/media";
import { db } from "@/db";
import { organizationProfile, type OrganizationProfileRow } from "@/db/schema";

export const PROFILE_ID = 1;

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
  /** Who opens a mission's files besides its members and admins. */
  missionFileAccess: MissionFileAccess;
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
    missionFileAccess: missionFileAccessOrDefault(row?.missionFileAccess),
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
    staffDocumentVersions,
    services: publicServiceUrls(),
  };
}

/** An http(s) address from the environment, without a trailing slash, or null. */
function envUrl(name: string): string | null {
  const v = process.env[name]?.trim();
  if (!v || !/^(https?|wss?):\/\/[^\s]+$/i.test(v)) return null;
  return v.replace(/\/+$/, "");
}

/** Where the app finds offline sync and video calls for this server. */
export function publicServiceUrls(): NonNullable<PublicOrgProfile["services"]> {
  return {
    powersync: envUrl("PUBLIC_POWERSYNC_URL"),
    livekit: envUrl("NEXT_PUBLIC_LIVEKIT_URL"),
  };
}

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
  missionFileAccess: MissionFileAccess;
}>;

/** Upsert the single profile row. Returns the fresh profile. */
export async function updateOrgProfile(patch: OrgProfilePatch, userId: string | null): Promise<OrgProfile> {
  const values = { ...patch, updatedBy: userId, updatedAt: new Date() };
  await db
    .insert(organizationProfile)
    .values({ id: PROFILE_ID, ...values })
    .onConflictDoUpdate({ target: organizationProfile.id, set: values });
  invalidateOrgProfile();
  return getOrgProfile();
}

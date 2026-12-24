// apps/web/components/org/OrgProvider.tsx
"use client"

// The organization's public profile for client components. The root layout
// reads it on the server (lib/org) and passes it in, so pages render with the
// right name and logo on first paint.

import { createContext, useContext, type ReactNode } from "react"
import type { PublicOrgProfile } from "@firstline/shared/org"
import { BRAND_NAME } from "@firstline/shared/constants"
import { setPatientDraftLanguages, setPatientLanguagesOff } from "@firstline/shared/constants/patientDraftLanguages"

export const DEFAULT_ORG_PROFILE: PublicOrgProfile = {
  name: null,
  displayName: BRAND_NAME,
  shortName: BRAND_NAME,
  contactEmail: null,
  contactPhone: null,
  website: null,
  logoHash: null,
  logoUrls: null,
  primaryColor: null,
  secondaryColor: null,
  brandPatientPages: false,
  showPoweredBy: true,
  staffDocumentVersions: { staff_terms: null, staff_privacy: null },
}

const OrgContext = createContext<PublicOrgProfile>(DEFAULT_ORG_PROFILE)

export function OrgProvider({ profile, children }: { profile: PublicOrgProfile; children: ReactNode }) {
  // Draft patient languages (docs/features/languages): the browser learns here which ones the
  // server has switched on, before any patient page below reads a language. Absent means none.
  // On the server this call does nothing: there the environment decides.
  setPatientDraftLanguages(profile.patientDraftLanguages)
  // Machine-written patient languages an admin switched off (D23). Absent: all on.
  setPatientLanguagesOff(profile.patientLanguagesOff ?? [])
  return <OrgContext.Provider value={profile}>{children}</OrgContext.Provider>
}

export function useOrg(): PublicOrgProfile {
  return useContext(OrgContext)
}

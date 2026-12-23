// Docs: https://docs.firstline.care/admin/organization/
// apps/web/components/adminDashboard/sections/organization/OrganizationProfileViewModel.ts
"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  contrastWarnings,
  normalizeHex,
  phoneCodeListOr,
  type PhoneCodeList,
  type PublicOrgProfile,
} from "@firstline/shared/org"
import { DEFAULT_MISSION_FILE_ACCESS, type MissionFileAccess } from "@firstline/shared/media"
import { DEFAULT_TWO_FACTOR_RESET_POLICY, type TwoFactorResetPolicy } from "@firstline/shared/2fa"
import { useToast } from "@/components/hooks/useToast"
import { AdminApiError, useAdminApi } from "./useAdminApi"

export interface AdminOrgProfile {
  name: string | null
  displayName: string
  shortName: string
  legalName: string | null
  address: string | null
  contactEmail: string | null
  contactPhone: string | null
  website: string | null
  logoHash: string | null
  logoUrls: PublicOrgProfile["logoUrls"]
  primaryColor: string | null
  secondaryColor: string | null
  brandPatientPages: boolean
  showPoweredBy: boolean
  phoneCodeList: PhoneCodeList
  missionFileAccess: MissionFileAccess
  /** Absent from servers older than the setting. */
  twoFactorResetPolicy?: TwoFactorResetPolicy
  updatedAt: string | null
  updatedByName: string | null
}

interface ProfileResponse {
  profile: AdminOrgProfile
  suggestedColors: string[]
  documentsWithOldDetails: number
}

export type DetailsForm = {
  name: string
  shortName: string
  legalName: string
  address: string
  contactEmail: string
  contactPhone: string
  website: string
}

const EMPTY_DETAILS: DetailsForm = {
  name: "",
  shortName: "",
  legalName: "",
  address: "",
  contactEmail: "",
  contactPhone: "",
  website: "",
}

export type ColorsForm = {
  primaryColor: string
  secondaryColor: string
  brandPatientPages: boolean
  showPoweredBy: boolean
}

export const QUERY_KEY = ["admin-org-profile"]

export function useOrganizationProfileViewModel() {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => call<ProfileResponse>("/api/admin/GET/org-profile"),
    enabled: ready,
  })
  const data = query.data

  const [details, setDetails] = useState<DetailsForm>(EMPTY_DETAILS)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [colors, setColors] = useState<ColorsForm>({
    primaryColor: "",
    secondaryColor: "",
    brandPatientPages: false,
    showPoweredBy: true,
  })
  const [missionFileAccess, setMissionFileAccess] = useState<MissionFileAccess>(DEFAULT_MISSION_FILE_ACCESS)
  const [twoFactorResetPolicy, setTwoFactorResetPolicy] = useState<TwoFactorResetPolicy>(
    DEFAULT_TWO_FACTOR_RESET_POLICY,
  )
  const [suggested, setSuggested] = useState<string[]>([])
  const [paddedNotice, setPaddedNotice] = useState(false)

  useEffect(() => {
    if (!data) return
    const p = data.profile
    setDetails({
      name: p.name ?? "",
      shortName: p.shortName && p.shortName !== p.displayName ? p.shortName : "",
      legalName: p.legalName ?? "",
      address: p.address ?? "",
      contactEmail: p.contactEmail ?? "",
      contactPhone: p.contactPhone ?? "",
      website: p.website ?? "",
    })
    setColors({
      primaryColor: p.primaryColor ?? "",
      secondaryColor: p.secondaryColor ?? "",
      brandPatientPages: p.brandPatientPages,
      showPoweredBy: p.showPoweredBy,
    })
    setMissionFileAccess(p.missionFileAccess ?? DEFAULT_MISSION_FILE_ACCESS)
    setTwoFactorResetPolicy(p.twoFactorResetPolicy ?? DEFAULT_TWO_FACTOR_RESET_POLICY)
    setSuggested(data.suggestedColors)
  }, [data])

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY })

  const toastError = (error: unknown) =>
    setToast({
      title: "Not saved",
      description: error instanceof Error ? error.message : "Something went wrong.",
      variant: "destructive",
    })

  const saveDetails = useMutation({
    mutationFn: () => {
      const body: Record<string, string | null> = {}
      for (const [k, v] of Object.entries(details)) body[k] = v.trim() === "" ? null : v
      return call<{ documentsWithOldDetails: number }>("/api/admin/POST/org-profile", {
        method: "POST",
        body: JSON.stringify(body),
      })
    },
    onSuccess: () => {
      setErrors({})
      setToast({ title: "Saved", description: "Organization details saved.", variant: "success" })
      refresh()
    },
    onError: (error) => {
      if (error instanceof AdminApiError && error.body?.errors) setErrors(error.body.errors)
      toastError(error)
    },
  })

  const normalizedColors = useMemo(
    () => ({
      primary: colors.primaryColor ? normalizeHex(colors.primaryColor) : null,
      secondary: colors.secondaryColor ? normalizeHex(colors.secondaryColor) : null,
    }),
    [colors.primaryColor, colors.secondaryColor],
  )
  const warnings = useMemo(
    () => contrastWarnings(normalizedColors.primary, normalizedColors.secondary),
    [normalizedColors],
  )

  const saveColors = useMutation({
    mutationFn: () =>
      call("/api/admin/POST/org-profile", {
        method: "POST",
        body: JSON.stringify({
          primaryColor: colors.primaryColor.trim() || null,
          secondaryColor: colors.secondaryColor.trim() || null,
          brandPatientPages: colors.brandPatientPages,
          showPoweredBy: colors.showPoweredBy,
        }),
      }),
    onSuccess: () => {
      setErrors({})
      setToast({ title: "Saved", description: "Colors and patient page settings saved.", variant: "success" })
      refresh()
    },
    onError: (error) => {
      if (error instanceof AdminApiError && error.body?.errors) setErrors(error.body.errors)
      toastError(error)
    },
  })

  const saveMissionFiles = useMutation({
    mutationFn: () =>
      call("/api/admin/POST/org-profile", {
        method: "POST",
        body: JSON.stringify({ missionFileAccess }),
      }),
    onSuccess: () => {
      setToast({ title: "Saved", description: "Mission file setting saved.", variant: "success" })
      refresh()
    },
    onError: toastError,
  })

  const saveTwoFactorResets = useMutation({
    mutationFn: () =>
      call("/api/admin/POST/org-profile", {
        method: "POST",
        body: JSON.stringify({ twoFactorResetPolicy }),
      }),
    onSuccess: () => {
      setToast({ title: "Saved", description: "Two-factor reset setting saved.", variant: "success" })
      refresh()
    },
    onError: toastError,
  })

  const uploadLogo = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append("file", file)
      return call<{ padded: boolean; suggestedColors: string[] }>("/api/admin/POST/org-logo", {
        method: "POST",
        body: form,
      })
    },
    onSuccess: (res) => {
      setPaddedNotice(res.padded)
      setSuggested(res.suggestedColors)
      setToast({ title: "Logo uploaded", description: "Patient pages show it within a minute.", variant: "success" })
      refresh()
    },
    onError: toastError,
  })

  const removeLogo = useMutation({
    mutationFn: () => call("/api/admin/POST/org-logo", { method: "DELETE" }),
    onSuccess: () => {
      setPaddedNotice(false)
      setSuggested([])
      setToast({ title: "Logo removed", description: "Pages show the Firstline mark again.", variant: "success" })
      refresh()
    },
    onError: toastError,
  })

  // Phones' offline code list (Q93): saved as soon as it is picked.
  const savePhoneCodeList = useMutation({
    mutationFn: (phoneCodeList: PhoneCodeList) =>
      call("/api/admin/POST/org-profile", {
        method: "POST",
        body: JSON.stringify({ phoneCodeList }),
      }),
    onSuccess: () => {
      setToast({
        title: "Saved",
        description: "Phones pick up the code list the next time they reach the server.",
        variant: "success",
      })
      refresh()
    },
    onError: toastError,
  })

  const republish = useMutation({
    mutationFn: () =>
      call<{ count: number }>("/api/admin/POST/legal-documents", {
        method: "POST",
        body: JSON.stringify({ action: "republish" }),
      }),
    onSuccess: (res) => {
      setToast({
        title: "Published again",
        description: `${res.count} document${res.count === 1 ? "" : "s"} now use the new details.`,
        variant: "success",
      })
      refresh()
      queryClient.invalidateQueries({ queryKey: ["admin-legal-documents"] })
    },
    onError: toastError,
  })

  return {
    loading: query.isLoading,
    loadError: query.error instanceof Error ? query.error.message : null,
    profile: data?.profile ?? null,
    documentsWithOldDetails: data?.documentsWithOldDetails ?? 0,
    details,
    setDetail: (key: keyof DetailsForm, value: string) => setDetails((d) => ({ ...d, [key]: value })),
    errors,
    saveDetails: () => saveDetails.mutate(),
    savingDetails: saveDetails.isPending,
    colors,
    setColors: (patch: Partial<ColorsForm>) => setColors((c) => ({ ...c, ...patch })),
    normalizedColors,
    warnings,
    saveColors: () => saveColors.mutate(),
    savingColors: saveColors.isPending,
    missionFileAccess,
    setMissionFileAccess,
    missionFileAccessChanged: !!data && missionFileAccess !== data.profile.missionFileAccess,
    saveMissionFiles: () => saveMissionFiles.mutate(),
    savingMissionFiles: saveMissionFiles.isPending,
    twoFactorResetPolicy,
    setTwoFactorResetPolicy,
    twoFactorResetPolicyChanged:
      !!data && twoFactorResetPolicy !== (data.profile.twoFactorResetPolicy ?? DEFAULT_TWO_FACTOR_RESET_POLICY),
    saveTwoFactorResets: () => saveTwoFactorResets.mutate(),
    savingTwoFactorResets: saveTwoFactorResets.isPending,
    suggested,
    paddedNotice,
    uploadLogo: (file: File) => uploadLogo.mutate(file),
    uploadingLogo: uploadLogo.isPending,
    removeLogo: () => removeLogo.mutate(),
    removingLogo: removeLogo.isPending,
    republish: () => republish.mutate(),
    republishing: republish.isPending,
    phoneCodeList: savePhoneCodeList.isPending
      ? (savePhoneCodeList.variables as PhoneCodeList)
      : phoneCodeListOr(data?.profile.phoneCodeList),
    setPhoneCodeList: (list: PhoneCodeList) => savePhoneCodeList.mutate(list),
    savingPhoneCodeList: savePhoneCodeList.isPending,
  }
}

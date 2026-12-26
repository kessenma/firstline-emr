// Docs: https://docs.firstline.care/admin/organization/
// apps/web/components/adminDashboard/sections/organization/AppearanceViewModel.ts
//
// Admin › Organization › Appearance (design-system plan D9, Phase 5b): the logo, the two
// organization colours and "Use these colors on patient pages", with a preview of the colours
// on Firstline's own components. Same API and columns as Organization Profile
// (GET/POST /api/admin/{GET,POST}/org-profile, /api/admin/POST/org-logo).
"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { normalizeHex, orgTheme, type OrgThemeWarning } from "@firstline/shared/org"
import { useToast } from "@/components/hooks/useToast"
import { AdminApiError, useAdminApi } from "./useAdminApi"
import { QUERY_KEY, type AdminOrgProfile } from "./OrganizationProfileViewModel"

interface ProfileResponse {
  profile: AdminOrgProfile
  suggestedColors: string[]
}

export type AppearanceForm = {
  primaryColor: string
  secondaryColor: string
  brandPatientPages: boolean
}

const EMPTY_FORM: AppearanceForm = { primaryColor: "", secondaryColor: "", brandPatientPages: false }

/** Same picks, same warnings: the admin already confirmed these. */
export function warningsKey(warnings: OrgThemeWarning[]): string {
  return warnings.map((w) => `${w.color}:${w.status}:${w.value}`).join("|")
}

export function useAppearanceViewModel() {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => call<ProfileResponse>("/api/admin/GET/org-profile"),
    enabled: ready,
  })
  const data = query.data

  const [form, setForm] = useState<AppearanceForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [suggested, setSuggested] = useState<string[]>([])
  const [paddedNotice, setPaddedNotice] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (!data) return
    const p = data.profile
    setForm({
      primaryColor: p.primaryColor ?? "",
      secondaryColor: p.secondaryColor ?? "",
      brandPatientPages: p.brandPatientPages,
    })
    setSuggested(data.suggestedColors)
  }, [data])

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY })

  const toastError = (error: unknown) =>
    setToast({
      title: "Not saved",
      description: error instanceof Error ? error.message : "Something went wrong.",
      variant: "destructive",
    })

  const normalized = useMemo(
    () => ({
      primary: form.primaryColor ? normalizeHex(form.primaryColor) : null,
      secondary: form.secondaryColor ? normalizeHex(form.secondaryColor) : null,
    }),
    [form.primaryColor, form.secondaryColor],
  )
  // Contrast notes and warnings for both modes come from the shared theme code (orgTheme).
  const theme = useMemo(() => orgTheme(normalized.primary, normalized.secondary), [normalized])

  const savedPrimary = data?.profile.primaryColor ?? null
  const savedSecondary = data?.profile.secondaryColor ?? null
  const savedWarnings = useMemo(
    () => warningsKey(orgTheme(savedPrimary, savedSecondary).warnings),
    [savedPrimary, savedSecondary],
  )

  const save = useMutation({
    mutationFn: () =>
      call("/api/admin/POST/org-profile", {
        method: "POST",
        body: JSON.stringify({
          primaryColor: form.primaryColor.trim() || null,
          secondaryColor: form.secondaryColor.trim() || null,
          brandPatientPages: form.brandPatientPages,
        }),
      }),
    onSuccess: () => {
      setErrors({})
      setConfirming(false)
      setToast({ title: "Saved", description: "Colors and patient page setting saved.", variant: "success" })
      refresh()
    },
    onError: (error) => {
      setConfirming(false)
      if (error instanceof AdminApiError && error.body?.errors) setErrors(error.body.errors)
      toastError(error)
    },
  })

  const uploadLogo = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData()
      body.append("file", file)
      return call<{ padded: boolean; suggestedColors: string[] }>("/api/admin/POST/org-logo", {
        method: "POST",
        body,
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

  const changed =
    !!data &&
    (form.primaryColor.trim() !== (savedPrimary ?? "") ||
      form.secondaryColor.trim() !== (savedSecondary ?? "") ||
      form.brandPatientPages !== data.profile.brandPatientPages)

  return {
    loading: query.isLoading,
    loadError: query.error instanceof Error ? query.error.message : null,
    profile: data?.profile ?? null,
    form,
    setForm: (patch: Partial<AppearanceForm>) => setForm((f) => ({ ...f, ...patch })),
    /** "Use Firstline's colors": clears both picks (saved with Save). */
    reset: () => setForm((f) => ({ ...f, primaryColor: "", secondaryColor: "" })),
    normalized,
    theme,
    errors,
    changed,
    /** Save; asks first when a colour is close to a status colour (Q18) that wasn't saved before. */
    save: () => {
      if (theme.warnings.length > 0 && warningsKey(theme.warnings) !== savedWarnings) setConfirming(true)
      else save.mutate()
    },
    confirming,
    confirmSave: () => save.mutate(),
    cancelConfirm: () => setConfirming(false),
    saving: save.isPending,
    suggested,
    paddedNotice,
    uploadLogo: (file: File) => uploadLogo.mutate(file),
    uploadingLogo: uploadLogo.isPending,
    removeLogo: () => removeLogo.mutate(),
    removingLogo: removeLogo.isPending,
  }
}

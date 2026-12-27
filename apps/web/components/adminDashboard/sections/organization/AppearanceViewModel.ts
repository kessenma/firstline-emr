// Docs: https://docs.firstline.care/admin/organization/
// apps/web/components/adminDashboard/sections/organization/AppearanceViewModel.ts
//
// Admin › Organization › Appearance (design-system plan D9, Phases 5b and 9): three logos
// (square, wide, for dark backgrounds), the two organization colours and "Use these colors on
// patient pages", with a preview of the colours on Firstline's own components. Staff pages and
// the phone follow saved colours automatically (Q9). Same API and columns as Organization
// Profile (GET/POST /api/admin/{GET,POST}/org-profile, /api/admin/POST/org-logo?variant=).
"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { normalizeHex, orgTheme, type OrgThemeWarning, type PublicOrgProfile } from "@firstline/shared/org"
import { useToast } from "@/components/hooks/useToast"
import { AdminApiError, useAdminApi } from "./useAdminApi"
import { QUERY_KEY, type AdminOrgProfile } from "./OrganizationProfileViewModel"

interface ProfileResponse {
  profile: AdminOrgProfile & { logoVariants?: PublicOrgProfile["logoVariants"] | null }
  suggestedColors: string[]
}

/** The three logo slots (Q8). `square` is the logo every server already had. */
export type LogoSlot = "square" | "wide" | "dark"

/** The upload/remove address for one slot. */
export function logoRoute(slot: LogoSlot): string {
  return slot === "square" ? "/api/admin/POST/org-logo" : `/api/admin/POST/org-logo?variant=${slot}`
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
  const [wideNotice, setWideNotice] = useState(false)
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
    mutationFn: ({ file, slot }: { file: File; slot: LogoSlot }) => {
      const body = new FormData()
      body.append("file", file)
      return call<{ padded?: boolean; notWide?: boolean; suggestedColors?: string[] }>(logoRoute(slot), {
        method: "POST",
        body,
      })
    },
    onSuccess: (res, { slot }) => {
      if (slot === "square") {
        setPaddedNotice(!!res.padded)
        setSuggested(res.suggestedColors ?? [])
      }
      if (slot === "wide") setWideNotice(!!res.notWide)
      setToast({ title: "Logo uploaded", description: "Pages and phones show it within a minute.", variant: "success" })
      refresh()
    },
    onError: toastError,
  })

  const removeLogo = useMutation({
    mutationFn: (slot: LogoSlot) => call(logoRoute(slot), { method: "DELETE" }),
    onSuccess: (_res, slot) => {
      if (slot === "square") {
        setPaddedNotice(false)
        setSuggested([])
      }
      if (slot === "wide") setWideNotice(false)
      setToast({
        title: "Logo removed",
        description: slot === "square" ? "Pages show the Firstline mark again." : "Pages use the square logo there again.",
        variant: "success",
      })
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
    /**
     * "Reset to Firstline defaults": clears both picks; Save applies it everywhere (staff pages,
     * phones, and patient pages if switched on). Logos stay until removed one by one.
     */
    reset: () => setForm((f) => ({ ...f, primaryColor: "", secondaryColor: "" })),
    /** True when the form has no colours but the saved profile has (a reset waiting for Save). */
    resetPending: !!data && !form.primaryColor && !form.secondaryColor && !!(savedPrimary || savedSecondary),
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
    wideNotice,
    logoVariants: data?.profile.logoVariants ?? null,
    uploadLogo: (file: File, slot: LogoSlot = "square") => uploadLogo.mutate({ file, slot }),
    /** The slot being uploaded, or null. */
    uploadingLogo: uploadLogo.isPending ? uploadLogo.variables?.slot ?? null : null,
    removeLogo: (slot: LogoSlot = "square") => removeLogo.mutate(slot),
    /** The slot being removed, or null. */
    removingLogo: removeLogo.isPending ? removeLogo.variables ?? null : null,
  }
}

// apps/web/components/adminDashboard/sections/privacy-settings/PrivacySettingsViewModel.ts
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  DEFAULT_PRIVACY_SETTINGS,
  type OrgPrivacySettings,
  type PrivacySettingsResponse,
} from "@firstline/shared/org"
import { useToast } from "@/components/hooks/useToast"
import { useAdminApi } from "../organization/useAdminApi"

export const PRIVACY_SETTINGS_QUERY_KEY = ["admin-privacy-settings"]

export function usePrivacySettingsViewModel() {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: PRIVACY_SETTINGS_QUERY_KEY,
    queryFn: () => call<PrivacySettingsResponse>("/api/admin/GET/privacy-settings"),
    enabled: ready,
  })

  const save = useMutation({
    mutationFn: (patch: Partial<OrgPrivacySettings>) =>
      call<PrivacySettingsResponse>("/api/admin/POST/privacy-settings", {
        method: "POST",
        body: JSON.stringify(patch),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(PRIVACY_SETTINGS_QUERY_KEY, data)
      setToast({ title: "Saved", description: "The setting applies to everyone in your organization.", variant: "success" })
    },
    onError: (error) =>
      setToast({
        title: "Not changed",
        description: error instanceof Error ? error.message : "Something went wrong.",
        variant: "destructive",
      }),
  })

  const stored = query.data?.settings ?? DEFAULT_PRIVACY_SETTINGS
  // While a save runs, show the value being saved.
  const settings: OrgPrivacySettings = save.isPending ? { ...stored, ...save.variables } : stored

  return {
    loading: !ready || query.isLoading,
    loadError: query.error instanceof Error ? query.error.message : null,
    settings,
    saving: save.isPending,
    save: (patch: Partial<OrgPrivacySettings>) => save.mutate(patch),
  }
}

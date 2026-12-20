// apps/web/components/adminDashboard/sections/beta-features/BetaFeaturesViewModel.ts
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import type {
  BetaFeatureState,
  BetaFeaturesResponse,
  SetBetaFeatureRequest,
} from "@firstline/shared/beta-features"
import { useToast } from "@/components/hooks/useToast"
import { useAdminApi } from "../organization/useAdminApi"

export const BETA_FEATURES_QUERY_KEY = ["admin-beta-features"]

/** "Switched on by Amira Haddad on 19 Dec 2026, 14:05", or null while it was never switched. */
export function lastChangeLine(feature: BetaFeatureState): string | null {
  if (!feature.changedAt) return null
  const when = new Date(feature.changedAt)
  if (Number.isNaN(when.getTime())) return null
  const date = when.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
  const time = when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  const who = feature.changedByName ? ` by ${feature.changedByName}` : ""
  return `Switched ${feature.enabled ? "on" : "off"}${who} on ${date}, ${time}`
}

export function useBetaFeaturesViewModel() {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()
  const router = useRouter()

  const query = useQuery({
    queryKey: BETA_FEATURES_QUERY_KEY,
    queryFn: () => call<BetaFeaturesResponse>("/api/admin/GET/beta-features"),
    enabled: ready,
  })

  const change = useMutation({
    mutationFn: (request: SetBetaFeatureRequest) =>
      call<BetaFeaturesResponse>("/api/admin/POST/beta-features", {
        method: "POST",
        body: JSON.stringify(request),
      }),
    onSuccess: (data, request) => {
      queryClient.setQueryData(BETA_FEATURES_QUERY_KEY, data)
      // The page's own copy of the organization profile lists what is on (app/layout.tsx):
      // read it again, so this tab shows or hides the feature without a reload.
      router.refresh()
      const feature = data.features.find((f) => f.key === request.key)
      setToast({
        title: request.enabled ? "Switched on" : "Switched off",
        description: `${feature?.title ?? "The feature"} is now ${request.enabled ? "on" : "off"} for everyone.`,
        variant: "success",
      })
    },
    onError: (error) =>
      setToast({
        title: "Not changed",
        description: error instanceof Error ? error.message : "Something went wrong.",
        variant: "destructive",
      }),
  })

  return {
    loading: !ready || query.isLoading,
    loadError: query.error instanceof Error ? query.error.message : null,
    features: query.data?.features ?? [],
    /** The key being switched right now, so only its switch waits. */
    changingKey: change.isPending ? (change.variables?.key ?? null) : null,
    setEnabled: (key: string, enabled: boolean) => change.mutate({ key, enabled }),
  }
}

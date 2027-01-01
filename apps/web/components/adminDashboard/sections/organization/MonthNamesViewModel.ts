// apps/web/components/adminDashboard/sections/organization/MonthNamesViewModel.ts
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  DEFAULT_MONTH_NAME_SETTINGS,
  mergeMonthNames,
  type MonthNameSettings,
  type MonthNamesPatch,
  type MonthNamesResponse,
} from "@firstline/shared/patient-utils"
import { useToast } from "@/components/hooks/useToast"
import { useAdminApi } from "./useAdminApi"

export const MONTH_NAMES_QUERY_KEY = ["admin-month-names"]

/** Which month names each form's date field shows by default (open-prs board PR-Q20). */
export function useMonthNamesViewModel() {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: MONTH_NAMES_QUERY_KEY,
    queryFn: () => call<MonthNamesResponse>("/api/admin/GET/month-names"),
    enabled: ready,
  })

  const save = useMutation({
    mutationFn: (patch: MonthNamesPatch) =>
      call<MonthNamesResponse>("/api/admin/POST/month-names", {
        method: "POST",
        body: JSON.stringify(patch),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(MONTH_NAMES_QUERY_KEY, data)
      setToast({ title: "Saved", description: "Forms opened from now on show these month names.", variant: "success" })
    },
    onError: (error) =>
      setToast({
        title: "Not changed",
        description: error instanceof Error ? error.message : "Something went wrong.",
        variant: "destructive",
      }),
  })

  const stored = query.data?.settings ?? DEFAULT_MONTH_NAME_SETTINGS
  // While a save runs, show the value being saved.
  const settings: MonthNameSettings =
    save.isPending && save.variables ? mergeMonthNames(stored, save.variables) : stored

  return {
    loading: !ready || query.isLoading,
    loadError: query.error instanceof Error ? query.error.message : null,
    settings,
    saving: save.isPending,
    save: (patch: MonthNamesPatch) => save.mutate(patch),
  }
}

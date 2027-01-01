// Docs: https://docs.firstline.care/admin/modules/
// apps/web/components/adminDashboard/sections/modules/ModulesViewModel.ts
//
// Admin → Modules (docs/features/org-modules/README.md, Phase 1): the module switches, the preset
// and what each preset would change. Same calls as the phone's section.
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import {
  modulePreset,
  orgModule,
  type ModulePresetKey,
  type ModulesAdminResponse,
  type ModulesPostRequest,
} from "@firstline/shared/modules"
import { useToast } from "@/components/hooks/useToast"
import { useAdminApi } from "../organization/useAdminApi"
import { SETUP_CHECKLIST_KEY } from "../../setup-checklist/SetupChecklistViewModel"

export const MODULES_QUERY_KEY = ["admin-modules"]

/** The toast after a change: what is now true for everyone. */
export function changedToast(request: ModulesPostRequest): { title: string; description: string } {
  if ("preset" in request) {
    const title = modulePreset(request.preset)?.title ?? "The preset"
    return {
      title: "Preset applied",
      description: `${title}: the switches below are set for everyone. It can take a minute to reach other screens.`,
    }
  }
  if ("field" in request) {
    return {
      title: request.inUse ? "Field in use" : "Field not in use",
      description: request.inUse
        ? "Its specialties are offered in every picker. It can take a minute to reach other screens."
        : "Its names are no longer offered. People and patients keep the names they hold.",
    }
  }
  const name = orgModule(request.key)?.title ?? "The module"
  return {
    title: request.enabled ? "Switched on" : "Switched off",
    description: `${name} is now ${request.enabled ? "on" : "off"} for everyone. Nothing recorded is removed.`,
  }
}

export function useModulesViewModel() {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()
  const router = useRouter()

  const query = useQuery({
    queryKey: MODULES_QUERY_KEY,
    queryFn: () => call<ModulesAdminResponse>("/api/admin/GET/modules"),
    enabled: ready,
  })

  const change = useMutation({
    mutationFn: (request: ModulesPostRequest) =>
      call<ModulesAdminResponse>("/api/admin/POST/modules", {
        method: "POST",
        body: JSON.stringify(request),
      }),
    onSuccess: (data, request) => {
      queryClient.setQueryData(MODULES_QUERY_KEY, data)
      // The setup checklist shows the preset step done once one is applied.
      void queryClient.invalidateQueries({ queryKey: SETUP_CHECKLIST_KEY })
      // The page's own copy of the organization profile lists what is on (app/layout.tsx):
      // read it again, so this tab shows or hides the module without a reload.
      router.refresh()
      setToast({ ...changedToast(request), variant: "success" })
    },
    onError: (error) =>
      setToast({
        title: "Not changed",
        description: error instanceof Error ? error.message : "Something went wrong.",
        variant: "destructive",
      }),
  })

  const pending = change.isPending ? change.variables : undefined
  return {
    loading: !ready || query.isLoading,
    loadError: query.error instanceof Error ? query.error.message : null,
    data: query.data ?? null,
    /** The module being switched right now, so only its switch waits. */
    changingKey: pending && "key" in pending ? pending.key : null,
    /** The specialty field being changed right now. */
    changingField: pending && "field" in pending ? pending.field : null,
    /** The preset being applied right now. */
    applyingPreset: pending && "preset" in pending ? (pending.preset as ModulePresetKey) : null,
    setEnabled: (key: string, enabled: boolean) => change.mutate({ key, enabled }),
    applyPreset: (preset: ModulePresetKey) => change.mutate({ preset }),
    setFieldInUse: (field: string, inUse: boolean) => change.mutate({ field, inUse }),
  }
}

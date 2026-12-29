// Docs: https://docs.firstline.care/admin/anesthesia-settings/
// apps/web/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsViewModel.ts
// What an admin sets for the anesthesia record (plan, Admin): which clearances a patient needs
// before surgery, which table of local anesthetic limits is used, the drug pick list and the
// case templates. Loads and saves through the anesthesia routes; the drafts, their checks and
// every sentence shown come from @firstline/shared/anesthesia.
//
// The two lists, their saves and their History are the shared editor model (listsEditor.ts),
// the same one a mission's Anesthesia settings page uses. This file adds what only an admin
// has: the clearances, the limit table, and the switch that lets a mission's anesthesia lead
// change the two lists (round 2, D22), saved with the organization's profile.
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  LEADS_SWITCH_NOT_SAVED,
  LEADS_SWITCH_SAVED_OFF,
  LEADS_SWITCH_SAVED_ON,
  type ClearanceSettingResponse,
  type LimitTableChoiceInput,
  type LimitTableResponse,
  type SurgeryClearanceRule,
} from "@firstline/shared/anesthesia"
import { useToast } from "@/components/hooks/useToast"
import { callJson as call, useListsEditor } from "./listsEditor"

const KEYS = {
  clearance: ["anesthesia-admin", "clearance-setting"],
  limitTable: ["anesthesia-admin", "limit-table"],
} as const

const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.")

/** "Amira Haddad, 19 Dec 2026, 14:05" for a "who and when" line; null without a time. */
export function whoAndWhen(name: string | null | undefined, at: string | null | undefined): string | null {
  if (!at) return null
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return null
  const date = when.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
  const time = when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  return `${name ? `${name}, ` : ""}${date}, ${time}`
}

export function useAnesthesiaSettingsViewModel() {
  const { setToast } = useToast()
  const queryClient = useQueryClient()
  // The two lists, their saves and their History. On a demo some parts are shown without their
  // controls (lib/demo/adminSections.ts).
  const lists = useListsEditor()
  const failed = (error: unknown) => setToast({ title: "Not saved", description: message(error), variant: "destructive" })
  const saved = (description: string) => setToast({ title: "Saved", description, variant: "success" })

  const clearance = useQuery({ queryKey: KEYS.clearance, queryFn: () => call<ClearanceSettingResponse>("/api/anesthesia/clearance-setting") })
  const limitTable = useQuery({ queryKey: KEYS.limitTable, queryFn: () => call<LimitTableResponse>("/api/anesthesia/limit-table") })

  const setClearance = useMutation({
    mutationFn: (rule: SurgeryClearanceRule) => call<ClearanceSettingResponse>("/api/anesthesia/clearance-setting", { rule }),
    onSuccess: (data) => {
      queryClient.setQueryData(KEYS.clearance, data)
      saved("The clearances needed before surgery are changed for everyone. It can take a minute to reach other screens.")
    },
    onError: failed,
  })

  const chooseLimitTable = useMutation({
    mutationFn: (choice: LimitTableChoiceInput) => call<LimitTableResponse>("/api/anesthesia/limit-table", choice),
    onSuccess: (data) => {
      queryClient.setQueryData(KEYS.limitTable, data)
      saved(data.current?.tableId ? "The table is picked." : "The check is off.")
    },
    onError: failed,
  })

  // The switch is a field of the organization's profile. What it is now is read back from the
  // server (the History route's `about`), never kept here.
  const setLeadsSwitch = useMutation({
    mutationFn: async (on: boolean) => {
      await call("/api/admin/POST/org-profile", { anesthesiaLeadsEditLists: on })
      await lists.refreshAbout()
      return on
    },
    onSuccess: (on) => saved(on ? LEADS_SWITCH_SAVED_ON : LEADS_SWITCH_SAVED_OFF),
    onError: () => setToast({ title: "Not saved", description: LEADS_SWITCH_NOT_SAVED, variant: "destructive" }),
  })

  const loadError = [clearance.error, limitTable.error, lists.listsError].find(Boolean)

  return {
    loading: clearance.isLoading || limitTable.isLoading || lists.listsLoading,
    loadError: loadError ? message(loadError) : null,
    demo: lists.demo,
    clearance: clearance.data ?? null,
    limitChoice: limitTable.data?.current ?? null,
    drugs: lists.drugs,
    templates: lists.templates,
    setClearance: (rule: SurgeryClearanceRule) => setClearance.mutate(rule),
    savingClearance: setClearance.isPending,
    chooseLimitTable: (choice: LimitTableChoiceInput) => chooseLimitTable.mutateAsync(choice).catch(() => null),
    savingLimitTable: chooseLimitTable.isPending,
    saveDrugs: lists.saveDrugs,
    savingDrugs: lists.savingDrugs,
    saveTemplates: lists.saveTemplates,
    savingTemplates: lists.savingTemplates,
    locked: lists.locked,
    history: lists.history,
    /** The leads' switch as the server says it stands; null while that is not known. */
    leadsMayChange: lists.about ? lists.about.leadsMayChange : null,
    setLeadsSwitch: (on: boolean) => setLeadsSwitch.mutate(on),
    savingLeadsSwitch: setLeadsSwitch.isPending,
  }
}

export type AnesthesiaSettingsViewModel = ReturnType<typeof useAnesthesiaSettingsViewModel>

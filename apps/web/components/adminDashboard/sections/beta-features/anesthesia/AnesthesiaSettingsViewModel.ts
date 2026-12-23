// Docs: https://docs.firstline.care/admin/anesthesia-settings/
// apps/web/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsViewModel.ts
// What an admin sets for the anesthesia record (plan, Admin): which clearances a patient needs
// before surgery, which table of local anesthetic limits is used, the drug pick list and the
// case templates. Loads and saves through the anesthesia routes; the drafts, their checks and
// every sentence shown come from @firstline/shared/anesthesia.
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  CaseTemplateInput,
  ClearanceSettingResponse,
  DrugListInput,
  DrugListResponse,
  LimitTableChoiceInput,
  LimitTableResponse,
  SurgeryClearanceRule,
  TemplatesResponse,
} from "@firstline/shared/anesthesia"
import { useDemo } from "@/components/demo/useDemo"
import { useToast } from "@/components/hooks/useToast"

const KEYS = {
  clearance: ["anesthesia-admin", "clearance-setting"],
  limitTable: ["anesthesia-admin", "limit-table"],
  drugs: ["anesthesia-admin", "drug-list"],
  templates: ["anesthesia-admin", "templates"],
} as const

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...(body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  })
  const data = (await res.json().catch(() => null)) as { error?: string; details?: string[] } | null
  if (!res.ok) {
    const details = Array.isArray(data?.details) ? data.details.join(" ") : ""
    throw new Error([data?.error && data.error !== "Invalid request" ? data.error : "", details].filter(Boolean).join(" ") || `The server answered ${res.status}.`)
  }
  return data as T
}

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
  // On a demo some parts are shown without their controls (lib/demo/adminSections.ts).
  const demo = useDemo() !== null
  const failed = (error: unknown) => setToast({ title: "Not saved", description: message(error), variant: "destructive" })
  const saved = (description: string) => setToast({ title: "Saved", description, variant: "success" })

  const clearance = useQuery({ queryKey: KEYS.clearance, queryFn: () => call<ClearanceSettingResponse>("/api/anesthesia/clearance-setting") })
  const limitTable = useQuery({ queryKey: KEYS.limitTable, queryFn: () => call<LimitTableResponse>("/api/anesthesia/limit-table") })
  const drugs = useQuery({ queryKey: KEYS.drugs, queryFn: () => call<DrugListResponse>("/api/anesthesia/drug-list") })
  const templates = useQuery({ queryKey: KEYS.templates, queryFn: () => call<TemplatesResponse>("/api/anesthesia/templates") })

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

  /** Saves the rows one after another (the route takes one), then reads the list again. */
  const saveDrugs = useMutation({
    mutationFn: async (rows: DrugListInput[]) => {
      for (const row of rows) await call("/api/anesthesia/drug-list", row)
      return rows.length
    },
    onSuccess: (count) => saved(count === 1 ? "The drug is saved." : `${count} drugs are saved.`),
    onError: failed,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEYS.drugs }),
  })

  const saveTemplates = useMutation({
    mutationFn: async (rows: CaseTemplateInput[]) => {
      for (const row of rows) await call("/api/anesthesia/templates", row)
      return rows.length
    },
    onSuccess: (count) => saved(count === 1 ? "The template is saved." : `${count} templates are saved.`),
    onError: failed,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEYS.templates }),
  })

  const loadError = [clearance, limitTable, drugs, templates].map((q) => q.error).find(Boolean)

  return {
    loading: clearance.isLoading || limitTable.isLoading || drugs.isLoading || templates.isLoading,
    loadError: loadError ? message(loadError) : null,
    demo,
    clearance: clearance.data ?? null,
    limitChoice: limitTable.data?.current ?? null,
    drugs: drugs.data?.drugs ?? [],
    templates: templates.data?.templates ?? [],
    setClearance: (rule: SurgeryClearanceRule) => setClearance.mutate(rule),
    savingClearance: setClearance.isPending,
    chooseLimitTable: (choice: LimitTableChoiceInput) => chooseLimitTable.mutateAsync(choice).catch(() => null),
    savingLimitTable: chooseLimitTable.isPending,
    saveDrugs: (rows: DrugListInput[]) => saveDrugs.mutateAsync(rows).then(() => true, () => false),
    savingDrugs: saveDrugs.isPending,
    saveTemplates: (rows: CaseTemplateInput[]) => saveTemplates.mutateAsync(rows).then(() => true, () => false),
    savingTemplates: saveTemplates.isPending,
  }
}

export type AnesthesiaSettingsViewModel = ReturnType<typeof useAnesthesiaSettingsViewModel>

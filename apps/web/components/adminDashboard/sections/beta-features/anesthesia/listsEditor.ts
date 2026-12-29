// apps/web/components/adminDashboard/sections/beta-features/anesthesia/listsEditor.ts
// The working half of the two list editors (the drug list and the case templates), shared by
// the admin's settings and a mission's Anesthesia settings page, so there is one editor.
//
// It loads the two lists and their History, and saves a row. It decides no right: whether the
// History is answered at all, and what the caller may change, is the server's answer
// (`about`, GET /api/anesthesia/list-changes), and every save is checked again by the server.
// A refused save is read by the shared reader and handed to the card as it is: a row changed
// meanwhile keeps the form open, and a right that ended turns the editors read-only for the
// rest of the visit, keeping what was typed.
"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  LEAD_EDITABLE_LISTS,
  LIST_SAVE_FAILED,
  readListSaveRefusal,
  type AnesthesiaListChangeRow,
  type CaseTemplateInput,
  type CaseTemplateRow,
  type DrugListInput,
  type DrugListResponse,
  type DrugListRow,
  type ListChangesAbout,
  type ListChangesResponse,
  type ListSaveOutcome,
  type ListSaveRefusal,
  type TemplatesResponse,
} from "@firstline/shared/anesthesia"
import { useDemo } from "@/components/demo/useDemo"
import { useToast } from "@/components/hooks/useToast"

export const LIST_KEYS = {
  drugs: ["anesthesia-admin", "drug-list"],
  templates: ["anesthesia-admin", "templates"],
  history: ["anesthesia-admin", "list-changes"],
} as const

/** An answer that was not a success: the status and the body as the server sent them. */
export class ListCallError extends Error {
  constructor(
    message: string,
    /** 0 when the server could not be reached at all. */
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message)
    this.name = "ListCallError"
  }
}

/** GET, or POST with a body. Throws ListCallError for every answer that is not a success. */
export async function callJson<T>(url: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      credentials: "include",
      cache: "no-store",
      ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    })
  } catch {
    throw new ListCallError("The server could not be reached.", 0, null)
  }
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string; details?: string[] } | null
  if (!res.ok) {
    const details = Array.isArray(data?.details) ? data.details.join(" ") : ""
    const said = data?.error && data.error !== "Invalid request" ? data.error : (data?.message ?? "")
    throw new ListCallError([said, details].filter(Boolean).join(" ") || `The server answered ${res.status}.`, res.status, data)
  }
  return data as T
}

/**
 * The History as the cards show it. `none`: the server does not answer it for this caller, so
 * nothing is drawn.
 */
export type ListHistoryState =
  | { phase: "none" }
  | { phase: "loading" }
  | { phase: "failed" }
  | { phase: "ready"; changes: AnesthesiaListChangeRow[] }

/** What the two cards need. The admin's view model carries it too. */
export interface ListsEditorModel {
  /** On a demo neither list can be saved: the cards show their lists and say so. */
  demo: boolean
  drugs: DrugListRow[]
  templates: CaseTemplateRow[]
  saveDrugs(rows: DrugListInput[]): Promise<ListSaveOutcome>
  savingDrugs: boolean
  saveTemplates(rows: CaseTemplateInput[]): Promise<ListSaveOutcome>
  savingTemplates: boolean
  /** The server's sentence once a save was refused because the right ended: read-only from then on. */
  locked: string | null
  history: ListHistoryState
}

export interface ListsEditor extends ListsEditorModel {
  /** What the server says the caller may change; null while unknown or when it answers nobody. */
  about: ListChangesAbout | null
  listsLoading: boolean
  listsError: unknown
  /** Reads `about` and the History again (after the admin's switch was saved). */
  refreshAbout(): Promise<unknown>
}

function historyState(query: { isLoading: boolean; data: ListChangesResponse | undefined; error: unknown }): ListHistoryState {
  if (query.data) return { phase: "ready", changes: query.data.changes }
  if (query.isLoading) return { phase: "loading" }
  // Not answered for this caller (not found, or refused): there is no History to draw.
  if (query.error instanceof ListCallError && [401, 403, 404].includes(query.error.status)) return { phase: "none" }
  return query.error ? { phase: "failed" } : { phase: "none" }
}

/**
 * The History of both lists and what the caller may change. Each list is asked for by itself,
 * so each shows its own newest lines up to the route's cap. `about` is the same in every answer.
 */
export async function loadListChanges(): Promise<ListChangesResponse> {
  const answers = await Promise.all(LEAD_EDITABLE_LISTS.map((list) => callJson<ListChangesResponse>(`/api/anesthesia/list-changes?list=${list}`)))
  return { changes: answers.flatMap((answer) => answer.changes), about: answers[0].about }
}

export function useListsEditor(): ListsEditor {
  const { setToast } = useToast()
  const queryClient = useQueryClient()
  const demo = useDemo() !== null
  const [locked, setLocked] = useState<string | null>(null)

  const drugs = useQuery({ queryKey: LIST_KEYS.drugs, queryFn: () => callJson<DrugListResponse>("/api/anesthesia/drug-list") })
  const templates = useQuery({ queryKey: LIST_KEYS.templates, queryFn: () => callJson<TemplatesResponse>("/api/anesthesia/templates") })
  // Not asked again by itself: a caller the server does not answer stays unanswered, and a
  // caller whose right ended keeps the editors (read-only) until the next save says so.
  const history = useQuery({
    queryKey: LIST_KEYS.history,
    queryFn: loadListChanges,
    retry: false,
    refetchOnWindowFocus: false,
  })

  /** Saves the rows one after another (the route takes one). Never throws: the outcome says what happened. */
  const saveRows = async (url: string, rows: readonly unknown[]): Promise<ListSaveOutcome> => {
    try {
      for (const row of rows) await callJson(url, row)
      return { ok: true }
    } catch (error) {
      const refusal: ListSaveRefusal = error instanceof ListCallError ? readListSaveRefusal(error.status, error.body) : { kind: "failed", message: LIST_SAVE_FAILED }
      if (refusal.kind === "locked") setLocked(refusal.message)
      return { ok: false, refusal }
    }
  }
  const after = (listKey: readonly string[]) => (outcome: ListSaveOutcome | undefined) => {
    void queryClient.invalidateQueries({ queryKey: listKey })
    // A right that ended keeps the History as it was read; otherwise the new line is fetched.
    if (!(outcome && !outcome.ok && outcome.refusal.kind === "locked")) void queryClient.invalidateQueries({ queryKey: LIST_KEYS.history })
  }

  const saveDrugs = useMutation({
    mutationFn: (rows: DrugListInput[]) => saveRows("/api/anesthesia/drug-list", rows),
    onSuccess: (outcome, rows) => {
      if (outcome.ok) setToast({ title: "Saved", description: rows.length === 1 ? "The drug is saved." : `${rows.length} drugs are saved.`, variant: "success" })
    },
    onSettled: after(LIST_KEYS.drugs),
  })
  const saveTemplates = useMutation({
    mutationFn: (rows: CaseTemplateInput[]) => saveRows("/api/anesthesia/templates", rows),
    onSuccess: (outcome, rows) => {
      if (outcome.ok) setToast({ title: "Saved", description: rows.length === 1 ? "The template is saved." : `${rows.length} templates are saved.`, variant: "success" })
    },
    onSettled: after(LIST_KEYS.templates),
  })

  return {
    demo,
    drugs: drugs.data?.drugs ?? [],
    templates: templates.data?.templates ?? [],
    saveDrugs: (rows) => saveDrugs.mutateAsync(rows),
    savingDrugs: saveDrugs.isPending,
    saveTemplates: (rows) => saveTemplates.mutateAsync(rows),
    savingTemplates: saveTemplates.isPending,
    locked,
    history: historyState(history),
    about: history.data?.about ?? null,
    listsLoading: drugs.isLoading || templates.isLoading,
    listsError: drugs.error ?? templates.error ?? null,
    refreshAbout: () => queryClient.invalidateQueries({ queryKey: LIST_KEYS.history }),
  }
}

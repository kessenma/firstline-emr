// Docs: https://docs.firstline.care/admin/organization/
// apps/web/components/adminDashboard/sections/organization/LegalDocumentsViewModel.ts
"use client"

import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  renderLegalDraft,
  type ConsentCheckbox,
  type LegalDocumentKind,
  type PatientLanguage,
  type PlaceholderValues,
} from "@firstline/shared/org"
import type { LegalDocument } from "@firstline/shared/legal-content"
import { useToast } from "@/components/hooks/useToast"
import { AdminApiError, useAdminApi } from "./useAdminApi"

export type LegalStatus = "not_started" | "draft" | "published"

export interface LegalDocumentSummary {
  kind: LegalDocumentKind
  language: PatientLanguage
  status: LegalStatus
  currentVersion: number | null
  effectiveAt: string | null
  draftChanged: boolean
  olderThanBase: boolean
  translationChecked: boolean
  detailsChanged: boolean
}

export interface LegalVersionInfo {
  id: string
  version: number
  effectiveAt: string
  publishedAt: string
  publishedBy: string | null
  requiresReacceptance: boolean
  translationChecked: boolean
  agreements: number
}

export interface LegalDocumentDetail {
  kind: LegalDocumentKind
  language: PatientLanguage
  draftMarkdown: string
  draftCheckboxes: ConsentCheckbox[]
  templateId: string | null
  translationChecked: boolean
  translationCheckedBy: string | null
  translationCheckedAt: string | null
  updatedAt: string | null
  updatedBy: string | null
  currentVersionId: string | null
  versions: LegalVersionInfo[]
  basePublished: boolean
}

export const LIST_KEY = ["admin-legal-documents"]

export function useLegalDocumentsList() {
  const { call, ready } = useAdminApi()
  const query = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => call<{ documents: LegalDocumentSummary[] }>("/api/admin/GET/legal-documents"),
    enabled: ready,
  })
  return {
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    documents: query.data?.documents ?? [],
  }
}

export interface PublishOptions {
  effectiveDate: string
  requiresReacceptance: boolean
  confirmUnchecked: boolean
}

export function useLegalDocumentEditor(kind: LegalDocumentKind, language: PatientLanguage) {
  const { call, ready } = useAdminApi()
  const { setToast } = useToast()
  const queryClient = useQueryClient()
  const key = ["admin-legal-document", kind, language]

  const query = useQuery({
    queryKey: key,
    queryFn: () =>
      call<{ document: LegalDocumentDetail; values: PlaceholderValues }>(
        `/api/admin/GET/legal-documents?kind=${kind}&language=${language}`,
      ),
    enabled: ready,
  })
  const detail = query.data?.document ?? null

  const [markdown, setMarkdown] = useState("")
  const [checkboxes, setCheckboxes] = useState<ConsentCheckbox[]>([])
  const [loadedAt, setLoadedAt] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [conflict, setConflict] = useState<{ updatedBy: string | null; updatedAt: string } | null>(null)
  const [problems, setProblems] = useState<string[]>([])

  useEffect(() => {
    if (!detail) return
    setMarkdown(detail.draftMarkdown)
    setCheckboxes(detail.draftCheckboxes)
    setLoadedAt(detail.updatedAt)
    setDirty(false)
  }, [detail])

  const preview = useMemo(
    () =>
      renderLegalDraft({
        kind,
        language,
        markdown,
        checkboxes,
        values: query.data?.values ?? {},
        effectiveAt: new Date(),
        mode: "preview",
      }),
    [kind, language, markdown, checkboxes, query.data?.values],
  )

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: key })
    await queryClient.invalidateQueries({ queryKey: LIST_KEY })
  }

  const post = (body: Record<string, unknown>) =>
    call("/api/admin/POST/legal-documents", {
      method: "POST",
      body: JSON.stringify({ kind, language, ...body }),
    })

  const fail = (error: unknown) => {
    if (error instanceof AdminApiError && Array.isArray(error.body?.problems)) setProblems(error.body.problems)
    setToast({
      title: "Not done",
      description: error instanceof Error ? error.message : "Something went wrong.",
      variant: "destructive",
    })
  }

  const saveDraftNow = async (force = false) => {
    try {
      await post({ action: "save", markdown, checkboxes, expectedUpdatedAt: loadedAt, force })
      setConflict(null)
      setDirty(false)
      return true
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 409 && error.body?.conflict) {
        setConflict(error.body.conflict)
        return false
      }
      throw error
    }
  }

  const save = useMutation({
    mutationFn: (force: boolean) => saveDraftNow(force),
    onSuccess: async (ok) => {
      if (!ok) return
      setProblems([])
      setToast({ title: "Draft saved", description: "Nobody sees a draft until you publish it.", variant: "success" })
      await refresh()
    },
    onError: fail,
  })

  const boilerplate = useMutation({
    mutationFn: () => post({ action: "boilerplate" }),
    onSuccess: async () => {
      setProblems([])
      await refresh()
    },
    onError: fail,
  })

  const markChecked = useMutation({
    mutationFn: (checked: boolean) => post({ action: "check", checked }),
    onSuccess: refresh,
    onError: fail,
  })

  const publish = useMutation({
    mutationFn: async (opts: PublishOptions) => {
      if (dirty) {
        const ok = await saveDraftNow(false)
        if (!ok) throw new Error("Someone else changed this draft. Save or reload first.")
      }
      return post({
        action: "publish",
        effectiveAt: opts.effectiveDate ? new Date(`${opts.effectiveDate}T00:00:00Z`).toISOString() : null,
        requiresReacceptance: opts.requiresReacceptance,
        confirmUnchecked: opts.confirmUnchecked,
      }) as Promise<{ version: number }>
    },
    onSuccess: async (res) => {
      setProblems([])
      setToast({ title: "Published", description: `Version ${res.version} is now in use.`, variant: "success" })
      await refresh()
    },
    onError: fail,
  })

  const viewVersion = async (id: string) =>
    (await call<{ version: { content: LegalDocument; checkboxes: ConsentCheckbox[]; version: number } }>(
      `/api/admin/GET/legal-documents?versionId=${id}`,
    )).version

  return {
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    detail,
    markdown,
    setMarkdown: (v: string) => {
      setMarkdown(v)
      setDirty(true)
    },
    checkboxes,
    setCheckboxes: (v: ConsentCheckbox[]) => {
      setCheckboxes(v)
      setDirty(true)
    },
    dirty,
    preview,
    problems,
    conflict,
    dismissConflict: () => setConflict(null),
    save: (force = false) => save.mutate(force),
    saving: save.isPending,
    startFromBoilerplate: () => boilerplate.mutate(),
    loadingBoilerplate: boilerplate.isPending,
    setTranslationChecked: (checked: boolean) => markChecked.mutate(checked),
    publish: (opts: PublishOptions) => publish.mutateAsync(opts),
    publishing: publish.isPending,
    viewVersion,
  }
}

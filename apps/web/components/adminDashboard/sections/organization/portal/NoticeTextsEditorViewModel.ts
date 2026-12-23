// apps/web/components/adminDashboard/sections/organization/portal/NoticeTextsEditorViewModel.ts
//
// State for the notice texts editor (docs/features/patient-portal/README.md → Admin): the scope's
// choice (a boilerplate or the admin's own text), the text per language, the language the texts
// are shown in, a preview from the server (POST /api/admin/portal/notice-texts/preview, the
// clinic's name filled in), and the save (PUT /api/admin/portal/notice-texts?scope=…). For a
// mission the editor also offers "Use the organization's notice" (choice null).
"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { PATIENT_LANGUAGES, RTL_LANGUAGES, type PatientLanguage } from "@firstline/shared/org"
import {
  checkNoticeText,
  NOTICE_TEXT_MAX,
  PORTAL_STAFF_ROUTES,
  type NoticeBoilerplate,
  type NoticeTextChoice,
} from "@firstline/shared/patient-portal"
import { BOILERPLATES, boilerplateText, NOTICE_TEXT_PROBLEMS } from "@/lib/portal/notices/texts"
import type { NoticeTextsAnswer } from "@/lib/portal/notices/noticeTexts"
import { AdminApiError, useAdminApi } from "../useAdminApi"

/** Staff words for the boilerplates (staff texts are English). */
export const BOILERPLATE_TITLES: Record<NoticeBoilerplate, string> = {
  plain: "Plain",
  clinic: "With your organization's name",
  care_team: "Your care team has replied",
}

type Texts = Record<PatientLanguage, string>

const emptyTexts = (): Texts => Object.fromEntries(PATIENT_LANGUAGES.map((l) => [l, ""])) as Texts

interface Form {
  /** Mission only: true while the mission uses the organization's notice. */
  follow: boolean
  choice: NoticeTextChoice
  basedOn: NoticeBoilerplate | null
  texts: Texts
}

const formFrom = (a: NoticeTextsAnswer): Form => ({
  follow: a.followsOrganization,
  choice: a.choice,
  basedOn: a.basedOn,
  texts: { ...emptyTexts(), ...a.texts },
})

const sameForm = (a: Form, b: Form) =>
  a.follow === b.follow &&
  a.choice === b.choice &&
  (a.choice !== "custom" || (a.basedOn === b.basedOn && PATIENT_LANGUAGES.every((l) => a.texts[l].trim() === b.texts[l].trim())))

/** The problem with one language's own text, in the editor's words, or null (empty is fine). */
export function textProblem(text: string): string | null {
  if (text.trim() === "") return null
  const checked = checkNoticeText(text)
  return checked.ok ? null : NOTICE_TEXT_PROBLEMS[checked.problem]
}

export function useNoticeTextsEditorViewModel(scope: "org" | string) {
  const { call, ready } = useAdminApi()
  const isMission = scope !== "org"
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saved, setSaved] = useState<NoticeTextsAnswer | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [language, setLanguage] = useState<PatientLanguage>("English")
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ text: string; button: string } | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!ready) return
    setLoading(true)
    setLoadError(null)
    try {
      const answer = await call<NoticeTextsAnswer>(PORTAL_STAFF_ROUTES.noticeTexts(scope))
      setSaved(answer)
      setForm(formFrom(answer))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the notice texts.")
    } finally {
      setLoading(false)
    }
  }, [call, ready, scope])

  useEffect(() => {
    void load()
  }, [load])

  const changed = useMemo(() => Boolean(form && saved && !sameForm(form, formFrom(saved))), [form, saved])

  const problems = useMemo(() => {
    const out: Partial<Record<PatientLanguage, string>> = {}
    if (form?.choice === "custom") for (const l of PATIENT_LANGUAGES) {
      const p = textProblem(form.texts[l])
      if (p) out[l] = p
    }
    return out
  }, [form])

  /** What the patient gets in the shown language: the choice, or the own text / its fallback. */
  const effective = useMemo(() => {
    if (!form) return null
    if (form.follow && saved) {
      const org = saved.organization
      const orgOwn = org.choice === "custom" ? (org.texts[language] ?? "").trim() : ""
      return { choice: org.choice, basedOn: org.basedOn, text: orgOwn === "" ? undefined : orgOwn }
    }
    const own = form.choice === "custom" ? form.texts[language].trim() : ""
    return { choice: form.choice, basedOn: form.basedOn, text: own === "" ? undefined : own }
  }, [form, saved, language])

  // The preview, from the server (clinic name filled in), shortly after the last change.
  const previewSeq = useRef(0)
  useEffect(() => {
    if (!ready || !effective) return
    if (effective.text !== undefined && textProblem(effective.text)) {
      setPreview(null)
      setPreviewError(textProblem(effective.text))
      return
    }
    const seq = ++previewSeq.current
    const timer = setTimeout(async () => {
      try {
        const answer = await call<{ text: string; button: string }>(PORTAL_STAFF_ROUTES.noticeTextsPreview, {
          method: "POST",
          body: JSON.stringify({ language, choice: effective.choice, basedOn: effective.basedOn, text: effective.text }),
        })
        if (seq === previewSeq.current) {
          setPreview(answer)
          setPreviewError(null)
        }
      } catch (error) {
        if (seq === previewSeq.current) setPreviewError(error instanceof Error ? error.message : "No preview.")
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [call, ready, effective, language])

  const update = (patch: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...patch } : f))
    setMessage(null)
  }

  /** "Edit a copy": your own text, started from this boilerplate in the shown language. */
  const editCopy = (from: NoticeBoilerplate) => {
    setForm((f) => {
      if (!f) return f
      const texts = { ...f.texts }
      if (texts[language].trim() === "") texts[language] = boilerplateText(from, language)
      return { ...f, follow: false, choice: "custom", basedOn: from, texts }
    })
    setMessage(null)
  }

  const setText = (l: PatientLanguage, text: string) => update({ texts: { ...(form?.texts ?? emptyTexts()), [l]: text } })

  const canSave =
    changed &&
    !saving &&
    Object.keys(problems).length === 0 &&
    !(form?.choice === "custom" && !form.follow && PATIENT_LANGUAGES.every((l) => form.texts[l].trim() === ""))

  const save = async () => {
    if (!form) return
    setSaving(true)
    setErrors({})
    setMessage(null)
    try {
      const body =
        isMission && form.follow
          ? { choice: null }
          : {
              choice: form.choice,
              basedOn: form.choice === "custom" ? (form.basedOn ?? "plain") : form.basedOn,
              ...(form.choice === "custom"
                ? { texts: Object.fromEntries(PATIENT_LANGUAGES.filter((l) => form.texts[l].trim()).map((l) => [l, form.texts[l]])) }
                : {}),
            }
      const answer = await call<NoticeTextsAnswer>(PORTAL_STAFF_ROUTES.noticeTexts(scope), {
        method: "PUT",
        body: JSON.stringify(body),
      })
      setSaved(answer)
      setForm(formFrom(answer))
      setMessage("Saved. The next notices use this text.")
    } catch (error) {
      if (error instanceof AdminApiError && error.body?.errors) setErrors(error.body.errors)
      setMessage(error instanceof Error ? error.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  return {
    isMission,
    loading,
    loadError,
    saved,
    form,
    update,
    editCopy,
    setText,
    language,
    setLanguage,
    rtl: RTL_LANGUAGES.includes(language),
    problems,
    errors,
    preview,
    previewError,
    changed,
    canSave,
    save,
    saving,
    message,
    boilerplates: BOILERPLATES,
    maxLength: NOTICE_TEXT_MAX,
  }
}

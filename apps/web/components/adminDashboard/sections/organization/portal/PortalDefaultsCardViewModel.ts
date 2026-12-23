// apps/web/components/adminDashboard/sections/organization/portal/PortalDefaultsCardViewModel.ts
//
// State for the organization's "Patient portal" card: the mode for patients without a mission
// and the default session lengths (GET/PUT /api/admin/portal/settings). The notice texts editor
// is Phase 6.
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { PORTAL_STAFF_ROUTES, type PortalMode, type PortalOrgSettings } from "@firstline/shared/patient-portal"
import { AdminApiError, useAdminApi } from "../useAdminApi"

export interface PortalDefaultsForm {
  defaultMode: PortalMode
  idleMinutes: string
  maxHours: string
}

const formFrom = (s: PortalOrgSettings): PortalDefaultsForm => ({
  defaultMode: s.defaultMode,
  idleMinutes: String(s.idleMinutes),
  maxHours: String(s.maxHours),
})

export function usePortalDefaultsCardViewModel() {
  const { call, ready } = useAdminApi()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saved, setSaved] = useState<PortalOrgSettings | null>(null)
  const [form, setForm] = useState<PortalDefaultsForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!ready) return
    setLoading(true)
    setLoadError(null)
    try {
      const settings = await call<PortalOrgSettings>(PORTAL_STAFF_ROUTES.orgSettings)
      setSaved(settings)
      setForm(formFrom(settings))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the portal settings.")
    } finally {
      setLoading(false)
    }
  }, [call, ready])

  useEffect(() => {
    void load()
  }, [load])

  const changed = useMemo(() => {
    if (!form || !saved) return false
    const base = formFrom(saved)
    return form.defaultMode !== base.defaultMode || form.idleMinutes !== base.idleMinutes || form.maxHours !== base.maxHours
  }, [form, saved])

  const update = (patch: Partial<PortalDefaultsForm>) => {
    setForm((f) => (f ? { ...f, ...patch } : f))
    setMessage(null)
  }

  const save = async () => {
    if (!form) return
    setSaving(true)
    setErrors({})
    setMessage(null)
    try {
      const answer = await call<PortalOrgSettings & { endedSessions: number }>(PORTAL_STAFF_ROUTES.orgSettings, {
        method: "PUT",
        body: JSON.stringify({
          defaultMode: form.defaultMode,
          idleMinutes: Number(form.idleMinutes),
          maxHours: Number(form.maxHours),
        }),
      })
      setSaved(answer)
      setForm(formFrom(answer))
      setMessage(
        answer.endedSessions > 0
          ? `Saved. ${answer.endedSessions} portal sign-in${answer.endedSessions === 1 ? "" : "s"} ended.`
          : "Saved.",
      )
    } catch (error) {
      if (error instanceof AdminApiError && error.body?.errors) setErrors(error.body.errors)
      setMessage(error instanceof Error ? error.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  return { loading, loadError, form, update, changed, save, saving, errors, message }
}

// apps/web/components/adminDashboard/sections/missions/portal/MissionPortalCardViewModel.ts
//
// State for the mission's "How this mission talks with patients" card: loads the mission's
// portal settings and the organization's (for the defaults it follows), keeps the form, saves
// through PUT /api/admin/portal/missions/{missionId}.
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  PORTAL_STAFF_ROUTES,
  type PortalMissionSettings,
  type PortalMode,
  type PortalOrgSettings,
} from "@firstline/shared/patient-portal"
import { AdminApiError, useAdminApi } from "../../organization/useAdminApi"

export interface MissionPortalForm {
  mode: PortalMode
  /** True: the mission follows the organization's session lengths (stored as null). */
  followOrgSessions: boolean
  idleMinutes: string
  maxHours: string
}

type MissionAnswer = PortalMissionSettings & { country: string | null; linkedPatients: number }

const formFrom = (s: MissionAnswer, org: PortalOrgSettings | null): MissionPortalForm => ({
  mode: s.mode,
  followOrgSessions: s.idleMinutes === null && s.maxHours === null,
  idleMinutes: String(s.idleMinutes ?? org?.idleMinutes ?? ""),
  maxHours: String(s.maxHours ?? org?.maxHours ?? ""),
})

export function useMissionPortalCardViewModel(missionId: string) {
  const { call, ready } = useAdminApi()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saved, setSaved] = useState<MissionAnswer | null>(null)
  const [org, setOrg] = useState<PortalOrgSettings | null>(null)
  const [form, setForm] = useState<MissionPortalForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!ready) return
    setLoading(true)
    setLoadError(null)
    try {
      const [mission, orgSettings] = await Promise.all([
        call<MissionAnswer>(PORTAL_STAFF_ROUTES.missionSettings(missionId)),
        call<PortalOrgSettings>(PORTAL_STAFF_ROUTES.orgSettings),
      ])
      setSaved(mission)
      setOrg(orgSettings)
      setForm(formFrom(mission, orgSettings))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the settings.")
    } finally {
      setLoading(false)
    }
  }, [call, missionId, ready])

  useEffect(() => {
    void load()
  }, [load])

  const changed = useMemo(() => {
    if (!form || !saved) return false
    const base = formFrom(saved, org)
    return (
      form.mode !== base.mode ||
      form.followOrgSessions !== base.followOrgSessions ||
      (!form.followOrgSessions && (form.idleMinutes !== base.idleMinutes || form.maxHours !== base.maxHours))
    )
  }, [form, saved, org])

  const update = (patch: Partial<MissionPortalForm>) => {
    setForm((f) => (f ? { ...f, ...patch } : f))
    setMessage(null)
  }

  const save = async () => {
    if (!form) return
    setSaving(true)
    setErrors({})
    setMessage(null)
    try {
      const body = {
        mode: form.mode,
        idleMinutes: form.followOrgSessions ? null : Number(form.idleMinutes),
        maxHours: form.followOrgSessions ? null : Number(form.maxHours),
      }
      const answer = await call<PortalMissionSettings & { endedSessions: number }>(
        PORTAL_STAFF_ROUTES.missionSettings(missionId),
        { method: "PUT", body: JSON.stringify(body) },
      )
      const next = { ...(saved as MissionAnswer), ...answer }
      setSaved(next)
      setForm(formFrom(next, org))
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

  return { loading, loadError, saved, org, form, update, changed, save, saving, errors, message, reload: load }
}

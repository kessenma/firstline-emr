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
import { saveOutcomeText } from "@/lib/portal/settingsRules"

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
  const [invites, setInvites] = useState<{ queued: number; sent: number } | null>(null)
  const [inviting, setInviting] = useState(false)
  const [inviteMessage, setInviteMessage] = useState<string | null>(null)

  const loadInvites = useCallback(async () => {
    if (!ready) return
    try {
      setInvites(await call<{ queued: number; sent: number }>(PORTAL_STAFF_ROUTES.missionInvite(missionId)))
    } catch {
      setInvites(null)
    }
  }, [call, missionId, ready])

  /** "Invite this mission's patients": queues one invite each; the notice timer sends them. */
  const invite = async () => {
    setInviting(true)
    setInviteMessage(null)
    try {
      const answer = await call<{ queued: number }>(PORTAL_STAFF_ROUTES.missionInvite(missionId), { method: "POST" })
      setInviteMessage(
        answer.queued > 0
          ? `${answer.queued} invite${answer.queued === 1 ? "" : "s"} queued. They go out over the next minutes.`
          : "Nobody new to invite: every patient with Telegram has an invite waiting or got one in the last day.",
      )
      await loadInvites()
    } catch (error) {
      setInviteMessage(error instanceof Error ? error.message : "Could not queue the invites.")
    } finally {
      setInviting(false)
    }
  }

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
    void loadInvites()
  }, [load, loadInvites])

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
      const answer = await call<PortalMissionSettings & { endedSessions: number; modeChangedNotices?: number }>(
        PORTAL_STAFF_ROUTES.missionSettings(missionId),
        { method: "PUT", body: JSON.stringify(body) },
      )
      const next = { ...(saved as MissionAnswer), ...answer }
      setSaved(next)
      setForm(formFrom(next, org))
      setMessage(saveOutcomeText(answer))
    } catch (error) {
      if (error instanceof AdminApiError && error.body?.errors) setErrors(error.body.errors)
      setMessage(error instanceof Error ? error.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  return {
    loading,
    loadError,
    saved,
    org,
    form,
    update,
    changed,
    save,
    saving,
    errors,
    message,
    reload: load,
    invites,
    invite,
    inviting,
    inviteMessage,
  }
}

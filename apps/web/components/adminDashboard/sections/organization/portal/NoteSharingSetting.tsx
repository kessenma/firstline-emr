// apps/web/components/adminDashboard/sections/organization/portal/NoteSharingSetting.tsx
//
// Organization → Patient portal → "Clinicians may share notes with patients" (patient portal
// Phase 14; `shareNotes` in GET/PUT /api/admin/portal/settings). Off until an admin turns it on. Saved as
// soon as it is switched; switching it off hides every shared note from the portal at once.
"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { PORTAL_STAFF_ROUTES } from "@firstline/shared/patient-portal"
import { useAdminApi } from "../useAdminApi"

export function NoteSharingSetting() {
  const { call, ready } = useAdminApi()
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!ready) return
    try {
      const answer = await call<{ shareNotes?: boolean }>(PORTAL_STAFF_ROUTES.orgSettings)
      setEnabled(answer.shareNotes === true)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the setting.")
    }
  }, [call, ready])

  useEffect(() => {
    void load()
  }, [load])

  const change = async (next: boolean) => {
    setSaving(true)
    setMessage(null)
    try {
      const answer = await call<{ shareNotes?: boolean }>(PORTAL_STAFF_ROUTES.orgSettings, {
        method: "PUT",
        body: JSON.stringify({ shareNotes: next }),
      })
      setEnabled(answer.shareNotes === true)
      setMessage(
        answer.shareNotes
          ? "Saved. Clinicians see Share with patient on published notes of portal patients."
          : "Saved. Patients no longer see shared notes; the shares stay recorded.",
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-2" data-note-sharing-setting>
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor="portal-share-notes" className="text-sm font-semibold">
            Clinicians may share notes with patients
          </label>
          <p className="text-xs text-muted-foreground">
            Lets anyone who can open a chart share a published note with a patient on the portal, and stop sharing
            it. The note&apos;s author is told when someone else shares it. Every share is recorded. Off until you turn
            it on; notes never go through Telegram.
          </p>
        </div>
        <div className="flex items-center gap-2 pt-1">
          {(saving || enabled === null) && !message && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
          <Switch
            id="portal-share-notes"
            checked={enabled === true}
            disabled={enabled === null || saving}
            onCheckedChange={(next) => void change(next)}
          />
        </div>
      </div>
      {message && (
        <p className="text-xs text-muted-foreground" role="status">
          {message}
        </p>
      )}
    </div>
  )
}

export default NoteSharingSetting

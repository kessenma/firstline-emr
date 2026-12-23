// apps/web/components/patient-chart/telegram-messages/DemoPortalEntry.tsx
//
// "Open this patient's portal", demo servers only (docs/features/patient-portal/phases/
// 10-demo.md, D25). A demo has no real Telegram to sign in through, so the chart opens the
// patient's portal in a new tab, signed in as the patient (POST /api/demo/portal-entry), and
// shows what became of the newest Telegram notice (simulated by the sender on a demo).
// Shown only when the server is a demo (useDemo) and the patient's messages go to the portal.
"use client"

import { useCallback, useEffect, useState } from "react"
import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useDemo } from "@/components/demo/useDemo"
import type { PatientChannelView } from "./PortalChannelBadge"
import {
  DEMO_PORTAL_BUTTON,
  DEMO_PORTAL_FAILED,
  DEMO_PORTAL_HINT,
  demoNoticeLine,
  demoNoticeRecheckMs,
  type DemoNotice,
} from "./demoPortalNotice"

const ENTRY = "/api/demo/portal-entry"

export function DemoPortalEntry({
  patientId,
  view,
  refreshKey,
}: {
  patientId: string | null | undefined
  view: PatientChannelView | null
  /** Changes when a message comes or goes (the panel's message count): read the notice again. */
  refreshKey?: unknown
}) {
  const demo = useDemo()
  const shown = Boolean(demo && patientId && view?.channel === "portal")
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [notice, setNotice] = useState<DemoNotice | null>(null)

  const loadNotice = useCallback(async () => {
    if (!shown || !patientId) return
    try {
      const res = await fetch(`${ENTRY}?patientId=${encodeURIComponent(patientId)}`, {
        credentials: "same-origin",
        cache: "no-store",
      })
      if (!res.ok) return
      const body = (await res.json()) as { notice?: DemoNotice | null }
      setNotice(body.notice ?? null)
    } catch {
      // Keep what is shown.
    }
  }, [shown, patientId])

  useEffect(() => {
    void loadNotice()
  }, [loadNotice, refreshKey])

  useEffect(() => {
    const wait = demoNoticeRecheckMs(notice)
    if (wait === null) return
    const timer = window.setTimeout(() => void loadNotice(), wait)
    return () => window.clearTimeout(timer)
  }, [notice, loadNotice])

  if (!shown || !patientId) return null

  const open = async () => {
    setFailed(false)
    setBusy(true)
    // Opened at once, inside the click, so the browser doesn't take it for a pop-up.
    const tab = window.open("", "_blank")
    try {
      const res = await fetch(ENTRY, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const body = (await res.json()) as { url?: string }
      const url = typeof body.url === "string" && body.url.startsWith("/") ? body.url : "/portal"
      if (tab) {
        tab.opener = null
        tab.location.href = url
      } else {
        window.location.href = url
      }
    } catch {
      tab?.close()
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const line = demoNoticeLine(notice)
  return (
    <div className="flex flex-col gap-1 rounded-md border border-dashed px-2 py-1.5" data-demo-portal-entry>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => void open()} aria-busy={busy}>
          <ExternalLink className="mr-1 h-3.5 w-3.5" aria-hidden />
          {DEMO_PORTAL_BUTTON}
        </Button>
        <span className="text-xs text-muted-foreground">{DEMO_PORTAL_HINT}</span>
      </div>
      {failed ? (
        <p className="text-xs text-destructive" role="alert">
          {DEMO_PORTAL_FAILED}
        </p>
      ) : null}
      {line ? (
        <p className="text-xs text-muted-foreground" data-demo-notice={notice?.status}>
          {line}
        </p>
      ) : null}
    </div>
  )
}

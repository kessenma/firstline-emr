// apps/web/components/patient-chart/telegram-messages/PortalChannelBadge.tsx
//
// Where this patient's messages go, for the chart's message panel (docs/features/patient-portal/
// README.md → Staff): a Portal or Telegram badge with "How this works", the composer hint and
// the "notices can't reach" banner. Reads GET /api/patient/{id}/channel (the chart rule) and
// reads it again whenever the window gets focus, so a mission switched meanwhile shows.
"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, ExternalLink, Globe, Lock } from "lucide-react"
import { PORTAL_STAFF_ROUTES, portalDocsUrl, type PatientChannel } from "@firstline/shared/patient-portal"
import { TelegramIcon } from "@/components/icons/TelegramIcon"
import { cn } from "@/lib/utils"

/** GET /api/patient/{id}/channel, as the chart uses it. */
export interface PatientChannelView {
  channel: PatientChannel
  mode: "telegram" | "portal" | "chooser"
  doorbell: "ok" | "blocked" | null
  portalLastSeenAt: string | null
  sentOnTelegram: string[]
}

export const PORTAL_COMPOSER_HINT = "Goes to the patient's portal. Telegram only tells them something is new."
export const NOTICES_BLOCKED_TEXT =
  "Telegram notices can't reach this patient (they may have blocked the bot). They see your messages when they open the portal."
export const SENT_ON_TELEGRAM_LABEL = "sent on Telegram"

/**
 * The patient's channel; null until it is known (or when there's no patient). Read again on
 * window focus and whenever `refreshKey` changes (the panel passes its message count, so a
 * message that just came in gets its "sent on Telegram" mark).
 */
export function usePatientChannel(
  patientId: string | null | undefined,
  refreshKey?: unknown,
): PatientChannelView | null {
  const [view, setView] = useState<PatientChannelView | null>(null)

  const load = useCallback(async () => {
    if (!patientId) return
    try {
      const res = await fetch(PORTAL_STAFF_ROUTES.patientChannel(patientId), {
        credentials: "same-origin",
        cache: "no-store",
      })
      if (!res.ok) return
      const body = (await res.json()) as PatientChannelView
      setView({ ...body, sentOnTelegram: Array.isArray(body.sentOnTelegram) ? body.sentOnTelegram : [] })
    } catch {
      // Keep what is shown; the next focus tries again.
    }
  }, [patientId])

  useEffect(() => {
    setView(null)
    void load()
    const onFocus = () => void load()
    const onVisible = () => {
      if (document.visibilityState === "visible") void load()
    }
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [load])

  const firstKey = useRef(true)
  useEffect(() => {
    if (firstKey.current) {
      firstKey.current = false
      return
    }
    void load()
  }, [refreshKey, load])

  return view
}

/** The badge itself, plus "How this works". Nothing for a patient without a Telegram chat. */
export function PortalChannelBadge({ view, className }: { view: PatientChannelView | null; className?: string }) {
  if (!view || view.channel === "none") return null
  const portal = view.channel === "portal"
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-patient-channel={view.channel}>
      {portal ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-semibold text-white">
          <Globe className="h-3 w-3" aria-hidden /> Portal
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-700 px-2.5 py-0.5 text-xs font-semibold text-white">
          <TelegramIcon fill="white" className="h-3 w-3" aria-hidden /> Telegram
        </span>
      )}
      <a
        href={portalDocsUrl("staffPage")}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        How this works
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    </div>
  )
}

/** Under the composer, for portal patients only. */
export function PortalComposerHint({ view }: { view: PatientChannelView | null }) {
  if (view?.channel !== "portal") return null
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-portal-composer-hint>
      <Lock className="h-3 w-3 shrink-0" aria-hidden /> {PORTAL_COMPOSER_HINT}
    </p>
  )
}

/** Over the messages, for portal patients whose notices Telegram refused. */
export function NoticesBlockedBanner({ view }: { view: PatientChannelView | null }) {
  if (view?.channel !== "portal" || view.doorbell !== "blocked") return null
  return (
    <div
      role="status"
      className="flex items-start gap-2 border-b border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
      data-notices-blocked
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      {NOTICES_BLOCKED_TEXT}
    </div>
  )
}

export default PortalChannelBadge

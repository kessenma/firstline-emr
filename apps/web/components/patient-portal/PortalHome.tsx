// apps/web/components/patient-portal/PortalHome.tsx
//
// /portal while signed in, until Phase 5 brings the messages: the clinic header, a greeting, a
// line that the messages come here, how long a sign-in lasts without use, Sign out and Sign out
// everywhere.
//
// The page notices an ended sign-in on its own: a timer at the idle limit asks the session (a
// session still alive then was used in another tab, and the timer starts again), and so does
// coming back to the tab. A 401 opens the signed-out page, which reads why from the cookie.
"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, LogOut } from "lucide-react"
import { LANGUAGE_TAGS, type PatientLanguage } from "@firstline/shared/org"
import {
  PORTAL_ROUTES,
  fillText,
  portalText,
  type PortalSessionInfo,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ClinicHeader, PortalShell } from "./PortalShell"

export function PortalHome({ info, language }: { info: PortalSessionInfo; language: PatientLanguage }) {
  const t = useCallback(
    (key: PortalTextKey<"signIn">, values: Record<string, string | number> = {}) =>
      fillText(portalText("signIn", key, language), values),
    [language],
  )
  const [busy, setBusy] = useState<null | "one" | "all">(null)
  const [failed, setFailed] = useState(false)
  const idleMinutes = info.session.idleMinutes

  const toSignedOut = useCallback(
    (reason?: string) => {
      const params = new URLSearchParams()
      if (reason) params.set("reason", reason)
      if (language !== "English") params.set("lang", LANGUAGE_TAGS[language])
      const q = params.toString()
      window.location.replace(`${PORTAL_ROUTES.pages.signedOut}${q ? `?${q}` : ""}`)
    },
    [language],
  )

  const check = useCallback(async () => {
    try {
      const res = await fetch(PORTAL_ROUTES.api.session, { credentials: "same-origin", cache: "no-store" })
      if (res.status === 401) toSignedOut()
    } catch {
      // Offline for a moment: the next check will tell.
    }
  }, [toSignedOut])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(async () => {
        await check()
        arm()
      }, idleMinutes * 60_000 + 2_000)
    }
    const onVisible = () => {
      if (!document.hidden) {
        void check()
        arm()
      }
    }
    arm()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [check, idleMinutes])

  async function signOut(everywhere: boolean) {
    setBusy(everywhere ? "all" : "one")
    setFailed(false)
    try {
      const res = await fetch(PORTAL_ROUTES.api.signOut, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ everywhere }),
        credentials: "same-origin",
      })
      if (res.status === 204 || res.status === 401) {
        toSignedOut(everywhere ? "signed_out_everywhere" : "signed_out")
        return
      }
      setFailed(true)
    } catch {
      setFailed(true)
    }
    setBusy(null)
  }

  const clinic = info.clinic.name
  return (
    <PortalShell
      language={language}
      header={<ClinicHeader clinic={clinic} mission={info.mission?.name ?? null} />}
    >
      <div className="flex grow flex-col gap-6 px-6 py-8" data-portal-screen="home">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">
            {info.patient.firstName ? t("homeHello", { name: info.patient.firstName }) : t("homeHelloPlain")}
          </h1>
          <p className="text-lg text-muted-foreground">{t("homeSoon", { clinic })}</p>
        </div>
        <p className="rounded-xl bg-muted px-4 py-3 text-sm">{t("homeIdle", { minutes: idleMinutes })}</p>

        <div className="mt-auto flex flex-col gap-3">
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {t("errorGeneric")}
            </p>
          )}
          <button
            type="button"
            onClick={() => void signOut(false)}
            disabled={busy !== null}
            className={cn(buttonVariants({ size: "lg" }), "h-14 w-full text-lg")}
            data-portal-sign-out=""
          >
            {busy === "one" ? <Loader2 className="me-2 h-5 w-5 animate-spin" /> : <LogOut className="me-2 h-5 w-5 rtl:-scale-x-100" />}
            {t("signOut")}
          </button>
          <button
            type="button"
            onClick={() => void signOut(true)}
            disabled={busy !== null}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 w-full")}
            data-portal-sign-out-everywhere=""
          >
            {busy === "all" && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
            {t("signOutEverywhere")}
          </button>
          <p className="text-center text-xs text-muted-foreground">{t("signOutEverywhereHint")}</p>
        </div>
      </div>
    </PortalShell>
  )
}

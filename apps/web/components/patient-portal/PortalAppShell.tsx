// apps/web/components/patient-portal/PortalAppShell.tsx
//
// Frame of the signed-in portal (app/portal/(app)/layout.tsx; look from the prototype's
// PortalShell, branch patient-portal-prototype, variant B): a phone-width column, centered on
// wide screens; a sticky header with the clinic, the mission and the language menu; the page;
// a sticky tab bar. Direction and `lang` follow the language shown (RTL_LANGUAGES): the patient's
// record, or this sign-in's "just for now" choice.
//
// It also keeps the sign-in honest while the page is open: presence every 30 s while visible
// (the doorbell waits while the patient is looking, D9), and a session check at the idle limit
// and on coming back to the tab, so an ended sign-in shows the signed-out page by itself.
"use client"

import type React from "react"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { FileText, HeartPulse, MessageCircle, UserRound } from "lucide-react"
import { LANGUAGE_TAGS, RTL_LANGUAGES, type PatientLanguage } from "@firstline/shared/org"
import {
  PORTAL_ROUTES,
  fillText,
  portalText,
  type PortalSessionInfo,
  type PortalTextAreaName,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import { useLanguageStore } from "@/stores/useLanguageStore"
import { cn } from "@/lib/utils"
import { ClinicHeader } from "./PortalShell"
import { LanguageMenu } from "./LanguageSwitch"
import { goSignedOut } from "./portalClient"

/** Every 30 s while the page is visible (phases/5-portal-chat.md → Read marker). */
const PRESENCE_EVERY_MS = 30_000

type Translate = <A extends PortalTextAreaName>(
  area: A,
  key: PortalTextKey<A>,
  values?: Record<string, string | number>,
) => string

interface PortalContextValue {
  info: PortalSessionInfo
  setInfo: (info: PortalSessionInfo) => void
  /** The language shown: this sign-in's choice, else the record's. */
  language: PatientLanguage
  rtl: boolean
  t: Translate
}

const PortalContext = createContext<PortalContextValue | null>(null)

export function usePortal(): PortalContextValue {
  const value = useContext(PortalContext)
  if (!value) throw new Error("usePortal outside PortalAppShell")
  return value
}

export function shownLanguage(info: PortalSessionInfo): PatientLanguage {
  return info.sessionLanguage ?? info.patient.language
}

/** The tabs of the signed-in portal. Documents and My health join when their pages exist (Phase 7). */
const TABS: { href: string; icon: React.ElementType; label: PortalTextKey<"chat"> }[] = [
  { href: PORTAL_ROUTES.pages.home + "/messages", icon: MessageCircle, label: "tabMessages" },
  { href: PORTAL_ROUTES.pages.home + "/documents", icon: FileText, label: "tabDocuments" },
  { href: PORTAL_ROUTES.pages.home + "/health", icon: HeartPulse, label: "tabHealth" },
  { href: PORTAL_ROUTES.pages.home + "/me", icon: UserRound, label: "tabMe" },
]

function PortalTabs() {
  const { t } = usePortal()
  const pathname = usePathname()
  return (
    <nav
      aria-label={t("chat", "tabsLabel")}
      className="grid pb-[env(safe-area-inset-bottom)]"
      style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}
      data-portal-tabs=""
    >
      {TABS.map((tab) => {
        const Icon = tab.icon
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium no-underline",
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className={cn("h-6 w-6", active && "stroke-[2.5]")} aria-hidden />
            <span className="text-xs">{t("chat", tab.label)}</span>
            {active && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-primary" />}
          </Link>
        )
      })}
    </nav>
  )
}

function useKeepSignInHonest(language: PatientLanguage, idleMinutes: number) {
  const presence = useCallback((visible: boolean) => {
    void fetch(PORTAL_ROUTES.api.presence, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visible }),
      credentials: "same-origin",
      keepalive: !visible,
    })
      .then((res) => {
        if (res.status === 401) goSignedOut(language)
      })
      .catch(() => {
        // Offline for a moment: the next beat tells.
      })
  }, [language])

  const checkSession = useCallback(async () => {
    try {
      const res = await fetch(PORTAL_ROUTES.api.session, { credentials: "same-origin", cache: "no-store" })
      if (res.status === 401) goSignedOut(language)
    } catch {
      // Offline for a moment: the next check tells.
    }
  }, [language])

  useEffect(() => {
    let beat: ReturnType<typeof setInterval> | undefined
    let idle: ReturnType<typeof setTimeout> | undefined
    const armIdle = () => {
      clearTimeout(idle)
      idle = setTimeout(async () => {
        await checkSession()
        armIdle()
      }, idleMinutes * 60_000 + 2_000)
    }
    const start = () => {
      presence(true)
      clearInterval(beat)
      beat = setInterval(() => presence(true), PRESENCE_EVERY_MS)
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkSession()
        start()
        armIdle()
      } else {
        clearInterval(beat)
        presence(false)
      }
    }
    if (document.visibilityState === "visible") start()
    armIdle()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      clearInterval(beat)
      clearTimeout(idle)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [presence, checkSession, idleMinutes])
}

export function PortalAppShell({ initialInfo, children }: { initialInfo: PortalSessionInfo; children: React.ReactNode }) {
  const [info, setInfo] = useState(initialInfo)
  const language = shownLanguage(info)
  const rtl = RTL_LANGUAGES.includes(language)
  const setStoreLanguage = useLanguageStore((s) => s.setLanguage)
  useEffect(() => {
    setStoreLanguage(language)
    // Dialogs and the browser's own UI read the document's language.
    document.documentElement.lang = LANGUAGE_TAGS[language]
  }, [language, setStoreLanguage])

  useKeepSignInHonest(language, info.session.idleMinutes)

  const t = useCallback<Translate>(
    (area, key, values) => fillText(portalText(area, key, language), values ?? {}),
    [language],
  )
  const value = useMemo(() => ({ info, setInfo, language, rtl, t }), [info, language, rtl, t])

  return (
    <PortalContext.Provider value={value}>
      <div
        dir={rtl ? "rtl" : "ltr"}
        lang={LANGUAGE_TAGS[language]}
        className="min-h-dvh bg-muted/40"
        data-portal-app=""
        data-portal-language={language}
      >
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background sm:border-x sm:border-border sm:shadow-sm">
          <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
            <ClinicHeader clinic={info.clinic.name} mission={info.mission?.name ?? null} right={<LanguageMenu />} />
          </header>
          <main className="flex grow flex-col">{children}</main>
          <div className="sticky bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur">
            <PortalTabs />
          </div>
        </div>
      </div>
    </PortalContext.Provider>
  )
}

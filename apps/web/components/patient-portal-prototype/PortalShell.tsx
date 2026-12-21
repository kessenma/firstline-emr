// apps/web/components/patient-portal-prototype/PortalShell.tsx
//
// Frame of every prototype screen: the grey "Prototype" banner, a phone-width
// column (centered on wide screens), an optional sticky header and an optional
// sticky bottom area (composer and/or tab bar). Sets the language store so the
// patient footer of the layout follows the screen's language.
"use client"

import type React from "react"
import { useEffect } from "react"
import Link from "next/link"
import { FileText, Home, MessageCircle, UserRound } from "lucide-react"
import { useLanguageStore } from "@/stores/useLanguageStore"
import { OrgLogo } from "@/components/org/OrgLogo"
import { cn } from "@/lib/utils"
import { CLINIC, MISSION, NEW_MESSAGES, type Lang } from "./mockData"
import { portalText } from "./portalText"

export const PROTO_BASE = "/portal-prototype"

export function PrototypeBanner() {
  return (
    <div
      dir="ltr"
      lang="en"
      className="w-full bg-neutral-200 px-3 py-1.5 text-center text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
      data-prototype-banner=""
    >
      Prototype — made-up data, nothing is saved ·{" "}
      <Link href={PROTO_BASE} className="text-xs underline underline-offset-2">
        all screens
      </Link>
    </div>
  )
}

type ShellProps = {
  lang?: Lang
  /** Sticky header under the banner. */
  header?: React.ReactNode
  /** Sticky bottom area (composer, tab bar). */
  bottom?: React.ReactNode
  /** Column width: phone column (default) or a wider one for staff mocks. */
  width?: "phone" | "wide"
  className?: string
  children: React.ReactNode
}

export function PortalShell({ lang = "English", header, bottom, width = "phone", className, children }: ShellProps) {
  const setLanguage = useLanguageStore((s) => s.setLanguage)
  useEffect(() => {
    setLanguage(lang)
  }, [lang, setLanguage])

  const rtl = lang === "Arabic"
  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      lang={rtl ? "ar" : "en"}
      className="flex min-h-dvh w-full flex-col bg-muted/40"
      data-portal-shell=""
    >
      <PrototypeBanner />
      <div
        className={cn(
          "mx-auto flex w-full grow flex-col bg-background",
          width === "phone" ? "max-w-md sm:my-6 sm:rounded-2xl sm:border sm:border-border sm:shadow-sm" : "max-w-6xl",
        )}
      >
        {header && (
          <div className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur sm:rounded-t-2xl">
            {header}
          </div>
        )}
        <main className={cn("flex grow flex-col", className)}>{children}</main>
        {bottom && (
          <div className="sticky bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur sm:rounded-b-2xl">
            {bottom}
          </div>
        )}
      </div>
    </div>
  )
}

/** Clinic logo, clinic name and mission, for the top of patient screens. */
export function ClinicHeader({ right }: { right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <OrgLogo size={36} className="shrink-0 rounded-md" />
      <div className="min-w-0 grow">
        <p className="truncate text-sm font-semibold">{CLINIC}</p>
        <p className="truncate text-xs text-muted-foreground">{MISSION}</p>
      </div>
      {right}
    </div>
  )
}

export type TabKey = "home" | "messages" | "documents" | "me"

/** Bottom tab bar: Home, Messages, Documents, Me. Big targets, icon over label. */
export function PortalTabs({ active, lang = "English", homeHref = `${PROTO_BASE}/home-a` }: { active: TabKey; lang?: Lang; homeHref?: string }) {
  const tabs: { key: TabKey; href: string; icon: React.ElementType; label: string; badge?: number }[] = [
    { key: "home", href: homeHref, icon: Home, label: portalText("tabHome", lang) },
    {
      key: "messages",
      href: lang === "Arabic" ? `${PROTO_BASE}/messages-ar` : `${PROTO_BASE}/messages`,
      icon: MessageCircle,
      label: portalText("tabMessages", lang),
      badge: active === "messages" ? undefined : NEW_MESSAGES,
    },
    { key: "documents", href: `${PROTO_BASE}/documents`, icon: FileText, label: portalText("tabDocuments", lang) },
    { key: "me", href: `${PROTO_BASE}/me`, icon: UserRound, label: portalText("tabMe", lang) },
  ]
  return (
    <nav aria-label="Portal" className="grid grid-cols-4">
      {tabs.map((tab) => {
        const Icon = tab.icon
        const isActive = tab.key === active
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium no-underline",
              isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="relative">
              <Icon className={cn("h-6 w-6", isActive && "stroke-[2.5]")} />
              {tab.badge ? (
                <span className="absolute -top-1.5 -end-2.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-destructive-foreground">
                  {tab.badge}
                </span>
              ) : null}
            </span>
            <span className="text-xs">{tab.label}</span>
            {isActive && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-primary" />}
          </Link>
        )
      })}
    </nav>
  )
}

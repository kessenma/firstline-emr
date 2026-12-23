// apps/web/components/patient-portal/PortalShell.tsx
//
// Frame of every patient portal page (look copied from the prototype's PortalShell, branch
// patient-portal-prototype): a phone-width column, centered on wide screens, an optional sticky
// header, the page's language and direction, and at the bottom the Help link (docs, English) and
// the patient footer. Sets the language store so the footer follows the page's language.
//
// The staff frame never shows on a patient page (components/nav/LayoutWrapper.tsx renders /portal
// and /portal/... bare), whoever is signed in to the staff app in the same browser; the document
// itself scrolls.
"use client"

import type React from "react"
import { useEffect } from "react"
import { LANGUAGE_TAGS, RTL_LANGUAGES, type PatientLanguage } from "@firstline/shared/org"
import { portalDocsUrl, portalText } from "@firstline/shared/patient-portal"
import { useLanguageStore } from "@/stores/useLanguageStore"
import { OrgLogo } from "@/components/org/OrgLogo"
import { PatientFooter } from "@/components/org/PatientFooter"
import { cn } from "@/lib/utils"

type ShellProps = {
  language: PatientLanguage
  /** Sticky header at the top of the column. */
  header?: React.ReactNode
  className?: string
  children: React.ReactNode
}

export function PortalShell({ language, header, className, children }: ShellProps) {
  const setLanguage = useLanguageStore((s) => s.setLanguage)
  useEffect(() => {
    setLanguage(language)
  }, [language, setLanguage])

  const rtl = RTL_LANGUAGES.includes(language)
  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      lang={LANGUAGE_TAGS[language]}
      className="min-h-dvh bg-background"
      data-portal-shell=""
    >
      <div className="flex min-h-dvh flex-col bg-muted/40">
        <div className="mx-auto flex w-full max-w-md grow flex-col bg-background sm:my-6 sm:rounded-2xl sm:border sm:border-border sm:shadow-sm">
          {header && (
            <div className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur sm:rounded-t-2xl">
              {header}
            </div>
          )}
          <main className={cn("flex grow flex-col", className)}>{children}</main>
        </div>
        <div className="pt-2 text-center">
          <a
            href={portalDocsUrl("patientHelp")}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline"
            data-portal-help=""
          >
            {portalText("signIn", "help", language)}
          </a>
        </div>
        <PatientFooter className="relative z-10" />
      </div>
    </div>
  )
}

/** Clinic logo, clinic name and mission, for the top of signed-in pages. */
export function ClinicHeader({
  clinic,
  mission,
  right,
}: {
  clinic: string
  mission: string | null
  right?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <OrgLogo size={36} className="shrink-0 rounded-md" />
      <div className="min-w-0 grow">
        <p className="truncate text-sm font-semibold">
          <bdi>{clinic}</bdi>
        </p>
        {mission && (
          <p className="truncate text-xs text-muted-foreground">
            <bdi>{mission}</bdi>
          </p>
        )}
      </div>
      {right}
    </div>
  )
}

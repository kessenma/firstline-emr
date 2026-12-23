// apps/web/components/patient-portal/documents/parts.tsx
//
// Small pieces the Documents, prescription and My health pages share: dates in the patient's
// language, the loading and "couldn't load" states, a section heading and the status badge.
"use client"

import type React from "react"
import { Loader2 } from "lucide-react"
import { LANGUAGE_TAGS, type PatientLanguage } from "@firstline/shared/org"
import { portalText } from "@firstline/shared/patient-portal"
import {
  PRESCRIPTION_STATUS_TEXT,
  type PortalPrescriptionStatus,
} from "@/lib/portal/documentsRules"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** "12 Dec 2026" in the patient's language (the browser's own time zone). */
export function formatPortalDate(iso: string, language: PatientLanguage): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat(LANGUAGE_TAGS[language], { dateStyle: "medium" }).format(date)
}

export function LoadingState({ language }: { language: PatientLanguage }) {
  return (
    <div className="flex grow items-center justify-center gap-2 py-16 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      <span>{portalText("documents", "loading", language)}</span>
    </div>
  )
}

export function FailedState({ language, onRetry, text }: { language: PatientLanguage; onRetry: () => void; text?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <p role="alert" className="text-lg">
        {text ?? portalText("documents", "loadFailed", language)}
      </p>
      <button type="button" onClick={onRetry} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12")}>
        {portalText("documents", "tryAgain", language)}
      </button>
    </div>
  )
}

export function SectionHeading({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-2 scroll-mt-20 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h2>
  )
}

const STATUS_CLASS: Record<PortalPrescriptionStatus, string> = {
  ready: "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950",
  partly_collected: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  collected: "bg-muted text-muted-foreground",
  cancelled: "bg-destructive/15 text-destructive",
}

export function StatusBadge({ status, language }: { status: PortalPrescriptionStatus; language: PatientLanguage }) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_CLASS[status])}
      data-status={status}
    >
      {portalText("documents", PRESCRIPTION_STATUS_TEXT[status], language)}
    </span>
  )
}

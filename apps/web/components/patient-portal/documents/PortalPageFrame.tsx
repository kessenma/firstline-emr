// apps/web/components/patient-portal/documents/PortalPageFrame.tsx
//
// The frame of the Documents, prescription and My health pages: the portal's own page frame
// (PortalShell: phone-width column over the staff app, the page's language and direction, Help
// link, patient footer) with the clinic header.
//
// Phase 5 builds the signed-in frame (app/portal/(app)/layout.tsx, with the tab bar). Once it
// is in, this frame only needs to pass its children through: the layout draws the shell.
"use client"

import type React from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { ClinicHeader, PortalShell } from "../PortalShell"

export function PortalPageFrame({
  language,
  clinic,
  mission,
  children,
}: {
  language: PatientLanguage
  clinic: string
  mission: string | null
  children: React.ReactNode
}) {
  return (
    <PortalShell language={language} header={<ClinicHeader clinic={clinic} mission={mission} />}>
      {children}
    </PortalShell>
  )
}

/** A back link at the top of a sub-page; the arrow points the reading direction's way back. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-2 text-base font-medium text-primary no-underline hover:underline"
      data-portal-back=""
    >
      <ArrowLeft className="h-5 w-5 rtl:-scale-x-100" aria-hidden />
      {label}
    </Link>
  )
}

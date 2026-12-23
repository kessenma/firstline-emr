// apps/web/components/patient-portal/documents/PortalPageFrame.tsx
//
// The frame of the Documents, prescription and My health pages. These pages sit under
// app/portal/(app)/layout.tsx, which draws the portal shell, clinic header and tab bar, so this
// frame only passes its children through (props kept so the pages don't change).
"use client"

import type React from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"

export function PortalPageFrame({
  children,
}: {
  language: PatientLanguage
  clinic: string
  mission: string | null
  children: React.ReactNode
}) {
  return <>{children}</>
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

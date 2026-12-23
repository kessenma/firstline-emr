// apps/web/app/portal/layout.tsx
//
// The patient portal (docs/features/patient-portal/). Patient-facing: the organization's colors
// when switched on (OrgBrandStyle); each page draws its own frame and the patient footer
// (components/patient-portal/PortalShell). Not indexed, and no Referer leaves these pages.
import type React from "react"
import type { Metadata } from "next"
import { OrgBrandStyle } from "@/components/org/OrgBrandStyle"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Patient portal",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OrgBrandStyle />
      {children}
    </>
  )
}

// apps/web/app/portal-prototype/layout.tsx
//
// Patient portal prototype: made-up data, nothing is saved. Same frame as the
// patient pages under /telegram-patient: the organization's colors when
// switched on (OrgBrandStyle) and the patient footer.
import type React from "react"
import type { Metadata } from "next"
import { OrgBrandStyle } from "@/components/org/OrgBrandStyle"
import { PatientFooter } from "@/components/org/PatientFooter"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Patient portal prototype",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OrgBrandStyle />
      {children}
      <PatientFooter className="relative z-10" />
    </>
  )
}

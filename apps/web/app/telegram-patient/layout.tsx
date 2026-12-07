// apps/web/app/telegram-patient/layout.tsx
//
// Patient-facing: the organization's colors when switched on (OrgBrandStyle).
// LayoutWrapper renders these pages without the global nav and footer, so the
// patient footer is added here.
import type React from "react"
import { OrgBrandStyle } from "@/components/org/OrgBrandStyle"
import { PatientFooter } from "@/components/org/PatientFooter"

export const dynamic = "force-dynamic"

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OrgBrandStyle />
      {children}
      <PatientFooter className="relative z-10" />
    </>
  )
}

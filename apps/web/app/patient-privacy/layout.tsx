// apps/web/app/patient-privacy/layout.tsx
//
// Patient-facing: the organization's colors when switched on (OrgBrandStyle).
import type React from "react"
import { OrgBrandStyle } from "@/components/org/OrgBrandStyle"

export const dynamic = "force-dynamic"

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OrgBrandStyle />
      {children}
    </>
  )
}

// apps/web/app/portal-prototype/staff/chart-messages/page.tsx
import type { Metadata } from "next"
import { StaffChartMessages } from "@/components/patient-portal-prototype/StaffScreens"

export const metadata: Metadata = { title: "13 · Staff: chart messages" }

export default function Page() {
  return <StaffChartMessages />
}

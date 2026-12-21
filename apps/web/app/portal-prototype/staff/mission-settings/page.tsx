// apps/web/app/portal-prototype/staff/mission-settings/page.tsx
import type { Metadata } from "next"
import { StaffMissionSettings } from "@/components/patient-portal-prototype/StaffScreens"

export const metadata: Metadata = { title: "12 · Staff: mission settings" }

export default function Page() {
  return <StaffMissionSettings />
}

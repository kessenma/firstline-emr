// apps/web/app/portal-prototype/me/page.tsx
import type { Metadata } from "next"
import { MeScreen } from "@/components/patient-portal-prototype/PatientScreens"

export const metadata: Metadata = { title: "10 · Me" }

export default function Page() {
  return <MeScreen />
}

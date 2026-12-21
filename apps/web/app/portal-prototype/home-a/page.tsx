// apps/web/app/portal-prototype/home-a/page.tsx
import type { Metadata } from "next"
import { HomeAScreen } from "@/components/patient-portal-prototype/PatientScreens"

export const metadata: Metadata = { title: "5 · Home, variant A" }

export default function Page() {
  return <HomeAScreen />
}

// apps/web/app/portal-prototype/states/page.tsx
import type { Metadata } from "next"
import { StatesScreen } from "@/components/patient-portal-prototype/PatientScreens"

export const metadata: Metadata = { title: "11 · Other states" }

export default function Page() {
  return <StatesScreen />
}

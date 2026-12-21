// apps/web/app/portal-prototype/documents/page.tsx
import type { Metadata } from "next"
import { DocumentsScreen } from "@/components/patient-portal-prototype/PatientScreens"

export const metadata: Metadata = { title: "9 · Documents" }

export default function Page() {
  return <DocumentsScreen />
}

// apps/web/app/portal-prototype/home-b/page.tsx
import type { Metadata } from "next"
import { HomeBScreen } from "@/components/patient-portal-prototype/MessagesScreen"

export const metadata: Metadata = { title: "6 · Home, variant B" }

export default function Page() {
  return <HomeBScreen />
}

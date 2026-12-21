// apps/web/app/portal-prototype/messages/page.tsx
import type { Metadata } from "next"
import { MessagesScreen } from "@/components/patient-portal-prototype/MessagesScreen"

export const metadata: Metadata = { title: "7 · Messages" }

export default function Page() {
  return <MessagesScreen />
}

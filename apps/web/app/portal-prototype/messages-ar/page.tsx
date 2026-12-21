// apps/web/app/portal-prototype/messages-ar/page.tsx
import type { Metadata } from "next"
import { MessagesScreen } from "@/components/patient-portal-prototype/MessagesScreen"

export const metadata: Metadata = { title: "8 · Messages in Arabic" }

export default function Page() {
  return <MessagesScreen lang="Arabic" />
}

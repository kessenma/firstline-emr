// apps/web/app/portal-prototype/telegram/approve/page.tsx
import type { Metadata } from "next"
import { TelegramApproveMock } from "@/components/patient-portal-prototype/TelegramMocks"

export const metadata: Metadata = { title: "3 · Telegram: approve a new device" }

export default function Page() {
  return <TelegramApproveMock />
}

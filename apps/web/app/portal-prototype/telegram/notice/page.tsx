// apps/web/app/portal-prototype/telegram/notice/page.tsx
import type { Metadata } from "next"
import { TelegramNoticeMock } from "@/components/patient-portal-prototype/TelegramMocks"

export const metadata: Metadata = { title: "4 · Telegram: the doorbell" }

export default function Page() {
  return <TelegramNoticeMock />
}

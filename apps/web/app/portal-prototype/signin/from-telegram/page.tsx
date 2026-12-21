// apps/web/app/portal-prototype/signin/from-telegram/page.tsx
import type { Metadata } from "next"
import { SignInFromTelegram } from "@/components/patient-portal-prototype/SignInScreens"

export const metadata: Metadata = { title: "1 · Sign in from Telegram" }

export default function Page() {
  return <SignInFromTelegram />
}

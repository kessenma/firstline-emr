// apps/web/app/portal-prototype/signin/other-device/page.tsx
import type { Metadata } from "next"
import { SignInOtherDevice } from "@/components/patient-portal-prototype/SignInScreens"

export const metadata: Metadata = { title: "2 · Sign in on another device" }

export default function Page() {
  return <SignInOtherDevice />
}

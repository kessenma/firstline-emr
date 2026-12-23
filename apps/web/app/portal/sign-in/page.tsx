// apps/web/app/portal/sign-in/page.tsx
//
// Signing in on another device: a 6-digit number to send to the bot (or a QR that opens the bot
// with it), then "Yes, it's me" in Telegram (components/patient-portal/SignInScreens →
// PairingScreen). Someone already signed in goes straight to /portal.
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { getOrgDisplayName } from "@/lib/org/profile"
import { pageLanguage } from "@/lib/portal/session/language"
import { peekPortalSession } from "@/lib/portal/session/read"
import { PairingScreen } from "@/components/patient-portal/SignInScreens"

export default async function Page({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams
  const current = await peekPortalSession(await cookies())
  if (current && !current.ended) redirect("/portal")
  const language = pageLanguage(lang, (await headers()).get("accept-language"))
  return <PairingScreen language={language} clinic={await getOrgDisplayName()} />
}

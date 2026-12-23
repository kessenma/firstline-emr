// apps/web/app/portal/open/page.tsx
//
// The sign-in link from the bot lands here: /portal/open?lang=<tag>#<token>. The token stays in
// the fragment (browsers never send it with the GET); the page shows the clinic's name and one
// button, which POSTs it (components/patient-portal/SignInScreens → LinkLanding).
import { headers } from "next/headers"
import { getOrgDisplayName } from "@/lib/org/profile"
import { pageLanguage } from "@/lib/portal/session/language"
import { LinkLanding } from "@/components/patient-portal/SignInScreens"
import { telegramBotName } from "@/lib/portal/session/botName"

export default async function Page({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams
  const language = pageLanguage(lang, (await headers()).get("accept-language"))
  return <LinkLanding language={language} clinic={await getOrgDisplayName()} botName={telegramBotName()} />
}

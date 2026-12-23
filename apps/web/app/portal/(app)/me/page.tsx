// apps/web/app/portal/(app)/me/page.tsx
//
// Me (phases/5-portal-chat.md): details (read only until Phase 9), language, Telegram notices,
// where we talk (Patient chooses missions), devices signed in, who can read the messages, sign
// out (components/patient-portal/MeScreen).
import { cookies } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { readPortalMe } from "@/lib/portal/me"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { MeScreen } from "@/components/patient-portal/MeScreen"

export const dynamic = "force-dynamic"

export default async function Page() {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const me = await readPortalMe(check.session)
  if (!me) notFound()
  return <MeScreen initial={me} />
}

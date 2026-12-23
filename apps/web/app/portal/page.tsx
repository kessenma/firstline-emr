// apps/web/app/portal/page.tsx
//
// The patient portal's home. Signed in: the placeholder until Phase 5 brings the messages
// (components/patient-portal/PortalHome). No sign-in: the sign-in page. A sign-in that ended
// (idle, too old, the mission switched back to Telegram, …): the signed-out page, which says why.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { isPatientLanguage } from "@firstline/shared/org"
import { portalSessionInfo } from "@/lib/portal/session/info"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { PortalHome } from "@/components/patient-portal/PortalHome"

export default async function Page() {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const info = await portalSessionInfo(check.session)
  const language = info.sessionLanguage ?? (isPatientLanguage(info.patient.language) ? info.patient.language : "English")
  return <PortalHome info={info} language={language} />
}

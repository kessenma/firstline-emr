// apps/web/app/portal/(app)/health/page.tsx
//
// My health: allergies, current medicines, health problems (Phase 7), with the patient's own
// changes to allergies and medicines (Phase 9)
// (components/patient-portal/health/HealthScreen, which reads GET /api/portal/health). No
// sign-in: the sign-in page. A sign-in that ended: the signed-out page.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { portalSessionInfo } from "@/lib/portal/session/info"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { PortalPageFrame } from "@/components/patient-portal/documents/PortalPageFrame"
import { HealthScreen } from "@/components/patient-portal/health/HealthScreen"

export default async function Page() {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const info = await portalSessionInfo(check.session)
  const language = info.sessionLanguage ?? info.patient.language
  return (
    <PortalPageFrame language={language} clinic={info.clinic.name} mission={info.mission?.name ?? null}>
      <HealthScreen language={language} />
    </PortalPageFrame>
  )
}

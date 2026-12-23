// apps/web/app/portal/(app)/documents/page.tsx
//
// The patient's Documents (Phase 7): prescriptions, visit summaries, health questions
// (components/patient-portal/documents/DocumentsScreen, which reads GET /api/portal/documents).
// No sign-in: the sign-in page. A sign-in that ended: the signed-out page, which says why.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { portalSessionInfo } from "@/lib/portal/session/info"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { DocumentsScreen } from "@/components/patient-portal/documents/DocumentsScreen"
import { PortalPageFrame } from "@/components/patient-portal/documents/PortalPageFrame"

export default async function Page() {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const info = await portalSessionInfo(check.session)
  const language = info.sessionLanguage ?? info.patient.language
  return (
    <PortalPageFrame language={language} clinic={info.clinic.name} mission={info.mission?.name ?? null}>
      <DocumentsScreen language={language} />
    </PortalPageFrame>
  )
}

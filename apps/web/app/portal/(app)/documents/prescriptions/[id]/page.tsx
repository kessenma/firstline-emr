// apps/web/app/portal/(app)/documents/prescriptions/[id]/page.tsx
//
// One prescription sent to the patient, with the pharmacy QR and no access code (Phase 7, D22;
// components/patient-portal/documents/PrescriptionScreen, which reads
// GET /api/portal/prescriptions/{id}: another patient's id is a 404 there). No sign-in: the
// sign-in page. A sign-in that ended: the signed-out page.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { portalSessionInfo } from "@/lib/portal/session/info"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { PortalPageFrame } from "@/components/patient-portal/documents/PortalPageFrame"
import { PrescriptionScreen } from "@/components/patient-portal/documents/PrescriptionScreen"

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const info = await portalSessionInfo(check.session)
  const language = info.sessionLanguage ?? info.patient.language
  return (
    <PortalPageFrame language={language} clinic={info.clinic.name} mission={info.mission?.name ?? null}>
      <PrescriptionScreen id={id} language={language} />
    </PortalPageFrame>
  )
}

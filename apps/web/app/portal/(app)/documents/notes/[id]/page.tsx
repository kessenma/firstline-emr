// apps/web/app/portal/(app)/documents/notes/[id]/page.tsx
//
// One note the care team shared with the patient (patient portal Phase 14;
// components/patient-portal/documents/NoteScreen, which reads GET /api/portal/notes/{id}: another
// patient's note, or one no longer shared, is a 404 there). No sign-in: the sign-in page. A
// sign-in that ended: the signed-out page.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { portalSessionInfo } from "@/lib/portal/session/info"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { PortalPageFrame } from "@/components/patient-portal/documents/PortalPageFrame"
import { NoteScreen } from "@/components/patient-portal/documents/NoteScreen"

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const info = await portalSessionInfo(check.session)
  const language = info.sessionLanguage ?? info.patient.language
  return (
    <PortalPageFrame language={language} clinic={info.clinic.name} mission={info.mission?.name ?? null}>
      <NoteScreen id={id} language={language} />
    </PortalPageFrame>
  )
}

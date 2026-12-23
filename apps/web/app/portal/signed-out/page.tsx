// apps/web/app/portal/signed-out/page.tsx
//
// Why a sign-in ended, in the patient's language, with the mission's numbers ("You were signed
// out after 30 minutes without use."), and how to open the portal again. The reason and numbers
// come from the session row the cookie still points at; after Sign out (which clears the cookie)
// from `?reason=` and `?lang=`, taken only from the known lists.
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { SESSION_END_REASONS, type SessionEndReason } from "@firstline/shared/patient-portal"
import { toPatientLanguage } from "@firstline/shared/org"
import { getPool } from "@/db/connection"
import { getOrgDisplayName } from "@/lib/org/profile"
import { telegramBotName } from "@/lib/portal/session/botName"
import { endTextFor } from "@/lib/portal/session/endTexts"
import { pageLanguage } from "@/lib/portal/session/language"
import { peekPortalSession } from "@/lib/portal/session/read"
import { SignedOut } from "@/components/patient-portal/SignInScreens"

function reasonFrom(value: unknown): SessionEndReason | null {
  return typeof value === "string" && (SESSION_END_REASONS as readonly string[]).includes(value)
    ? (value as SessionEndReason)
    : null
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; reason?: string }>
}) {
  const { lang, reason } = await searchParams
  const facts = await peekPortalSession(await cookies())
  if (facts && !facts.ended) redirect("/portal")

  let language = pageLanguage(lang, (await headers()).get("accept-language"))
  if (facts) {
    const { rows } = await getPool().query<{ language: string | null }>(
      `select language from patients where id = $1`,
      [facts.patientId],
    )
    if (rows[0]) language = toPatientLanguage(rows[0].language)
  }
  const clinic = await getOrgDisplayName()
  const reasonText = endTextFor({
    reason: facts?.reason ?? reasonFrom(reason),
    idleMinutes: facts?.idleMinutes ?? null,
    maxHours: facts?.maxHours ?? null,
    clinic,
    language,
  })
  return <SignedOut language={language} clinic={clinic} reasonText={reasonText} botName={telegramBotName()} />
}

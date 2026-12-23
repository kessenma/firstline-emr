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
import { modeFromFacts, readChannelFacts } from "@/lib/patient-channel/decide"
import { telegramBotName } from "@/lib/portal/session/botName"
import { endTextFor, signedOutReason } from "@/lib/portal/session/endTexts"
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
  const ended = signedOutReason(facts?.reason, reasonFrom(reason))
  // The portal is gone for this patient (their mission went back to Telegram): no way back in to
  // offer. A chooser patient who picked Telegram (also `mode_changed`) may still sign in again.
  const portalGone = facts ? modeFromFacts(await readChannelFacts(facts.patientId)) === "telegram" : false
  const reasonText = endTextFor({
    reason: ended.reason,
    idleMinutes: facts?.idleMinutes ?? null,
    maxHours: facts?.maxHours ?? null,
    clinic,
    language,
    // The cookie still points at the ended row: this browser didn't sign itself out (its own
    // Sign out clears the cookie), so a sign-out came from another device (endTexts.ts).
    endedElsewhere: ended.endedElsewhere,
  })
  return (
    <SignedOut
      language={language}
      clinic={clinic}
      reasonText={reasonText}
      botName={telegramBotName()}
      portalGone={portalGone}
    />
  )
}

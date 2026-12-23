// apps/web/app/portal/(app)/messages/page.tsx
//
// The portal's home: the conversation with the care team, chat first (D11). The first page of
// messages comes with the page (quick on slow networks); the conversation then polls
// (components/patient-portal/Conversation). `?ask=details` (Me → "Ask the care team to change
// something") starts the composer with a short request.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { openCallInvite } from "@/lib/portal/calls"
import { PAGE_SIZE } from "@/lib/portal/messages/shape"
import { listPortalMessages, readThroughOf } from "@/lib/portal/messages/store"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { MessagesScreen } from "@/components/patient-portal/MessagesScreen"

export const dynamic = "force-dynamic"

export default async function Page({ searchParams }: { searchParams: Promise<{ ask?: string }> }) {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  const { session } = check
  const [messages, readThrough, callUrl] = await Promise.all([
    listPortalMessages(session.chatId, { before: null, after: null, limit: PAGE_SIZE }),
    readThroughOf(session.patientId),
    openCallInvite(session.patientId),
  ])
  const { ask } = await searchParams
  return (
    <MessagesScreen
      initial={{ messages, readThrough }}
      callUrl={callUrl}
      askDetails={ask === "details"}
      onTelegram={session.mode === "chooser" && session.channel !== "portal"}
    />
  )
}

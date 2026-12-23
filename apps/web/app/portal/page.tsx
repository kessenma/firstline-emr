// apps/web/app/portal/page.tsx
//
// The patient portal's address. Signed in: the conversation, chat first (D11,
// /portal/messages). No sign-in: the sign-in page. A sign-in that ended (idle, too old, the
// mission switched back to Telegram, …): the signed-out page, which says why.
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { portalSessionFromCookies } from "@/lib/portal/session/read"

export const dynamic = "force-dynamic"

export default async function Page() {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  redirect("/portal/messages")
}

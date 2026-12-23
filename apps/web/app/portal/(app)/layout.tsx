// apps/web/app/portal/(app)/layout.tsx
//
// The signed-in portal (phases/5-portal-chat.md): the header with the clinic and the language
// menu, the tab bar, and the page's direction from the language shown
// (components/patient-portal/PortalAppShell). No sign-in: the sign-in page; an ended one: the
// signed-out page, which says why.
import type React from "react"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { portalSessionInfo } from "@/lib/portal/session/info"
import { portalSessionFromCookies } from "@/lib/portal/session/read"
import { PortalAppShell } from "@/components/patient-portal/PortalAppShell"

export const dynamic = "force-dynamic"

export default async function Layout({ children }: { children: React.ReactNode }) {
  const check = await portalSessionFromCookies(await cookies())
  if (!check.ok) redirect(check.reason ? "/portal/signed-out" : "/portal/sign-in")
  return <PortalAppShell initialInfo={await portalSessionInfo(check.session)}>{children}</PortalAppShell>
}

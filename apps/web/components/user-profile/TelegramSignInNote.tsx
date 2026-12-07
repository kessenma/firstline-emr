// apps/web/components/user-profile/TelegramSignInNote.tsx
"use client"

// In the two-step sign-in section: whether sign-ins can be approved in
// Telegram, and a nudge to add an authenticator app when Telegram is the only
// second step (organization sign-in plan, D7).

import { useEffect, useState } from "react"
import { useSession } from "next-auth/react"
import { Send, AlertTriangle } from "lucide-react"
import type { StaffBotMe } from "@firstline/shared/staff-bot"

export function TelegramSignInNote({ email, hasPasskey }: { email: string; hasPasskey: boolean }) {
  const { data: session } = useSession()
  const token = (session?.user as { token?: string } | undefined)?.token
  const [canApprove, setCanApprove] = useState(false)
  const [hasTotp, setHasTotp] = useState<boolean | null>(null)

  useEffect(() => {
    if (!token || !email) return
    let cancelled = false
    const headers = { Authorization: `Bearer ${token}` }
    Promise.all([
      fetch("/api/staff-bot/me", { headers }).then((r) => (r.ok ? (r.json() as Promise<StaffBotMe>) : null)),
      fetch(`/api/auth/2fa/status?email=${encodeURIComponent(email)}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([me, status]) => {
        if (cancelled) return
        setCanApprove(!!me?.signInApproval)
        setHasTotp(status ? !!status.hasTotp : null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [token, email])

  if (!canApprove) return null
  const onlyTelegram = hasTotp === false && !hasPasskey

  return (
    <div className="flex flex-col gap-2 pb-4 pl-4">
      <p className="flex items-center gap-2 text-sm">
        <Send className="h-4 w-4 text-primary" />
        You can approve sign-ins in Telegram: tap the number shown on the sign-in screen.
      </p>
      {onlyTelegram && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          Telegram is your only second step. Add an authenticator app below as a backup, in case
          Telegram can&apos;t be reached.
        </p>
      )}
    </div>
  )
}

export default TelegramSignInNote

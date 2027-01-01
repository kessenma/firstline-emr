// apps/web/components/auth/TelegramApproval.tsx
"use client"

// Second sign-in step through the staff Telegram bot: shows a number, the
// person taps the same number in Telegram, and the screen signs in once the
// server says it's approved (organization sign-in plan, D6).

import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Send } from "lucide-react"
import type { TelegramApprovalStarted, TelegramApprovalStatus } from "@firstline/shared/2fa"
import { Button } from "@/components/ui/button"
import { t } from "@firstline/shared/i18n"

const POLL_MS = 2000

type Phase =
  | { kind: "starting" }
  | { kind: "waiting"; started: TelegramApprovalStarted }
  | { kind: "approved" }
  | { kind: "stopped"; message: string }

export function TelegramApproval({
  loginToken,
  onToken,
}: {
  loginToken: string
  /** Called once with the token that finishes sign-in. */
  onToken: (token: string) => void
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "starting" })
  const [secondsLeft, setSecondsLeft] = useState(0)
  const done = useRef(false)
  // Kept in a ref so a parent re-render doesn't restart polling.
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  const start = useCallback(async () => {
    setPhase({ kind: "starting" })
    try {
      const r = await fetch("/api/auth/2fa/telegram/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loginToken, platform: "web" }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        setPhase({ kind: "stopped", message: data.error || "Couldn't send the request to Telegram." })
        return
      }
      setPhase({ kind: "waiting", started: data as TelegramApprovalStarted })
    } catch {
      setPhase({ kind: "stopped", message: "Couldn't reach the server. Check your connection." })
    }
  }, [loginToken])

  useEffect(() => {
    start()
  }, [start])

  // Poll until decided, and count down.
  useEffect(() => {
    if (phase.kind !== "waiting") return
    const { confirmationId, expiresAt } = phase.started
    const tick = () => setSecondsLeft(Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000)))
    tick()
    const countdown = setInterval(tick, 1000)
    let stopped = false
    const poll = async () => {
      if (stopped || done.current) return
      try {
        const r = await fetch("/api/auth/2fa/telegram/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ loginToken, confirmationId }),
        })
        const data = (await r.json().catch(() => ({}))) as TelegramApprovalStatus & { error?: string }
        if (!r.ok) {
          setPhase({ kind: "stopped", message: data.error || "Sign-in expired. Go back and sign in again." })
          return
        }
        if (data.status === "approved" && data.token && !done.current) {
          done.current = true
          setPhase({ kind: "approved" })
          onTokenRef.current(data.token)
          return
        }
        if (data.status === "denied") {
          setPhase({
            kind: "stopped",
            message:
              data.reason === "not_me"
                ? "Denied in Telegram (Not me). Nobody was signed in."
                : "Denied: a different number was tapped in Telegram.",
          })
          return
        }
        if (data.status !== "pending") {
          setPhase({ kind: "stopped", message: "The request expired. Send a new one." })
          return
        }
      } catch {
        // Keep trying: the connection may come back before it expires.
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS)
    }
    let timer = setTimeout(poll, POLL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
      clearInterval(countdown)
    }
  }, [phase, loginToken])

  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border p-4 text-center">
      <p className="flex items-center gap-2 font-medium">
        <Send className="h-4 w-4" /> Approve in Telegram
      </p>
      {phase.kind === "starting" && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}
      {phase.kind === "waiting" && (
        <>
          <p className="text-sm text-muted-foreground">Open Telegram and tap this number:</p>
          <p className="font-mono text-5xl font-semibold tracking-widest" aria-live="polite">
            {phase.started.matchNumber}
          </p>
          <p className="text-xs text-muted-foreground">
            {secondsLeft > 0 ? t("Waiting… {time}", { time: `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}` }) : "Checking…"}
          </p>
        </>
      )}
      {phase.kind === "approved" && <p className="text-sm">Approved. Signing in…</p>}
      {phase.kind === "stopped" && (
        <>
          <p className="text-sm text-muted-foreground">{phase.message}</p>
          <Button type="button" intent="outline" size="sm" onClick={start}>
            Send a new request
          </Button>
        </>
      )}
    </div>
  )
}

export default TelegramApproval

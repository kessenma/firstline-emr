// apps/web/components/patient-portal-prototype/SignInScreens.tsx
//
// Screens 1 and 2: signing in from the Telegram link, and on another device
// with a number the patient confirms in Telegram. No passwords.
"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, CheckCircle2, Clock, Loader2 } from "lucide-react"
import { MESSAGING_CHANNELS } from "@firstline/shared/messaging"
import { buttonVariants } from "@/components/ui/button"
import { TelegramIcon } from "@/components/icons/TelegramIcon"
import { OrgLogo } from "@/components/org/OrgLogo"
import { cn } from "@/lib/utils"
import { CLINIC, SIGN_IN_NUMBER } from "./mockData"
import { PortalShell, PROTO_BASE } from "./PortalShell"

const bigButton = cn(buttonVariants({ size: "lg" }), "h-14 w-full text-lg no-underline")
const TELEGRAM_BLUE = MESSAGING_CHANNELS.telegram.brandColor

export function SignInFromTelegram() {
  return (
    <PortalShell>
      <div className="flex grow flex-col items-center justify-center gap-6 px-6 py-12 text-center">
        <OrgLogo size={72} className="rounded-xl" />
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold">Welcome</h1>
          <p className="text-lg text-muted-foreground">
            Continue to your messages from <span className="font-semibold text-foreground">{CLINIC}</span>
          </p>
        </div>
        <Link href={`${PROTO_BASE}/home-a`} className={bigButton}>
          Continue <ArrowRight className="ms-2 h-5 w-5 rtl:-scale-x-100" />
        </Link>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Clock className="h-4 w-4" /> This link works once and expires in 10 minutes
        </p>
      </div>
    </PortalShell>
  )
}

/**
 * A QR-code look-alike: a fixed pattern with the three corner squares. Not a
 * real code (the prototype adds no QR library).
 */
export function QrPlaceholder({ size = 176 }: { size?: number }) {
  const n = 25
  const cells: [number, number][] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const inFinder = (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8)
      if (inFinder) continue
      // Fixed pseudo-random pattern from the coordinates (same on every render).
      const r = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
      if (r - Math.floor(r) < 0.45) cells.push([x, y])
    }
  }
  const finder = (fx: number, fy: number) => (
    <g key={`${fx}-${fy}`}>
      <rect x={fx} y={fy} width="7" height="7" fill="currentColor" />
      <rect x={fx + 1} y={fy + 1} width="5" height="5" fill="white" />
      <rect x={fx + 2} y={fy + 2} width="3" height="3" fill="currentColor" />
    </g>
  )
  return (
    <svg
      viewBox={`-1 -1 ${n + 2} ${n + 2}`}
      width={size}
      height={size}
      role="img"
      aria-label="QR code to open Telegram (placeholder)"
      className="rounded-lg bg-white p-1 text-neutral-900"
      shapeRendering="crispEdges"
    >
      <rect x="-1" y="-1" width={n + 2} height={n + 2} fill="white" />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />
      ))}
      {finder(0, 0)}
      {finder(n - 7, 0)}
      {finder(0, n - 7)}
    </svg>
  )
}

export function SignInOtherDevice() {
  const [approved, setApproved] = useState(false)
  const digits = SIGN_IN_NUMBER.replace(/\s/g, "").split("")
  return (
    <PortalShell>
      <div className="flex grow flex-col items-center gap-6 px-6 py-8 text-center">
        <OrgLogo size={48} className="rounded-lg" />
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Sign in on this device</h1>
          <p className="text-muted-foreground">Open Telegram on your phone. Tap “Yes” if you see this number.</p>
        </div>

        <div className="flex items-center gap-1.5" dir="ltr" aria-label={`Number ${SIGN_IN_NUMBER}`}>
          {digits.map((d, i) => (
            <span key={i} className="flex items-center">
              <span className="flex h-14 w-11 items-center justify-center rounded-lg border border-border bg-card font-mono text-3xl font-semibold shadow-xs">
                {d}
              </span>
              {i === 2 && <span className="w-3" />}
            </span>
          ))}
        </div>

        {approved ? (
          <div className="flex w-full flex-col items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            <p className="font-medium">You said yes in Telegram. Signing you in…</p>
            <Link href={`${PROTO_BASE}/home-a`} className={bigButton}>
              Go to my portal
            </Link>
          </div>
        ) : (
          <>
            <a href={`${PROTO_BASE}/telegram/approve`} className={cn(bigButton, "text-white")} style={{ backgroundColor: TELEGRAM_BLUE }}>
              <TelegramIcon fill="white" className="me-2 h-6 w-6" /> Open Telegram
            </a>
            <div className="flex flex-col items-center gap-2">
              <QrPlaceholder />
              <p className="text-sm text-muted-foreground">Or scan this with your phone’s camera</p>
            </div>
            <div className="flex w-full items-center justify-center gap-2 rounded-xl bg-muted px-4 py-3 text-sm" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Waiting for you to confirm in Telegram…
            </div>
            <p className="text-xs text-muted-foreground">The number changes after 5 minutes.</p>
          </>
        )}

        <button
          type="button"
          onClick={() => setApproved((v) => !v)}
          className="rounded-md border border-dashed border-muted-foreground/50 px-3 py-1.5 text-xs text-muted-foreground"
        >
          Prototype: {approved ? "back to waiting" : "pretend I tapped “Yes” in Telegram"}
        </button>
      </div>
    </PortalShell>
  )
}

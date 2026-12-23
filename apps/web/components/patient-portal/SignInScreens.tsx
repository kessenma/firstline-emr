// apps/web/components/patient-portal/SignInScreens.tsx
//
// The sign-in screens of the patient portal (look copied from the prototype's SignInScreens,
// branch patient-portal-prototype; flows: docs/features/patient-portal/README.md → Sign-in A
// and B):
//
//   LinkLanding    /portal/open#<token>: the clinic's name and one button. The token is read
//                  from the fragment (never sent to the server on GET) and POSTed on the tap;
//                  on success the fragment is dropped from the address and /portal opens.
//   PairingScreen  /portal/sign-in: a 6-digit number, a QR that opens the bot with it, "Open
//                  Telegram", polling every 2 s, a new number after 5 minutes.
//   SignedOut      /portal/signed-out: why the sign-in ended, and how to open the portal again.
"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react"
import QRCode from "qrcode"
import { MESSAGING_CHANNELS } from "@firstline/shared/messaging"
import { LANGUAGE_TAGS, type PatientLanguage } from "@firstline/shared/org"
import {
  PORTAL_ROUTES,
  PORTAL_TIMINGS,
  fillText,
  portalText,
  type PairingPollAnswer,
  type PairingStartAnswer,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import { buttonVariants } from "@/components/ui/button"
import { TelegramIcon } from "@/components/icons/TelegramIcon"
import { OrgLogo } from "@/components/org/OrgLogo"
import { cn } from "@/lib/utils"
import { PortalShell } from "./PortalShell"

const bigButton = cn(buttonVariants({ size: "lg" }), "h-14 w-full text-lg no-underline")
const TELEGRAM_BLUE = MESSAGING_CHANNELS.telegram.brandColor

type SignInKey = PortalTextKey<"signIn">

function useText(language: PatientLanguage) {
  return useCallback(
    (key: SignInKey, values: Record<string, string | number> = {}) =>
      fillText(portalText("signIn", key, language), values),
    [language],
  )
}

/** "?lang=ar" for links between the signed-out pages (nothing for English). */
export function langQuery(language: PatientLanguage): string {
  return language === "English" ? "" : `?lang=${LANGUAGE_TAGS[language]}`
}

function botUrl(botName: string | null): string | null {
  return botName ? `https://t.me/${botName}` : null
}

function TelegramButton({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className={cn(bigButton, "text-white")} style={{ backgroundColor: TELEGRAM_BLUE }}>
      <TelegramIcon fill="white" className="me-2 h-6 w-6" /> {label}
    </a>
  )
}

function Notice({ tone, children }: { tone: "muted" | "error" | "ok"; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "flex w-full flex-col items-center gap-2 rounded-xl px-4 py-3 text-sm",
        tone === "muted" && "bg-muted",
        tone === "error" && "border border-destructive/40 bg-destructive/10 text-foreground",
        tone === "ok" && "border border-emerald-500/40 bg-emerald-500/10",
      )}
    >
      {children}
    </div>
  )
}

// ── A. Link landing ────────────────────────────────────────────────────────────────────────

type LandingState = "ready" | "working" | "used" | "not_used" | "no_link" | "error"

export function LinkLanding({
  language,
  clinic,
  botName,
}: {
  language: PatientLanguage
  clinic: string
  botName: string | null
}) {
  const t = useText(language)
  const token = useRef<string | null>(null)
  const [state, setState] = useState<LandingState>("ready")

  useEffect(() => {
    const fromHash = window.location.hash.replace(/^#/, "")
    if (/^[A-Za-z0-9_-]{40,64}$/.test(fromHash)) token.current = fromHash
    else setState("no_link")
  }, [])

  const dropFragment = () => {
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
  }

  async function open() {
    if (!token.current) return setState("no_link")
    setState("working")
    try {
      const res = await fetch(PORTAL_ROUTES.api.signInLink, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.current }),
        credentials: "same-origin",
      })
      if (res.ok) {
        dropFragment()
        token.current = null
        window.location.replace(PORTAL_ROUTES.pages.home)
        return
      }
      if (res.status === 410) {
        dropFragment()
        token.current = null
        return setState("used")
      }
      if (res.status === 404) {
        dropFragment()
        token.current = null
        return setState("not_used")
      }
      setState("error")
    } catch {
      setState("error")
    }
  }

  const telegram = botUrl(botName)
  return (
    <PortalShell language={language}>
      <div className="flex grow flex-col items-center justify-center gap-6 px-6 py-12 text-center" data-portal-screen="open">
        <OrgLogo size={72} className="rounded-xl" />
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold">{t("openTitle")}</h1>
          <p className="text-lg text-muted-foreground">{t("openLead", { clinic })}</p>
        </div>

        {(state === "ready" || state === "working" || state === "error") && (
          <>
            <button type="button" onClick={open} disabled={state === "working"} className={bigButton}>
              {state === "working" ? (
                <>
                  <Loader2 className="me-2 h-5 w-5 animate-spin" /> {t("openWorking")}
                </>
              ) : (
                t("openButton")
              )}
            </button>
            {state === "error" ? (
              <Notice tone="error">{t("errorGeneric")}</Notice>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Clock className="h-4 w-4 shrink-0" /> {t("openOnce", { minutes: PORTAL_TIMINGS.linkTtlMin })}
              </p>
            )}
          </>
        )}

        {(state === "used" || state === "no_link") && (
          <>
            <Notice tone={state === "used" ? "error" : "muted"}>
              <p>{state === "used" ? t("openUsed") : t("openNoLink", { clinic })}</p>
              <p className="text-muted-foreground">{t("askBot", { clinic })}</p>
            </Notice>
            {telegram && <TelegramButton href={telegram} label={t("openTelegram")} />}
            <a href={`${PORTAL_ROUTES.pages.signIn}${langQuery(language)}`} className="text-sm text-primary hover:underline">
              {t("useNumberInstead")}
            </a>
          </>
        )}

        {state === "not_used" && <Notice tone="muted">{t("notUsed")}</Notice>}
      </div>
    </PortalShell>
  )
}

// ── B. Another device ──────────────────────────────────────────────────────────────────────

type PairingState =
  | { kind: "starting" }
  | { kind: "waiting"; pairing: PairingStartAnswer; qr: string | null }
  | { kind: "approved" }
  | { kind: "denied" }
  | { kind: "expired" }
  | { kind: "too_many" }
  | { kind: "not_used" }
  | { kind: "error" }

export function PairingScreen({ language, clinic }: { language: PatientLanguage; clinic: string }) {
  const t = useText(language)
  const [state, setState] = useState<PairingState>({ kind: "starting" })
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const current = useRef<string | null>(null)

  const stopPolling = () => {
    if (pollTimer.current) clearTimeout(pollTimer.current)
    pollTimer.current = null
  }

  const start = useCallback(async () => {
    stopPolling()
    current.current = null
    setState({ kind: "starting" })
    try {
      const res = await fetch(PORTAL_ROUTES.api.pairing, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        credentials: "same-origin",
      })
      if (res.status === 429) return setState({ kind: "too_many" })
      if (!res.ok) return setState({ kind: "error" })
      const pairing = (await res.json()) as PairingStartAnswer
      const qr = pairing.botLink
        ? await QRCode.toDataURL(pairing.botLink, { width: 352, margin: 1, errorCorrectionLevel: "M" }).catch(() => null)
        : null
      current.current = pairing.pairingId
      setState({ kind: "waiting", pairing, qr })
    } catch {
      setState({ kind: "error" })
    }
  }, [])

  // Poll while a number is shown and the page is visible.
  const poll = useCallback(async () => {
    const id = current.current
    if (!id) return
    if (document.hidden) {
      pollTimer.current = setTimeout(poll, PORTAL_TIMINGS.pairingPollSec * 1000)
      return
    }
    try {
      const res = await fetch(PORTAL_ROUTES.api.pairingStatus(id), { credentials: "same-origin", cache: "no-store" })
      if (current.current !== id) return
      if (res.status === 404) return setState({ kind: "not_used" })
      if (res.ok) {
        const { status } = (await res.json()) as PairingPollAnswer
        if (status === "signed_in") {
          current.current = null
          setState({ kind: "approved" })
          window.location.replace(PORTAL_ROUTES.pages.home)
          return
        }
        if (status === "denied") {
          current.current = null
          return setState({ kind: "denied" })
        }
        if (status === "expired" || status === "gone") {
          current.current = null
          // A new number after 5 minutes, while someone is looking at the page.
          if (status === "expired" && !document.hidden) return void start()
          return setState({ kind: "expired" })
        }
      }
    } catch {
      // Network hiccup: try again on the next beat.
    }
    pollTimer.current = setTimeout(poll, PORTAL_TIMINGS.pairingPollSec * 1000)
  }, [start])

  useEffect(() => {
    void start()
    return stopPolling
  }, [start])

  useEffect(() => {
    if (state.kind !== "waiting") return
    stopPolling()
    pollTimer.current = setTimeout(poll, PORTAL_TIMINGS.pairingPollSec * 1000)
    const onVisible = () => {
      if (!document.hidden && current.current) {
        stopPolling()
        void poll()
      }
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      stopPolling()
    }
  }, [state.kind, poll])

  const newNumber = (
    <button type="button" onClick={() => void start()} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 w-full")}>
      <RefreshCw className="me-2 h-5 w-5" /> {t("signInNewNumber")}
    </button>
  )

  return (
    <PortalShell language={language}>
      <div className="flex grow flex-col items-center gap-6 px-6 py-8 text-center" data-portal-screen="sign-in">
        <OrgLogo size={48} className="rounded-lg" />
        <h1 className="text-2xl font-semibold">{t("signInTitle")}</h1>

        {state.kind === "starting" && <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />}

        {state.kind === "waiting" && (
          <>
            <p className="text-muted-foreground">
              {state.pairing.botLink ? t("signInLeadBot", { clinic }) : t("signInLeadNoBot", { clinic })}
            </p>
            <div
              className="flex items-center gap-1.5"
              dir="ltr"
              role="img"
              aria-label={t("numberLabel", { code: state.pairing.code.split("").join(" ") })}
              data-pairing-code={state.pairing.code}
            >
              {state.pairing.code.split("").map((d, i) => (
                <span key={i} className="flex items-center" aria-hidden>
                  <span className="flex h-14 w-11 items-center justify-center rounded-lg border border-border bg-card font-mono text-3xl font-semibold shadow-xs">
                    {d}
                  </span>
                  {i === 2 && <span className="w-3" />}
                </span>
              ))}
            </div>
            {state.pairing.botLink && <TelegramButton href={state.pairing.botLink} label={t("openTelegram")} />}
            {state.qr && (
              <div className="flex flex-col items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={state.qr} width={176} height={176} alt={t("qrAlt")} className="rounded-lg bg-white p-1" />
                <p className="text-sm text-muted-foreground">{t("signInScan")}</p>
              </div>
            )}
            <Notice tone="muted">
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> {t("signInWaiting")}
              </span>
            </Notice>
            <p className="text-xs text-muted-foreground">{t("signInChanges", { minutes: PORTAL_TIMINGS.pairingTtlMin })}</p>
          </>
        )}

        {state.kind === "approved" && (
          <Notice tone="ok">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            <p className="font-medium">{t("signInApproved")}</p>
          </Notice>
        )}

        {state.kind === "denied" && (
          <>
            <Notice tone="error">{t("signInDenied")}</Notice>
            {newNumber}
          </>
        )}

        {state.kind === "expired" && (
          <>
            <Notice tone="muted">{t("signInExpired")}</Notice>
            {newNumber}
          </>
        )}

        {state.kind === "too_many" && (
          <>
            <Notice tone="error">{t("signInTooMany", { minutes: PORTAL_TIMINGS.pairingStartWindowMin })}</Notice>
            {newNumber}
          </>
        )}

        {state.kind === "not_used" && <Notice tone="muted">{t("notUsed")}</Notice>}

        {state.kind === "error" && (
          <>
            <Notice tone="error">{t("errorGeneric")}</Notice>
            {newNumber}
          </>
        )}

        <p className="mt-auto text-sm text-muted-foreground">{t("signInFromPhone")}</p>
      </div>
    </PortalShell>
  )
}

// ── Signed out ─────────────────────────────────────────────────────────────────────────────

export function SignedOut({
  language,
  clinic,
  reasonText,
  botName,
  portalGone = false,
}: {
  language: PatientLanguage
  clinic: string
  /** endTextFor(...): why the sign-in ended, in the page's language, with the mission's numbers. */
  reasonText: string
  botName: string | null
  /**
   * The clinic stopped using the portal for this patient (`mode_changed`): no "open the portal
   * again" and no sign-in with a number, which would only end on "the portal isn't used".
   */
  portalGone?: boolean
}) {
  const t = useText(language)
  const telegram = botUrl(botName)
  return (
    <PortalShell language={language}>
      <div className="flex grow flex-col items-center justify-center gap-6 px-6 py-12 text-center" data-portal-screen="signed-out">
        <OrgLogo size={56} className="rounded-xl" />
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold">{t("signedOutTitle")}</h1>
          <p className="text-lg" data-portal-end-reason="">
            {reasonText}
          </p>
          {!portalGone && <p className="text-muted-foreground">{t("signInAgain", { clinic })}</p>}
        </div>
        {telegram && <TelegramButton href={telegram} label={t("openTelegram")} />}
        {!portalGone && (
          <a href={`${PORTAL_ROUTES.pages.signIn}${langQuery(language)}`} className="text-sm text-primary hover:underline">
            {t("useNumberInstead")}
          </a>
        )}
      </div>
    </PortalShell>
  )
}

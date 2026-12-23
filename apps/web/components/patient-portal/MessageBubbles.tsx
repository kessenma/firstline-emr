// apps/web/components/patient-portal/MessageBubbles.tsx
//
// One message of the portal conversation, messenger style (look from the prototype's
// Conversation.tsx, branch patient-portal-prototype): the care team on the start side with an
// avatar and the staff name as stored, the patient's own bubbles on the end side. Logical
// classes (ms/me, ps/pe, start/end) so right-to-left pages mirror by themselves; times keep
// Western digits. Files load through /api/portal/media (the patient's own chat only).
"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { AlertCircle, FileText, Image as ImageIcon, Languages, Loader2, Pause, Pill, Play, Video } from "lucide-react"
import { PORTAL_ROUTES, type PortalMessage } from "@firstline/shared/patient-portal"
import type { PatientLanguage } from "@firstline/shared/org"
import { buttonVariants } from "@/components/ui/button"
import { DOCUMENT_PAGES } from "@/lib/portal/documentsRules"
import { cn } from "@/lib/utils"
import { usePortal } from "./PortalAppShell"
import { dateLocale, useHydrated } from "./portalClient"
import { dayLabel, initialsOf } from "./conversationState"

export const staffBubble =
  "rounded-2xl rounded-es-md bg-muted px-4 py-3 text-[15px] leading-snug text-foreground whitespace-pre-wrap break-words"
export const patientBubble =
  "rounded-2xl rounded-ee-md bg-primary px-4 py-3 text-[15px] leading-snug text-primary-foreground whitespace-pre-wrap break-words"

export function formatTime(at: string, language: PatientLanguage): string {
  return new Intl.DateTimeFormat(dateLocale(language), { hour: "numeric", minute: "2-digit" }).format(new Date(at))
}

export function DaySeparator({ day }: { day: string }) {
  const { language, t } = usePortal()
  const label = dayLabel(day)
  const text =
    label.kind === "today"
      ? t("chat", "today")
      : label.kind === "yesterday"
        ? t("chat", "yesterday")
        : new Intl.DateTimeFormat(dateLocale(language), { day: "numeric", month: "long", year: "numeric" }).format(label.date)
  return (
    <div className="my-1 self-center rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground" data-portal-day="">
      {text}
    </div>
  )
}

function StaffAvatar({ name }: { name: string | null }) {
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--org-secondary,#359D98)]/15 text-xs font-semibold text-[var(--org-secondary,#359D98)]"
    >
      {initialsOf(name)}
    </span>
  )
}

function Time({ at }: { at: string }) {
  const { language } = usePortal()
  const hydrated = useHydrated()
  return (
    <time dateTime={at}>
      {hydrated && <bdi>{formatTime(at, language)}</bdi>}
    </time>
  )
}

function StaffRow({ m, children }: { m: PortalMessage; children: React.ReactNode }) {
  return (
    <div className="flex max-w-full items-start gap-2 self-start pe-10" data-portal-message={m.id} data-from="care_team">
      <span className="mt-5">
        <StaffAvatar name={m.senderName} />
      </span>
      <div className="min-w-0">
        {m.senderName && (
          <p className="mb-1 ps-1 text-xs font-semibold text-foreground">
            <bdi>{m.senderName}</bdi>
          </p>
        )}
        {children}
        <p className="mt-1 ps-1 text-[11px] text-muted-foreground">
          <Time at={m.at} />
        </p>
      </div>
    </div>
  )
}

export function PatientRow({
  id,
  footer,
  children,
}: {
  id?: string
  footer: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex max-w-full flex-col items-end self-end ps-10" data-portal-message={id} data-from="me">
      {children}
      <p className="mt-1 pe-1 text-[11px] text-muted-foreground">{footer}</p>
    </div>
  )
}

function TranslatedText({ original, translation }: { original: string; translation: string }) {
  const { t } = usePortal()
  const [showOriginal, setShowOriginal] = useState(false)
  return (
    <div className={staffBubble} data-portal-translated="">
      <p dir="auto">{showOriginal ? original : translation}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
        <Languages className="h-3.5 w-3.5" aria-hidden />
        <span>{t("chat", "translated")}</span>
        <span aria-hidden>·</span>
        <button
          type="button"
          onClick={() => setShowOriginal((v) => !v)}
          className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
        >
          {showOriginal ? t("chat", "showTranslation") : t("chat", "showOriginal")}
        </button>
      </div>
    </div>
  )
}

function mediaUrl(key: string): string {
  return PORTAL_ROUTES.api.media(key)
}

export function PhotoBubble({ src, caption, mine }: { src: string; caption: string; mine: boolean }) {
  const { t } = usePortal()
  return (
    <figure
      className={cn(
        "w-60 max-w-full overflow-hidden rounded-2xl border border-border bg-card",
        mine ? "rounded-ee-md" : "rounded-es-md",
      )}
    >
      <a href={src} target="_blank" rel="noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element -- the patient's own file, streamed by the portal */}
        <img src={src} alt={caption || t("chat", "photo")} loading="lazy" className="block max-h-80 min-h-24 w-full bg-muted object-cover" />
      </a>
      <figcaption className="flex items-center gap-1.5 px-3 py-2 text-xs text-muted-foreground">
        <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span dir="auto" className="whitespace-pre-wrap break-words">
          {caption || t("chat", "photo")}
        </span>
      </figcaption>
    </figure>
  )
}

/** Decorative waveform bars, the same for the same message. */
function bars(seed: string): number[] {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return Array.from({ length: 28 }, (_, i) => {
    h = (h * 1103515245 + 12345 + i) >>> 0
    return 25 + (h % 70)
  })
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/**
 * A voice note. The file is fetched once on the first tap and played from memory (works the same
 * in every browser, also those that want byte ranges for media).
 */
export function VoiceBubble({ src, mine, seed }: { src: string; mine: boolean; seed: string }) {
  const { t } = usePortal()
  const audio = useRef<HTMLAudioElement | null>(null)
  const objectUrl = useRef<string | null>(null)
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "failed">("idle")
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState<number | null>(null)

  useEffect(
    () => () => {
      audio.current?.pause()
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    },
    [],
  )

  async function toggle() {
    if (state === "playing") {
      audio.current?.pause()
      return
    }
    if (!audio.current) {
      setState("loading")
      try {
        const res = await fetch(src, { credentials: "same-origin" })
        if (!res.ok) throw new Error(String(res.status))
        objectUrl.current = URL.createObjectURL(await res.blob())
      } catch {
        setState("failed")
        return
      }
      const el = new Audio(objectUrl.current)
      el.addEventListener("loadedmetadata", () => {
        if (Number.isFinite(el.duration)) setDuration(el.duration)
      })
      el.addEventListener("timeupdate", () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration)
          setProgress(el.currentTime / el.duration)
        }
      })
      el.addEventListener("play", () => setState("playing"))
      el.addEventListener("pause", () => setState("paused"))
      el.addEventListener("ended", () => {
        setState("paused")
        setProgress(0)
      })
      audio.current = el
    }
    try {
      await audio.current.play()
    } catch {
      setState("failed")
    }
  }

  const heights = bars(seed)
  const played = Math.round(progress * heights.length)
  return (
    <div
      className={cn(
        mine ? patientBubble : staffBubble,
        "flex w-[17rem] max-w-full items-center gap-3 whitespace-normal",
      )}
      data-portal-voice=""
    >
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={state === "playing" ? t("chat", "pause") : `${t("chat", "play")}: ${t("chat", "voiceNote")}`}
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
          mine ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground",
        )}
      >
        {state === "loading" ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : state === "failed" ? (
          <AlertCircle className="h-5 w-5" />
        ) : state === "playing" ? (
          <Pause className="h-5 w-5" fill="currentColor" />
        ) : (
          <Play className="ms-0.5 h-5 w-5" fill="currentColor" />
        )}
      </button>
      {/* The waveform runs in time order, left to right, in every language (like the numbers). */}
      <span className="flex h-8 min-w-0 grow items-center gap-[2px] overflow-hidden" dir="ltr" aria-hidden>
        {heights.map((h, i) => (
          <span
            key={i}
            className={cn(
              "w-[3px] shrink-0 rounded-full",
              mine
                ? i < played
                  ? "bg-primary-foreground"
                  : "bg-primary-foreground/45"
                : i < played
                  ? "bg-primary"
                  : "bg-foreground/25",
            )}
            style={{ height: `${h}%` }}
          />
        ))}
      </span>
      <span className="shrink-0 whitespace-nowrap text-xs tabular-nums opacity-80">
        <bdi>{duration !== null ? formatDuration(duration) : t("chat", "voiceNote")}</bdi>
      </span>
    </div>
  )
}

function CallCard({ url, text }: { url: string; text: string }) {
  const { t } = usePortal()
  return (
    <div className="w-64 max-w-full rounded-2xl rounded-es-md border border-border bg-card p-4 shadow-xs" data-portal-call="">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Video className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t("chat", "videoCall")}</p>
          <p className="text-sm text-muted-foreground" dir="auto">
            {text || t("chat", "videoCallReady")}
          </p>
        </div>
      </div>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ size: "lg" }), "mt-3 h-12 w-full text-base no-underline")}
        data-portal-join=""
      >
        <Video className="me-2 h-5 w-5" aria-hidden /> {t("chat", "join")}
      </a>
    </div>
  )
}

function PrescriptionCard({ id, text }: { id: string; text: string }) {
  const { t } = usePortal()
  return (
    <div className="w-64 max-w-full rounded-2xl rounded-es-md border border-border bg-card p-4 shadow-xs" data-portal-prescription="">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Pill className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t("chat", "prescriptionCardTitle")}</p>
          {text && (
            <p className="text-sm text-muted-foreground" dir="auto">
              {text}
            </p>
          )}
        </div>
      </div>
      <Link
        href={DOCUMENT_PAGES.prescription(id)}
        className={cn(buttonVariants({ size: "lg" }), "mt-3 h-12 w-full text-base no-underline")}
        data-portal-open-prescription=""
      >
        {t("chat", "openPrescription")}
      </Link>
    </div>
  )
}

function FileBubble({ src, kind, caption, mine }: { src: string; kind: "video" | "file"; caption: string; mine: boolean }) {
  const { t } = usePortal()
  const Icon = kind === "video" ? Video : FileText
  return (
    <div className={cn(mine ? patientBubble : staffBubble, "flex items-center gap-3")}>
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 grow" dir="auto">
        {caption || t("chat", kind)}
      </span>
      <a href={src} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold underline underline-offset-2">
        {t("chat", "openFile")}
      </a>
    </div>
  )
}

/** The body of a message (no row): text, translation, photo, voice note, file, call or prescription card. */
function MessageBody({ m }: { m: PortalMessage }) {
  const mine = m.from === "me"
  if (m.card?.kind === "call") return <CallCard url={m.card.url} text={m.translatedText ?? m.text} />
  if (m.card?.kind === "prescription") return <PrescriptionCard id={m.card.id} text={m.text} />
  if (m.mediaKey && m.type === "image") return <PhotoBubble src={mediaUrl(m.mediaKey)} caption={m.text} mine={mine} />
  if (m.mediaKey && m.type === "audio") return <VoiceBubble src={mediaUrl(m.mediaKey)} mine={mine} seed={m.id} />
  if (m.mediaKey && (m.type === "video" || m.type === "file")) {
    return <FileBubble src={mediaUrl(m.mediaKey)} kind={m.type} caption={m.text} mine={mine} />
  }
  if (!mine && m.translatedText !== null) return <TranslatedText original={m.text} translation={m.translatedText} />
  return (
    <div className={mine ? patientBubble : staffBubble} dir="auto">
      {m.text}
    </div>
  )
}

export function MessageItem({ m }: { m: PortalMessage }) {
  if (m.from === "me") {
    return (
      <PatientRow id={m.id} footer={<Time at={m.at} />}>
        <MessageBody m={m} />
      </PatientRow>
    )
  }
  return (
    <StaffRow m={m}>
      <MessageBody m={m} />
    </StaffRow>
  )
}
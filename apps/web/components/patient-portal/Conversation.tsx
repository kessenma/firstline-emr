// apps/web/components/patient-portal/Conversation.tsx
//
// The portal's home: the conversation with the care team, chat first (variant B, D11).
//   - Pages of 50, older ones when the top is reached; a poll (`?after=`) every 10 s while the
//     page is visible and at once on coming back to it (D24).
//   - Sending is optimistic: the bubble shows at once with "Sending…"; a send that fails keeps
//     the text or file with "Not sent — tap to try again", and the retry carries the same client
//     id, so the server stores it once whatever happened to the first try.
//   - The read marker moves when the newest care-team message is on screen while the page is
//     visible.
//   - Chips above the conversation for what is waiting (a video call to join; Phase 7 adds a
//     prescription and a form).
"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Loader2, MessageCircle, Mic, Video } from "lucide-react"
import Link from "next/link"
import {
  PORTAL_ROUTES,
  type PortalMessage,
  type PortalMessageAnswer,
  type PortalMessagesAnswer,
} from "@firstline/shared/patient-portal"
import { cn } from "@/lib/utils"
import { Composer } from "./Composer"
import {
  countNew,
  isUnread,
  mergeMessages,
  newestAt,
  newestFromCareTeam,
  withDays,
} from "./conversationState"
import { DaySeparator, MessageItem, PatientRow, PhotoBubble, patientBubble } from "./MessageBubbles"
import { usePortal } from "./PortalAppShell"
import { PortalRequestError, UPLOAD_TIMEOUT_MS, newClientId, portalFetch, portalJson, useHydrated } from "./portalClient"
import type { VoiceNote } from "./useVoiceRecorder"

const POLL_EVERY_MS = 10_000
const PAGE = 50
const MAX_PHOTO_BYTES = 15 * 1024 * 1024
const MAX_AUDIO_BYTES = 10 * 1024 * 1024
/** Photos are sent at most this wide or tall (smaller uploads on slow mission networks). */
const PHOTO_MAX_SIDE = 2048

type Pending =
  | { clientId: string; kind: "text"; text: string; status: "sending" | "failed" }
  | { clientId: string; kind: "photo"; blob: Blob; previewUrl: string; status: "sending" | "failed" }
  | { clientId: string; kind: "voice"; note: VoiceNote; status: "sending" | "failed" }

function nearBottom(): boolean {
  const el = document.scrollingElement ?? document.documentElement
  return el.scrollHeight - (el.scrollTop + el.clientHeight) < 160
}

function toBottom() {
  const el = document.scrollingElement ?? document.documentElement
  window.scrollTo({ top: el.scrollHeight })
}

/** A smaller JPEG of a large photo; the original when the browser can't read it. */
async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size < 2 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))
    return blob ?? file
  } catch {
    return file
  }
}

function extensionFor(type: string): string {
  return type.split("/")[1]?.replace(/^x-/, "").replace("mpeg", "mp3").replace("mp4", "m4a") || "bin"
}

export function Conversation({
  initial,
  callUrl,
  prefill,
  onTelegram,
}: {
  initial: PortalMessagesAnswer
  /** The open video-call invite for this patient, for the chip. */
  callUrl: string | null
  /** Text to start the composer with (Me → "Ask the care team to change something"). */
  prefill?: string
  /** A Patient chooses mission where replies still go to Telegram. */
  onTelegram: boolean
}) {
  const { info, language, t } = usePortal()
  const [messages, setMessages] = useState<PortalMessage[]>(initial.messages)
  const [readThrough, setReadThrough] = useState<string | null>(initial.readThrough)
  const [hasMore, setHasMore] = useState(initial.messages.length >= PAGE)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [pollFailed, setPollFailed] = useState(false)
  const [pending, setPending] = useState<Pending[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const keepPosition = useRef<{ height: number; top: number } | null>(null)
  const stickToBottom = useRef(true)

  // ── Scrolling ──────────────────────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    if (keepPosition.current) {
      const el = document.scrollingElement ?? document.documentElement
      window.scrollTo({ top: keepPosition.current.top + (el.scrollHeight - keepPosition.current.height) })
      keepPosition.current = null
    } else if (stickToBottom.current) {
      toBottom()
      stickToBottom.current = false
    }
  }, [messages, pending])

  // A photo that loads after the list was drawn makes it taller: stay at the bottom when the
  // patient was there (load events don't bubble, so listen while capturing).
  const list = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  // Day separators follow the patient's time zone, so they appear once the page is hydrated.
  const hydrated = useHydrated()
  useEffect(() => {
    const onScroll = () => {
      pinned.current = nearBottom()
    }
    const onLoad = (e: Event) => {
      if (pinned.current && (e.target as HTMLElement | null)?.tagName === "IMG") toBottom()
    }
    const el = list.current
    window.addEventListener("scroll", onScroll, { passive: true })
    el?.addEventListener("load", onLoad, true)
    return () => {
      window.removeEventListener("scroll", onScroll)
      el?.removeEventListener("load", onLoad, true)
    }
  }, [])

  // ── Polling ────────────────────────────────────────────────────────────────────────────
  const poll = useCallback(async () => {
    const after = newestAt(messagesRef.current)
    const url = after
      ? `${PORTAL_ROUTES.api.messages}?after=${encodeURIComponent(after)}`
      : PORTAL_ROUTES.api.messages
    try {
      const answer = await portalJson<PortalMessagesAnswer>(url, language)
      setPollFailed(false)
      if (!answer) return
      if (countNew(messagesRef.current, answer.messages) > 0) {
        stickToBottom.current = nearBottom()
        setMessages((current) => mergeMessages(current, answer.messages))
      }
      setReadThrough((current) =>
        answer.readThrough && (!current || answer.readThrough > current) ? answer.readThrough : current,
      )
    } catch {
      setPollFailed(true)
    }
  }, [language])

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void poll()
    }, POLL_EVERY_MS)
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll()
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", onVisible)
    }
  }, [poll])

  // ── Older messages ─────────────────────────────────────────────────────────────────────
  const top = useRef<HTMLDivElement>(null)
  const loadOlder = useCallback(async () => {
    const oldest = messagesRef.current[0]?.at
    if (!oldest || loadingOlder) return
    setLoadingOlder(true)
    try {
      const answer = await portalJson<PortalMessagesAnswer>(
        `${PORTAL_ROUTES.api.messages}?before=${encodeURIComponent(oldest)}&limit=${PAGE}`,
        language,
      )
      const older = answer?.messages ?? []
      const fresh = countNew(messagesRef.current, older)
      if (fresh === 0 || older.length < PAGE) setHasMore(false)
      if (fresh > 0) {
        const el = document.scrollingElement ?? document.documentElement
        keepPosition.current = { height: el.scrollHeight, top: el.scrollTop }
        setMessages((current) => mergeMessages(current, older))
      }
    } catch {
      // Tried again when the top comes into view again.
    } finally {
      setLoadingOlder(false)
    }
  }, [language, loadingOlder])

  useEffect(() => {
    const el = top.current
    if (!el || !hasMore) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadOlder()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, loadOlder])

  // ── Read marker ────────────────────────────────────────────────────────────────────────
  const newestStaff = newestFromCareTeam(messages)
  const onScreen = useRef(false)
  const markRead = useCallback(() => {
    if (!newestStaff || !onScreen.current || document.visibilityState !== "visible") return
    if (!isUnread(newestStaff.at, readThrough)) return
    setReadThrough(newestStaff.at)
    void portalJson(PORTAL_ROUTES.api.read, language, { through: newestStaff.at }).catch(() => {
      // The next look tries again.
      setReadThrough(readThrough)
    })
  }, [newestStaff, readThrough, language])

  useEffect(() => {
    if (!newestStaff) return
    const el = document.querySelector(`[data-portal-message="${CSS.escape(newestStaff.id)}"]`)
    if (!el) return
    const observer = new IntersectionObserver((entries) => {
      onScreen.current = entries.some((e) => e.isIntersecting)
      markRead()
    })
    observer.observe(el)
    const onVisible = () => markRead()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      observer.disconnect()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [newestStaff, markRead])

  // ── Sending ────────────────────────────────────────────────────────────────────────────
  const settle = useCallback((clientId: string, message: PortalMessage | null) => {
    setPending((list) => {
      const done = list.find((p) => p.clientId === clientId)
      if (done?.kind === "photo") URL.revokeObjectURL(done.previewUrl)
      return message ? list.filter((p) => p.clientId !== clientId) : list.map((p) => (p.clientId === clientId ? { ...p, status: "failed" } : p))
    })
    if (message) {
      stickToBottom.current = true
      setMessages((current) => mergeMessages(current, [message]))
    }
  }, [])

  const deliver = useCallback(
    async (p: Pending) => {
      setNotice(null)
      setPending((list) => list.map((x) => (x.clientId === p.clientId ? { ...x, status: "sending" } : x)))
      try {
        let answer: PortalMessageAnswer | null
        if (p.kind === "text") {
          answer = await portalJson<PortalMessageAnswer>(PORTAL_ROUTES.api.messages, language, {
            text: p.text,
            clientId: p.clientId,
          })
        } else {
          const form = new FormData()
          form.set("clientId", p.clientId)
          if (p.kind === "photo") {
            form.set("file", p.blob, `photo.${extensionFor(p.blob.type)}`)
          } else {
            form.set("file", p.note.blob, `voice.${extensionFor(p.note.type)}`)
            form.set("durationSec", String(Math.max(1, Math.round(p.note.durationSec))))
          }
          const res = await portalFetch(p.kind === "photo" ? PORTAL_ROUTES.api.uploadPhoto : PORTAL_ROUTES.api.uploadAudio, {
            method: "POST",
            body: form,
            language,
            timeoutMs: UPLOAD_TIMEOUT_MS,
          })
          answer = (await res.json()) as PortalMessageAnswer
        }
        settle(p.clientId, answer?.message ?? null)
      } catch (error) {
        if (error instanceof PortalRequestError && error.status === 413) setNotice(t("chat", "fileTooLarge"))
        if (error instanceof PortalRequestError && error.status === 415) setNotice(t("chat", "photoOnly"))
        settle(p.clientId, null)
      }
    },
    [language, settle, t],
  )

  const queue = useCallback(
    (p: Pending) => {
      stickToBottom.current = true
      setPending((list) => [...list, p])
      void deliver(p)
    },
    [deliver],
  )

  const sendText = (text: string) => queue({ clientId: newClientId(), kind: "text", text, status: "sending" })

  const sendPhoto = async (file: File) => {
    setNotice(null)
    if (!file.type.startsWith("image/")) {
      setNotice(t("chat", "photoOnly"))
      return
    }
    const blob = await shrinkPhoto(file)
    if (blob.size > MAX_PHOTO_BYTES) {
      setNotice(t("chat", "fileTooLarge"))
      return
    }
    queue({ clientId: newClientId(), kind: "photo", blob, previewUrl: URL.createObjectURL(blob), status: "sending" })
  }

  const sendVoice = (note: VoiceNote) => {
    if (note.blob.size > MAX_AUDIO_BYTES) {
      setNotice(t("chat", "fileTooLarge"))
      return
    }
    queue({ clientId: newClientId(), kind: "voice", note, status: "sending" })
  }

  // ── Page ───────────────────────────────────────────────────────────────────────────────
  const chipClass =
    "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-medium text-foreground no-underline shadow-xs hover:bg-muted"
  return (
    <div className="flex grow flex-col" data-portal-screen="messages">
      {(callUrl || onTelegram) && (
        <div className="flex flex-col gap-2 border-b border-border px-3 py-3">
          {callUrl && (
            <div className="flex flex-wrap gap-2" aria-label={t("chat", "waitingForYou")} data-portal-chips="">
              <a href={callUrl} target="_blank" rel="noopener noreferrer" className={chipClass} data-portal-chip="call">
                <Video className="h-4 w-4 text-primary" aria-hidden /> {t("chat", "callChip")}
              </a>
            </div>
          )}
          {onTelegram && (
            <p className="rounded-xl bg-muted px-3 py-2 text-sm" data-portal-chooser-note="">
              {t("chat", "chooserOnTelegram", { clinic: info.clinic.name })}{" "}
              <Link href={`${PORTAL_ROUTES.pages.home}/me`} className="text-sm font-semibold text-primary underline-offset-2 hover:underline">
                {t("chat", "tabMe")}
              </Link>
            </p>
          )}
        </div>
      )}

      <div ref={list} className="flex grow flex-col gap-4 px-3 py-4" aria-live="polite" data-portal-conversation="">
        <div ref={top} aria-hidden={!loadingOlder}>
          {loadingOlder && (
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("chat", "loadingOlder")}
            </p>
          )}
        </div>
        {messages.length === 0 && pending.length === 0 && (
          <div className="flex grow flex-col items-center justify-center gap-3 py-10 text-center text-muted-foreground">
            <MessageCircle className="h-10 w-10" aria-hidden />
            <p className="max-w-xs text-base">{t("chat", "noMessages")}</p>
          </div>
        )}
        {(hydrated ? withDays(messages) : messages.map((message) => ({ kind: "message" as const, message }))).map((item) =>
          item.kind === "day" ? (
            <DaySeparator key={`day-${item.day}`} day={item.day} />
          ) : (
            <MessageItem key={item.message.id} m={item.message} />
          ),
        )}
        {pending.map((p) => (
          <PatientRow
            key={p.clientId}
            footer={
              p.status === "sending" ? (
                <span role="status">{t("chat", "sending")}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void deliver(p)}
                  className="text-[13px] font-semibold text-destructive underline-offset-2 hover:underline"
                  data-portal-retry=""
                >
                  {t("chat", "notSent")}
                </button>
              )
            }
          >
            <div className={cn(p.status === "failed" && "opacity-70")} data-portal-pending={p.status}>
              {p.kind === "text" ? (
                <div className={patientBubble} dir="auto">
                  {p.text}
                </div>
              ) : p.kind === "photo" ? (
                <PhotoBubble src={p.previewUrl} caption="" mine />
              ) : (
                <div className={cn(patientBubble, "flex items-center gap-2")}>
                  <Mic className="h-5 w-5" aria-hidden /> {t("chat", "voiceNote")}
                </div>
              )}
            </div>
          </PatientRow>
        ))}
        {pollFailed && (
          <p className="text-center text-xs text-muted-foreground" role="status">
            {t("chat", "loadFailed")}
          </p>
        )}
      </div>

      <div className="sticky bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-background/95 backdrop-blur">
        <Composer onText={sendText} onPhoto={(f) => void sendPhoto(f)} onVoice={sendVoice} prefill={prefill} notice={notice} />
      </div>
    </div>
  )
}
// apps/web/components/patient-portal/Composer.tsx
//
// The portal composer (look from the prototype's Composer, variant B): the privacy line, a photo
// button (camera or a file: the phone offers both), the text box, and hold-to-talk for a voice
// note while the box is empty, the send button once there is text. It only collects; the
// conversation sends (Conversation.tsx).
"use client"

import { useEffect, useRef, useState } from "react"
import { Camera, Mic, SendHorizonal, ShieldCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import { usePortal } from "./PortalAppShell"
import { useVoiceRecorder, voiceRecordingSupported, type VoiceNote } from "./useVoiceRecorder"

export function Composer({
  onText,
  onPhoto,
  onVoice,
  prefill,
  notice,
}: {
  onText: (text: string) => void
  onPhoto: (file: File) => void
  onVoice: (note: VoiceNote) => void
  prefill?: string
  /** A short line for the patient (a refused file, the microphone), shown above the box. */
  notice?: string | null
}) {
  const { info, t } = usePortal()
  const [text, setText] = useState(prefill ?? "")
  const [hint, setHint] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const recorder = useVoiceRecorder()
  const [canRecord, setCanRecord] = useState(false)
  useEffect(() => setCanRecord(voiceRecordingSupported()), [])

  useEffect(() => {
    if (prefill && box.current) {
      box.current.focus()
      box.current.setSelectionRange(prefill.length, prefill.length)
    }
  }, [prefill])

  // Grow with the text, up to about five lines.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [text])

  function send() {
    const value = text.trim()
    if (!value) return
    onText(value)
    setText("")
  }

  async function pressMic() {
    setHint(null)
    const ok = await recorder.start()
    if (!ok) setHint(t("chat", "micUnavailable"))
  }

  async function releaseMic() {
    if (recorder.state === "idle") return
    const note = await recorder.stop()
    if (note) onVoice(note)
    else setHint(t("chat", "recordingTooShort"))
  }

  const recording = recorder.state === "recording"
  const shown = notice ?? hint
  return (
    <div className="px-3 pb-2 pt-2" data-portal-composer="">
      <p className="mb-2 flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{t("chat", "privacyNote", { clinic: info.clinic.name })}</span>
      </p>
      {recording ? (
        <div
          className="mb-2 flex items-center justify-center gap-2 rounded-full bg-destructive/10 py-2 text-sm font-medium text-destructive"
          role="status"
        >
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" /> {t("chat", "recording")}
        </div>
      ) : shown ? (
        <p className="mb-2 text-sm text-destructive" role="alert">
          {shown}
        </p>
      ) : null}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-muted"
          aria-label={t("chat", "sendPhoto")}
          title={t("chat", "sendPhoto")}
          data-portal-photo=""
        >
          <Camera className="h-6 w-6" aria-hidden />
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ""
            if (file) onPhoto(file)
          }}
          data-portal-photo-input=""
        />
        <label className="sr-only" htmlFor="pp-composer">
          {t("chat", "writeMessage")}
        </label>
        <textarea
          id="pp-composer"
          ref={box}
          rows={1}
          dir="auto"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends on a computer; on a phone it is a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={t("chat", "writeMessage")}
          maxLength={4000}
          className="min-h-12 grow resize-none rounded-3xl border border-border bg-background px-4 py-3 text-base leading-snug placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
        />
        {text.trim() || !canRecord ? (
          <button
            type="submit"
            disabled={!text.trim()}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
            aria-label={t("chat", "send")}
            data-portal-send=""
          >
            <SendHorizonal className="h-6 w-6 rtl:-scale-x-100" aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              "flex h-12 w-12 shrink-0 touch-none select-none items-center justify-center rounded-full",
              recording ? "scale-110 bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground",
            )}
            aria-label={t("chat", "holdToTalk")}
            title={t("chat", "holdToTalk")}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId)
              void pressMic()
            }}
            onPointerUp={() => void releaseMic()}
            onPointerCancel={() => recorder.cancel()}
            onContextMenu={(e) => e.preventDefault()}
            data-portal-mic=""
          >
            <Mic className="h-6 w-6" aria-hidden />
          </button>
        )}
      </form>
    </div>
  )
}

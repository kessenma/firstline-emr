// apps/web/components/patient-portal-prototype/Conversation.tsx
//
// The patient's conversation with the care team, messenger style: staff on
// the start side with name and role, the patient's own bubbles on the end side.
// Logical classes (ms/me, start/end) so the Arabic screen mirrors by itself.
"use client"

import type React from "react"
import { useState } from "react"
import { Camera, FileText, Image as ImageIcon, Languages, Mic, Pill, Play, SendHorizonal, ShieldCheck, Video } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { CONVERSATION, PRESCRIPTION_CODE, STAFF, WAVEFORM, type Lang, type PortalMessage, type StaffKey } from "./mockData"
import { portalStrings } from "./portalText"

type Strings = ReturnType<typeof portalStrings>

function staffLabel(key: StaffKey, t: Strings) {
  return key === "lena" ? { name: t.lenaName, role: t.lenaRole } : { name: t.omarName, role: t.omarRole }
}

function StaffAvatar({ who }: { who: StaffKey }) {
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--org-secondary,#359D98)]/15 text-xs font-semibold text-[var(--org-secondary,#359D98)]"
    >
      {STAFF[who].initials}
    </span>
  )
}

/** A staff bubble: avatar, "Name · Role", then the content. */
function StaffRow({ who, time, t, children }: { who: StaffKey; time: string; t: Strings; children: React.ReactNode }) {
  const { name, role } = staffLabel(who, t)
  return (
    <div className="flex items-start gap-2 self-start pe-10">
      <span className="mt-5">
        <StaffAvatar who={who} />
      </span>
      <div className="min-w-0">
        <p className="mb-1 ps-1 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{name}</span> · {role}
        </p>
        {children}
        <p className="mt-1 ps-1 text-[11px] text-muted-foreground">
          <span dir="ltr">{time}</span>
        </p>
      </div>
    </div>
  )
}

function PatientRow({ time, children }: { time: string; children: React.ReactNode }) {
  return (
    <div className="flex max-w-full flex-col items-end self-end ps-10">
      {children}
      <p className="mt-1 pe-1 text-[11px] text-muted-foreground">
        <span dir="ltr">{time}</span>
      </p>
    </div>
  )
}

const staffBubble = "rounded-2xl rounded-es-md bg-muted px-4 py-3 text-[15px] leading-snug text-foreground"
const patientBubble = "rounded-2xl rounded-ee-md bg-primary px-4 py-3 text-[15px] leading-snug text-primary-foreground"

function TranslatedText({ text, original, fromLang, t }: { text: string; original: string; fromLang: string; t: Strings }) {
  const [showOriginal, setShowOriginal] = useState(false)
  return (
    <div className={staffBubble}>
      <p dir="auto">{showOriginal ? original : text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
        <Languages className="h-3.5 w-3.5" />
        <span>
          {t.translatedFrom} {fromLang}
        </span>
        <span aria-hidden>·</span>
        <button
          type="button"
          onClick={() => setShowOriginal((v) => !v)}
          className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
        >
          {showOriginal ? t.showTranslation : t.showOriginal}
        </button>
      </div>
    </div>
  )
}

/** Stand-in for the photo the patient sent: a soft picture, not a real image. */
function PhotoBubble({ caption }: { caption: string }) {
  return (
    <figure className="overflow-hidden rounded-2xl rounded-ee-md border border-border bg-card">
      <svg viewBox="0 0 240 170" className="block h-40 w-56" role="img" aria-label={caption}>
        <defs>
          <linearGradient id="pp-photo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3d9c6" />
            <stop offset="1" stopColor="#d9a98c" />
          </linearGradient>
        </defs>
        <rect width="240" height="170" fill="url(#pp-photo)" />
        <rect x="70" y="60" width="100" height="44" rx="10" fill="#fbf7f2" stroke="#e8dccf" strokeWidth="2" />
        <path d="M82 82h76" stroke="#e8c9b4" strokeWidth="3" strokeDasharray="6 6" />
      </svg>
      <figcaption className="flex items-center gap-1.5 px-3 py-2 text-xs text-muted-foreground">
        <ImageIcon className="h-3.5 w-3.5" /> {caption}
      </figcaption>
    </figure>
  )
}

function VoiceBubble({ duration, t }: { duration: string; t: Strings }) {
  return (
    <div className={cn(patientBubble, "flex w-[17rem] max-w-full items-center gap-3")} aria-label={t.voiceNote}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-foreground text-primary">
        <Play className="ms-0.5 h-5 w-5" fill="currentColor" />
        <span className="sr-only">{t.play}</span>
      </span>
      <span className="flex h-8 min-w-0 grow items-center gap-[2px] overflow-hidden" aria-hidden>
        {WAVEFORM.map((h, i) => (
          <span
            key={i}
            className={cn("w-[3px] shrink-0 rounded-full", i < 9 ? "bg-primary-foreground" : "bg-primary-foreground/45")}
            style={{ height: `${h}%` }}
          />
        ))}
      </span>
      <span className="text-xs tabular-nums opacity-80" dir="ltr">
        {duration}
      </span>
    </div>
  )
}

function CallCard({ t }: { t: Strings }) {
  return (
    <div className="w-64 rounded-2xl rounded-es-md border border-border bg-card p-4 shadow-xs">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Video className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold">{t.videoCall}</p>
          <p className="text-sm text-muted-foreground">{t.callWhen}</p>
        </div>
      </div>
      <Button className="mt-3 h-12 w-full text-base" disabled>
        <Video className="me-2 h-5 w-5" /> {t.join}
      </Button>
      <p className="mt-2 text-center text-xs text-muted-foreground">{t.joinOpens}</p>
    </div>
  )
}

function PrescriptionCard({ medicine, dose, t }: { medicine: string; dose: string; t: Strings }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="w-64 rounded-2xl rounded-es-md border border-border bg-card p-4 shadow-xs">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
          <Pill className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t.prescriptionReady}</p>
          <p className="text-sm text-muted-foreground" dir="ltr">
            {medicine}
          </p>
          <p className="text-xs text-muted-foreground">{dose}</p>
        </div>
      </div>
      {open && (
        <div className="mt-3 rounded-lg bg-muted p-3 text-center">
          <p className="font-mono text-2xl font-semibold tracking-widest" dir="ltr">
            {PRESCRIPTION_CODE}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t.codeHint}</p>
        </div>
      )}
      <Button variant="outline" className="mt-3 h-12 w-full text-base" type="button" onClick={() => setOpen((v) => !v)}>
        <FileText className="me-2 h-5 w-5" /> {open ? t.hideCode : t.showCode}
      </Button>
    </div>
  )
}

function MessageItem({ m, lang, t }: { m: PortalMessage; lang: Lang; t: Strings }) {
  switch (m.kind) {
    case "day":
      return (
        <div className="my-1 self-center rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          {m.label[lang]}
        </div>
      )
    case "staff":
      return (
        <StaffRow who={m.from} time={m.time} t={t}>
          {m.translated ? (
            <TranslatedText text={m.text[lang]} original={m.translated.original[lang]} fromLang={m.translated.fromLang[lang]} t={t} />
          ) : (
            <div className={staffBubble}>{m.text[lang]}</div>
          )}
        </StaffRow>
      )
    case "patient":
      return (
        <PatientRow time={m.time}>
          <div className={patientBubble}>{m.text[lang]}</div>
        </PatientRow>
      )
    case "photo":
      return (
        <PatientRow time={m.time}>
          <PhotoBubble caption={m.caption[lang]} />
        </PatientRow>
      )
    case "voice":
      return (
        <PatientRow time={m.time}>
          <VoiceBubble duration={m.duration} t={t} />
        </PatientRow>
      )
    case "call":
      return (
        <StaffRow who={m.from} time={m.time} t={t}>
          <CallCard t={t} />
        </StaffRow>
      )
    case "prescription":
      return (
        <StaffRow who={m.from} time={m.time} t={t}>
          <PrescriptionCard medicine={m.medicine} dose={m.dose[lang]} t={t} />
        </StaffRow>
      )
  }
}

/** The list of messages, plus anything the patient sent in this visit. */
export function ConversationList({ lang = "English", sent = [] }: { lang?: Lang; sent?: string[] }) {
  const t = portalStrings(lang)
  return (
    <div className="flex flex-col gap-4 px-3 py-4">
      {CONVERSATION.map((m) => (
        <MessageItem key={m.id} m={m} lang={lang} t={t} />
      ))}
      {sent.map((text, i) => (
        <PatientRow key={`sent-${i}`} time="now">
          <div className={patientBubble}>{text}</div>
        </PatientRow>
      ))}
    </div>
  )
}

/** Privacy line, text box, photo, hold-to-record and send. */
export function Composer({ lang = "English", onSend }: { lang?: Lang; onSend?: (text: string) => void }) {
  const t = portalStrings(lang)
  const [text, setText] = useState("")
  const [recording, setRecording] = useState(false)
  const send = () => {
    if (!text.trim()) return
    onSend?.(text.trim())
    setText("")
  }
  return (
    <div className="px-3 pb-2 pt-2">
      <p className="mb-2 flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" />
        <span>{t.privacyNote}</span>
      </p>
      {recording ? (
        <div className="mb-2 flex items-center justify-center gap-2 rounded-full bg-destructive/10 py-2 text-sm font-medium text-destructive">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" /> {t.recording}
        </div>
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
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-muted"
          aria-label={t.sendPhoto}
          title={t.sendPhoto}
        >
          <Camera className="h-6 w-6" />
        </button>
        <label className="sr-only" htmlFor="pp-composer">
          {t.writeMessage}
        </label>
        <textarea
          id="pp-composer"
          rows={1}
          dir="auto"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.writeMessage}
          className="min-h-12 grow resize-none rounded-3xl border border-border bg-background px-4 py-3 text-base leading-snug placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
        />
        {text.trim() ? (
          <button
            type="submit"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
            aria-label={t.send}
          >
            <SendHorizonal className="h-6 w-6 rtl:-scale-x-100" />
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              "flex h-12 w-12 shrink-0 touch-none select-none items-center justify-center rounded-full",
              recording ? "scale-110 bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground",
            )}
            aria-label={t.holdToTalk}
            title={t.holdToTalk}
            onPointerDown={() => setRecording(true)}
            onPointerUp={() => setRecording(false)}
            onPointerLeave={() => setRecording(false)}
          >
            <Mic className="h-6 w-6" />
          </button>
        )}
      </form>
    </div>
  )
}

/** Header of the conversation: who the patient is talking to. */
export function ConversationHeader({ lang = "English", subtitle }: { lang?: Lang; subtitle?: string }) {
  const t = portalStrings(lang)
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="flex shrink-0 -space-x-2 rtl:space-x-reverse">
        <span className="rounded-full ring-2 ring-background">
          <StaffAvatar who="lena" />
        </span>
        <span className="rounded-full ring-2 ring-background">
          <StaffAvatar who="omar" />
        </span>
      </span>
      <div className="min-w-0">
        <p className="truncate text-base font-semibold">{t.careTeam}</p>
        <p className="truncate text-xs text-muted-foreground">
          {subtitle ?? `${t.lenaName}${lang === "Arabic" ? "، " : ", "}${t.omarName}`}
        </p>
      </div>
    </div>
  )
}

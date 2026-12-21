// apps/web/components/patient-portal-prototype/StaffScreens.tsx
//
// Screens 12 and 13, staff side, static mocks: a mission's setting for how it
// talks with patients (admin dashboard look), and the doctor's message panel
// in a patient chart for a portal patient (look of TelegramMessagesView,
// which isn't imported because it fetches data).
"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowLeftRight,
  BellRing,
  ChevronDown,
  Globe,
  Image as ImageIcon,
  Languages,
  Lock,
  Maximize2,
  MessageCircle,
  Mic,
  Plus,
  Send,
  Settings,
  UserCheck,
  Users,
} from "lucide-react"
import { getAnonymizedName } from "@firstline/shared/patient-utils"
import { MESSAGING_CHANNELS } from "@firstline/shared/messaging"
import { AutoExpandingInput } from "@/components/ui/auto-expanding-input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { RadioCard } from "@/components/ui/radio-card"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { TelegramIcon } from "@/components/icons/TelegramIcon"
import { cn } from "@/lib/utils"
import { CLINIC, MISSION, MISSION_PATIENTS_ON_TELEGRAM, PATIENT, STAFF, STAFF_CHAT, WAVEFORM } from "./mockData"
import { PortalShell } from "./PortalShell"

const TELEGRAM_BLUE = MESSAGING_CHANNELS.telegram.brandColor

// ---------------------------------------------------------------------------
// 12. Mission settings
// ---------------------------------------------------------------------------

const CHANNEL_OPTIONS: { value: string; icon: React.ElementType; title: string; text: string }[] = [
  {
    value: "telegram",
    icon: MessageCircle,
    title: "Telegram chat (today)",
    text: "Messages, photos and voice notes go through the Telegram bot.",
  },
  {
    value: "portal",
    icon: BellRing,
    title: "Portal — Telegram only rings the bell",
    text: "Messages stay on this server. Telegram only says that something is new.",
  },
  {
    value: "choose",
    icon: Users,
    title: "Patient chooses",
    text: "Each patient picks the Telegram chat or the portal.",
  },
]

const NOTICE_OPTIONS = [
  { value: "nothing", title: "Only that something is new (no names)", preview: "You have a new message. Open the portal to read it." },
  { value: "clinic", title: "Clinic name too", preview: `New message from ${CLINIC}. Open the portal to read it.` },
]

function SettingRow({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  )
}

export function StaffMissionSettings() {
  const [channel, setChannel] = useState("portal")
  const [notice, setNotice] = useState("nothing")
  const [askDob, setAskDob] = useState(false)
  return (
    <PortalShell width="wide">
      <div className="container mx-auto bg-background px-4 py-8">
        <h1 className="mb-8 text-3xl font-bold text-foreground">Admin Dashboard</h1>
        <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to dashboard
        </p>
        <Card className="border border-border bg-card p-6">
          <div className="mb-6 flex items-center gap-2">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-xl font-semibold text-foreground">Missions Management</h2>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Missions</span>
            <span className="text-muted-foreground">/</span>
            <span className="font-medium">{MISSION}</span>
            <Badge variant="success">active</Badge>
          </div>

          <Card className="max-w-4xl border border-border">
            <CardHeader>
              <CardTitle>How this mission talks with patients</CardTitle>
              <CardDescription>Applies to every patient of {MISSION}. Other missions keep their own setting.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              <RadioCard.Root value={channel} onValueChange={setChannel} className="grid gap-3 md:grid-cols-3">
                {CHANNEL_OPTIONS.map((o) => {
                  const Icon = o.icon
                  return (
                    <RadioCard.Item key={o.value} value={o.value} className="flex flex-col items-start justify-start p-4 pe-9">
                      <Icon className="mb-2 h-5 w-5" />
                      <span className="block text-sm font-semibold">{o.title}</span>
                      <span className="mt-1 block text-xs opacity-80">{o.text}</span>
                    </RadioCard.Item>
                  )
                })}
              </RadioCard.Root>

              <Separator />

              <div className={cn("flex flex-col gap-3", channel === "telegram" && "opacity-50")}>
                <div>
                  <p className="text-sm font-semibold">What the Telegram notice says</p>
                  <p className="text-xs text-muted-foreground">Never the message itself, never the doctor’s or patient’s name.</p>
                </div>
                <RadioGroup value={notice} onValueChange={setNotice} className="gap-3" disabled={channel === "telegram"}>
                  {NOTICE_OPTIONS.map((o) => (
                    <label key={o.value} className="flex items-start gap-3">
                      <RadioGroupItem value={o.value} id={`notice-${o.value}`} className="mt-0.5" />
                      <span>
                        <span className="block text-sm font-medium">{o.title}</span>
                        <span className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
                          <TelegramIcon fill={TELEGRAM_BLUE} className="h-3.5 w-3.5" /> “{o.preview}” [Open portal]
                        </span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <Separator />

              <div className={cn(channel === "telegram" && "opacity-50")}>
                <p className="text-sm font-semibold">Sign-in</p>
                <div className="divide-y divide-border">
                  <SettingRow
                    title="Telegram link or approval"
                    text="A one-time link from the bot, or a yes in Telegram for a new device. No passwords."
                  >
                    <Badge variant="secondary" className="shrink-0 gap-1">
                      <Lock className="h-3 w-3" /> Always on
                    </Badge>
                  </SettingRow>
                  <SettingRow title="Ask for date of birth as well" text="An extra check, for families who share one phone.">
                    <Switch checked={askDob} onCheckedChange={setAskDob} disabled={channel === "telegram"} aria-label="Ask for date of birth as well" />
                  </SettingRow>
                </div>
              </div>

              <Separator />

              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">Existing patients of this mission</p>
                  <p className="text-sm text-muted-foreground">
                    {MISSION_PATIENTS_ON_TELEGRAM} on Telegram. Each gets one Telegram message with a link to the portal.
                  </p>
                </div>
                <Button variant="outline" disabled={channel === "telegram"} className="shrink-0">
                  <Send className="me-2 h-4 w-4" /> Send them a portal invite
                </Button>
              </div>
            </CardContent>
            <CardFooter className="gap-3">
              <Button>Save</Button>
              <span className="text-xs text-muted-foreground">Prototype: nothing is saved.</span>
            </CardFooter>
          </Card>
        </Card>
      </div>
    </PortalShell>
  )
}

// ---------------------------------------------------------------------------
// 13. Chart messages for a portal patient
// ---------------------------------------------------------------------------

function ChannelBadge({ channel }: { channel: "portal" | "telegram" }) {
  return channel === "portal" ? (
    <Badge className="gap-1 border-transparent bg-emerald-600 text-white hover:bg-emerald-600">
      <Globe className="h-3 w-3" /> Portal
    </Badge>
  ) : (
    <Badge className="gap-1 border-transparent text-white" style={{ backgroundColor: TELEGRAM_BLUE }}>
      <TelegramIcon fill="white" className="h-3 w-3" /> Telegram
    </Badge>
  )
}

function StaffBubbleContent({ id, text, translated }: { id: string; text: string; translated?: boolean }) {
  const [english, setEnglish] = useState(false)
  if (id === "s3") {
    return (
      <div className="flex h-28 w-48 max-w-full flex-col items-center justify-center gap-1 rounded-lg bg-linear-to-br from-[#f3d9c6] to-[#d9a98c] px-2 text-center text-xs text-neutral-700">
        <ImageIcon className="h-4 w-4" /> {text}
      </div>
    )
  }
  if (id === "s4") {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-card p-2 text-card-foreground">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Mic className="h-4 w-4" />
        </span>
        <span className="flex h-6 grow items-center gap-[2px]">
          {WAVEFORM.map((h, i) => (
            <span key={i} className="w-[2px] rounded-full bg-muted-foreground/60" style={{ height: `${h}%` }} />
          ))}
        </span>
        <span className="text-xs">0:42</span>
      </div>
    )
  }
  if (translated) {
    return (
      <div className="relative">
        <div className="absolute -right-1 -top-1 flex items-center gap-1 rounded-full bg-accent px-1.5 py-0.5 text-xs text-accent-foreground">
          <Languages className="h-3 w-3" /> {english ? "EN" : "AR"}
        </div>
        <div className="pb-1 pr-12 text-sm" dir={english ? "ltr" : "rtl"}>
          {english ? "Good morning. It is a bit red. Here is a photo." : text}
        </div>
        <button
          type="button"
          onClick={() => setEnglish((v) => !v)}
          className="absolute -bottom-1 -right-1 flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground opacity-75 hover:opacity-100"
          title={english ? "Show original" : "Show translation"}
        >
          <ArrowLeftRight className="h-3 w-3" />
        </button>
      </div>
    )
  }
  return <div className="text-sm">{text}</div>
}

const CHART_SECTIONS = ["Visits", "Problems", "Medications", "Allergies", "Files"]

export function StaffChartMessages() {
  const patientName = getAnonymizedName(PATIENT.firstName, PATIENT.lastName)
  const listRef = useRef<HTMLDivElement>(null)
  // Like the real panel: open at the newest message.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [])
  return (
    <PortalShell width="wide">
      <div className="container mx-auto px-4 py-8">
        <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
          <ArrowLeft className="h-4 w-4" /> Patients
        </p>
        <div className="grid gap-6 lg:grid-cols-[1fr_28rem]">
          {/* Stand-in for the rest of the chart */}
          <Card className="h-fit border border-border">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-3 text-2xl">
                {patientName} <span className="text-base font-normal text-muted-foreground">{PATIENT.recordNumber}</span>
                <ChannelBadge channel="portal" />
              </CardTitle>
              <CardDescription>
                {MISSION} · {CLINIC}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-muted-foreground" />
                Care team: {STAFF.lena.name} (lead), {STAFF.omar.name}
              </div>
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-muted-foreground">
                The rest of the chart (visits, problems, medications) stays as it is today. Only the message panel
                changes for a portal patient.
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                Badge for comparison: <ChannelBadge channel="portal" /> portal patient · <ChannelBadge channel="telegram" /> Telegram
                patient
              </div>
              <div className="divide-y divide-border rounded-lg border border-border">
                {CHART_SECTIONS.map((name) => (
                  <div key={name} className="flex items-center justify-between px-4 py-3 text-muted-foreground">
                    <span className="font-medium text-foreground">{name}</span>
                    <ChevronDown className="h-4 w-4" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Message panel, same shape as TelegramMessagesView */}
          <Card className="mx-auto flex h-[780px] w-full max-w-md flex-col bg-background shadow-lg">
            <CardHeader className="border-b p-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-sm font-medium">
                    {patientName} - {PATIENT.recordNumber}
                  </CardTitle>
                  <ChannelBadge channel="portal" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-input bg-background shadow-xs">
                    <Settings className="h-3.5 w-3.5" />
                  </span>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-input bg-background shadow-xs">
                    <Maximize2 className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent ref={listRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-0">
              <div className="flex flex-col gap-3 p-2 md:p-4">
                {STAFF_CHAT.map((m) => (
                  <div key={m.id} className={`flex items-end gap-2 ${m.self ? "flex-row-reverse self-end" : "self-start"}`}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground">
                      {m.initials}
                    </span>
                    <div
                      className={`w-full max-w-xs rounded-2xl p-3 md:max-w-sm ${
                        m.self ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                      }`}
                    >
                      <StaffBubbleContent id={m.id} text={m.text} translated={m.translated} />
                      <p className="mt-1 text-center text-xs text-muted-foreground opacity-70">{m.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
            <CardFooter className="flex-col items-stretch gap-2 border-t p-3">
              <div className="flex items-end gap-2">
                <AutoExpandingInput placeholder="Type your message..." minRows={1} maxRows={5} />
                <Button type="button" size="icon" variant="outline" className="h-10 w-10 shrink-0 rounded-full">
                  <Plus className="h-4 w-4" />
                  <span className="sr-only">More</span>
                </Button>
                <Button type="button" size="icon" className="h-10 w-10 shrink-0 rounded-full">
                  <Send className="h-4 w-4" />
                  <span className="sr-only">Send</span>
                </Button>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="h-3 w-3 shrink-0" /> Goes to the patient’s portal. Telegram only tells them something is new.
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </PortalShell>
  )
}

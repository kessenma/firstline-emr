// apps/web/components/patient-portal-prototype/PatientScreens.tsx
//
// Screens 5, 9, 10 and 11: home (Variant A, cards first), documents, "me" and
// the edge states (expired link, signed out, mission on Telegram, guardian).
"use client"

import type React from "react"
import { useState } from "react"
import Link from "next/link"
import {
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileText,
  Laptop,
  Link2Off,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Pill,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  UserRound,
  Users,
  Video,
} from "lucide-react"
import { MESSAGING_CHANNELS } from "@firstline/shared/messaging"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { TelegramIcon } from "@/components/icons/TelegramIcon"
import { cn } from "@/lib/utils"
import {
  CHILDREN,
  CLINIC,
  DEVICES,
  DOCUMENTS,
  NEW_MESSAGES,
  PATIENT,
  PRESCRIPTION_CODE,
  STAFF,
  VIDEO_CALL,
  type DocKind,
  type PortalDocument,
} from "./mockData"
import { ClinicHeader, PortalShell, PortalTabs, PROTO_BASE } from "./PortalShell"

const TELEGRAM_BLUE = MESSAGING_CHANNELS.telegram.brandColor

function IconCircle({ icon: Icon, className }: { icon: React.ElementType; className?: string }) {
  return (
    <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary", className)}>
      <Icon className="h-6 w-6" />
    </span>
  )
}

// ---------------------------------------------------------------------------
// 5. Home, Variant A
// ---------------------------------------------------------------------------

function HomeCard({
  icon,
  iconClass,
  title,
  text,
  href,
  action,
}: {
  icon: React.ElementType
  iconClass?: string
  title: string
  text?: string
  href?: string
  action?: React.ReactNode
}) {
  const body = (
    <div className="flex items-center gap-4">
      <IconCircle icon={icon} className={iconClass} />
      <div className="min-w-0 grow">
        <p className="text-lg font-semibold leading-tight">{title}</p>
        {text && <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>}
      </div>
      {href && <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:-scale-x-100" />}
    </div>
  )
  return (
    <Card className="border border-border p-4">
      {href ? (
        <Link href={href} className="block text-base text-foreground no-underline">
          {body}
        </Link>
      ) : (
        body
      )}
      {action && <div className="mt-3">{action}</div>}
    </Card>
  )
}

export function HomeAScreen() {
  return (
    <PortalShell header={<ClinicHeader />} bottom={<PortalTabs active="home" />}>
      <div className="flex flex-col gap-4 px-4 py-6">
        <div>
          <h1 className="text-3xl font-semibold">Hello, {PATIENT.firstName}</h1>
          <p className="mt-1 text-muted-foreground">Here is what is waiting for you.</p>
        </div>
        <div className="grid gap-3">
          <HomeCard
            icon={MessageCircle}
            title={`${NEW_MESSAGES} new messages`}
            text={`From ${STAFF.lena.name} and ${STAFF.omar.name}`}
            href={`${PROTO_BASE}/messages`}
          />
          <HomeCard
            icon={Video}
            title={`Video call ${VIDEO_CALL.day} ${VIDEO_CALL.time}`}
            text={`With ${VIDEO_CALL.with}`}
            action={
              <>
                <Button className="h-12 w-full text-base" disabled>
                  <Video className="me-2 h-5 w-5" /> Join
                </Button>
                <p className="mt-1.5 text-center text-xs text-muted-foreground">You can join from {VIDEO_CALL.opensAt}</p>
              </>
            }
          />
          <HomeCard
            icon={ClipboardList}
            iconClass="bg-amber-500/15 text-amber-700 dark:text-amber-400"
            title="Form to fill: health questions"
            text="About 5 minutes"
            href={`${PROTO_BASE}/documents`}
          />
          <HomeCard
            icon={Pill}
            iconClass="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
            title="Prescription ready"
            text="Amoxicillin 500 mg"
            href={`${PROTO_BASE}/documents`}
          />
        </div>
      </div>
    </PortalShell>
  )
}

// ---------------------------------------------------------------------------
// 9. Documents
// ---------------------------------------------------------------------------

const DOC_ICON: Record<DocKind, { icon: React.ElementType; className: string }> = {
  prescription: { icon: Pill, className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  pdf: { icon: FileText, className: "bg-sky-500/15 text-sky-700 dark:text-sky-400" },
  form: { icon: ClipboardCheck, className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  summary: { icon: Stethoscope, className: "bg-violet-500/15 text-violet-700 dark:text-violet-400" },
}

function DocumentRow({ doc }: { doc: PortalDocument }) {
  const [showCode, setShowCode] = useState(false)
  const { icon, className } = DOC_ICON[doc.kind]
  return (
    <li className="px-4 py-4">
      <div className="flex items-start gap-3">
        <IconCircle icon={icon} className={className} />
        <div className="min-w-0 grow">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold">{doc.title}</p>
            {doc.status === "ready" && <Badge variant="success">Ready</Badge>}
            {doc.status === "collected" && <Badge variant="secondary">Collected</Badge>}
          </div>
          {doc.detail && <p className="text-sm text-muted-foreground">{doc.detail}</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">
            {doc.sharedBy} · {doc.date}
          </p>
        </div>
      </div>
      {doc.kind === "prescription" && doc.status === "ready" && (
        <div className="mt-3 ps-[60px]">
          {showCode && (
            <div className="mb-2 rounded-lg bg-muted p-3 text-center">
              <p className="font-mono text-2xl font-semibold tracking-widest" dir="ltr">
                {PRESCRIPTION_CODE}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Show this code at the pharmacy.</p>
            </div>
          )}
          <Button variant="outline" type="button" className="h-11 w-full text-base" onClick={() => setShowCode((v) => !v)}>
            {showCode ? "Hide code" : "Show access code"}
          </Button>
        </div>
      )}
      {doc.kind === "pdf" && (
        <div className="mt-3 ps-[60px]">
          <Button variant="outline" type="button" className="h-11 w-full text-base">
            <FileText className="me-2 h-5 w-5" /> Open PDF
          </Button>
        </div>
      )}
    </li>
  )
}

export function DocumentsScreen() {
  const prescriptions = DOCUMENTS.filter((d) => d.kind === "prescription")
  const others = DOCUMENTS.filter((d) => d.kind !== "prescription")
  return (
    <PortalShell header={<ClinicHeader />} bottom={<PortalTabs active="documents" />}>
      <div className="flex flex-col gap-5 px-4 py-6">
        <h1 className="text-2xl font-semibold">Documents</h1>
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Prescriptions</h2>
          <Card className="border border-border">
            <ul className="divide-y divide-border">
              {prescriptions.map((d) => (
                <DocumentRow key={d.id} doc={d} />
              ))}
            </ul>
          </Card>
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">From your care team</h2>
          <Card className="border border-border">
            <ul className="divide-y divide-border">
              {others.map((d) => (
                <DocumentRow key={d.id} doc={d} />
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </PortalShell>
  )
}

// ---------------------------------------------------------------------------
// 10. Me
// ---------------------------------------------------------------------------

function DetailRow({ label, value, ltr }: { label: string; value: string; ltr?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-end text-base font-medium" dir={ltr ? "ltr" : undefined}>
        {value}
      </dd>
    </div>
  )
}

export function MeScreen() {
  return (
    <PortalShell header={<ClinicHeader />} bottom={<PortalTabs active="me" />}>
      <div className="flex flex-col gap-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Me</h1>

        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserRound className="h-5 w-5" /> My details
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              <DetailRow label="Name" value={`${PATIENT.firstName} ${PATIENT.lastName}`} />
              <DetailRow label="Date of birth" value={PATIENT.dateOfBirth} />
              <DetailRow label="Phone" value={PATIENT.phone} ltr />
              <DetailRow label="Language" value={PATIENT.language} />
            </dl>
            <Link
              href={`${PROTO_BASE}/messages`}
              className={cn(buttonVariants({ variant: "outline" }), "mt-3 h-11 w-full text-base no-underline")}
            >
              Ask the clinic to change something
            </Link>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Notifications</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="pp-notify" className="flex items-center gap-2 text-base font-medium">
                <TelegramIcon fill={TELEGRAM_BLUE} className="h-5 w-5 shrink-0" />
                Telegram tells me when there is something new
              </label>
              <Switch id="pp-notify" checked disabled aria-describedby="pp-notify-why" />
            </div>
            <p id="pp-notify-why" className="mt-2 text-sm text-muted-foreground">
              This stays on. The portal is the only way your clinic can reach you, so Telegram must tell you when
              something is new. The notice never shows names or messages.
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Devices signed in</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {DEVICES.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-3">
                  <IconCircle icon={d.kind === "phone" ? Smartphone : Laptop} className="h-10 w-10 bg-muted text-foreground" />
                  <div className="grow">
                    <p className="font-medium">{d.name}</p>
                    <p className="text-sm text-muted-foreground">{d.detail}</p>
                  </div>
                  {d.current && <Badge variant="secondary">You are here</Badge>}
                </li>
              ))}
            </ul>
            <Button variant="outline" type="button" className="mt-2 h-11 w-full text-base text-destructive">
              <LogOut className="me-2 h-5 w-5 rtl:-scale-x-100" /> Sign out everywhere
            </Button>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              <LockKeyhole className="h-5 w-5" /> Who can read my messages
            </CardTitle>
            <CardDescription className="text-base text-foreground">Your care team at {CLINIC}.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {[STAFF.lena, STAFF.omar].map((s) => (
                <li key={s.name} className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--org-secondary,#359D98)]/15 text-xs font-semibold text-[var(--org-secondary,#359D98)]">
                    {s.initials}
                  </span>
                  <span>
                    {s.name} · <span className="text-muted-foreground">{s.role}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-start gap-1.5 text-sm text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> Telegram can’t read them. They stay on the clinic’s
              own server.
            </p>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  )
}

// ---------------------------------------------------------------------------
// 11. States
// ---------------------------------------------------------------------------

function StateCard({
  label,
  icon,
  iconClass,
  title,
  children,
}: {
  label: string
  icon: React.ElementType
  iconClass?: string
  title: string
  children: React.ReactNode
}) {
  return (
    <section>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <Card className="border border-border p-5 text-center">
        <div className="flex flex-col items-center gap-3">
          <IconCircle icon={icon} className={cn("h-14 w-14", iconClass)} />
          <h2 className="text-xl font-semibold">{title}</h2>
          {children}
        </div>
      </Card>
    </section>
  )
}

const telegramButton = cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base text-white no-underline")

export function StatesScreen() {
  const [switchOpen, setSwitchOpen] = useState(true)
  const [childId, setChildId] = useState(CHILDREN[0].id)
  const child = CHILDREN.find((c) => c.id === childId) ?? CHILDREN[0]
  return (
    <PortalShell>
      <div className="flex flex-col gap-6 px-4 py-6">
        <h1 className="text-2xl font-semibold">Other states</h1>

        <StateCard label="Link expired or used" icon={Link2Off} iconClass="bg-amber-500/15 text-amber-700" title="This link doesn’t work anymore">
          <p className="text-muted-foreground">Links work once, for 10 minutes. Ask for a new link in Telegram:</p>
          <p className="rounded-lg bg-muted px-4 py-2 font-mono text-xl font-semibold" dir="ltr">
            send /portal
          </p>
          <a href={`${PROTO_BASE}/telegram/notice`} className={telegramButton} style={{ backgroundColor: TELEGRAM_BLUE }}>
            <TelegramIcon fill="white" className="me-2 h-5 w-5" /> Open Telegram
          </a>
        </StateCard>

        <StateCard label="Signed out after inactivity" icon={Clock} title="You were signed out">
          <p className="text-muted-foreground">Nobody used the portal for 30 minutes. We signed you out to keep your messages safe.</p>
          <Link href={`${PROTO_BASE}/signin/other-device`} className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base no-underline")}>
            Sign in again
          </Link>
        </StateCard>

        <StateCard label="Mission not using the portal" icon={MessageCircle} iconClass="bg-sky-500/15 text-sky-700" title="Your clinic talks with you on Telegram">
          <p className="text-muted-foreground">Your messages with {CLINIC} are in the Telegram chat, not here.</p>
          <a href={`${PROTO_BASE}/telegram/notice`} className={telegramButton} style={{ backgroundColor: TELEGRAM_BLUE }}>
            <TelegramIcon fill="white" className="me-2 h-5 w-5" /> Back to Telegram
          </a>
        </StateCard>

        <section>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Guardian with two children (design only)
          </p>
          <Card className="overflow-hidden border border-border">
            <div className="flex items-center gap-3 bg-[var(--org-secondary,#359D98)]/15 px-4 py-3">
              <Users className="h-5 w-5 shrink-0 text-[var(--org-secondary,#359D98)]" />
              <p className="grow text-base">
                You’re seeing <span className="font-semibold">{child.name}’s</span> messages
              </p>
              <button
                type="button"
                onClick={() => setSwitchOpen((v) => !v)}
                className="flex h-10 items-center gap-1 rounded-full bg-background px-3 text-sm font-semibold shadow-xs"
                aria-expanded={switchOpen}
              >
                Switch <ChevronDown className={cn("h-4 w-4 transition-transform", switchOpen && "rotate-180")} />
              </button>
            </div>
            {switchOpen && (
              <ul className="divide-y divide-border border-t border-border">
                {CHILDREN.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setChildId(c.id)
                        setSwitchOpen(false)
                      }}
                      className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-muted"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted font-semibold">{c.name[0]}</span>
                      <span className="grow">
                        <span className="block font-medium">{c.name}</span>
                        <span className="block text-sm text-muted-foreground">{c.age} years</span>
                      </span>
                      {c.id === childId && <Badge variant="secondary">Showing</Badge>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="px-4 py-4 text-sm text-muted-foreground">
              Each child has their own messages and documents. The guardian signs in once and switches here.
            </div>
          </Card>
        </section>
      </div>
    </PortalShell>
  )
}

// apps/web/components/patient-portal/MeScreen.tsx
//
// Me (look from the prototype's PatientScreens.tsx → MeScreen, picture 10): my details (Phase 9:
// "Change my details" edits phone, email, city, country and work through PATCH /api/portal/me;
// name and date of birth show "Ask the care team to change this", which opens the composer with
// a short request), the language, Telegram notices (ok / can't reach you),
// "Where we talk" for Patient chooses missions, the devices signed in (this one first, sign out
// one, sign out everywhere), and who can read the messages, with the privacy line.
"use client"

import type React from "react"
import { useState } from "react"
import Link from "next/link"
import { CheckCircle2, Globe, Laptop, Loader2, LockKeyhole, LogOut, MessageCircle, Pencil, ShieldCheck, Smartphone, UserRound } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { MESSAGING_CHANNELS } from "@firstline/shared/messaging"
import {
  PORTAL_ROUTES,
  portalDocsUrl,
  type ChannelChoice,
  type PortalMe,
  type PortalSessionInfo,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import { buttonVariants } from "@/components/ui/button"
import { TelegramIcon } from "@/components/icons/TelegramIcon"
import { PatientFooter } from "@/components/org/PatientFooter"
import { cn } from "@/lib/utils"
import { countryName } from "@/lib/portal/edits"
import { LanguageMenu } from "./LanguageSwitch"
import { DetailsDialog } from "./me/DetailsDialog"
import { PortalDialog } from "./PortalDialog"
import { usePortal } from "./PortalAppShell"
import { initialsOf } from "./conversationState"
import { dateLocale, goSignedOut, languageNameIn, languageOwnName, portalFetch, portalJson, useHydrated } from "./portalClient"

const ROLE_TEXT: Record<string, PortalTextKey<"me">> = {
  surgeon: "roleSurgeon",
  assistant: "roleAssistant",
  consulting: "roleConsulting",
  triage: "roleTriage",
  coordinator: "roleCoordinator",
}

function Section({ title, icon: Icon, children, id }: { title: string; icon?: React.ElementType; children: React.ReactNode; id?: string }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4" data-portal-me-section={id}>
      <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
        {Icon && <Icon className="h-5 w-5 shrink-0" aria-hidden />}
        {title}
      </h2>
      {children}
    </section>
  )
}

function DetailRow({ label, value, ltr, askHref }: { label: string; value: string | null; ltr?: boolean; askHref?: string }) {
  const { t } = usePortal()
  return (
    <div className="py-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className={cn("text-end text-base font-medium", !value && "font-normal text-muted-foreground")}>
          {value ? <bdi dir={ltr ? "ltr" : undefined}>{value}</bdi> : t("me", "notGiven")}
        </dd>
      </div>
      {askHref && (
        // Name and date of birth: only the care team changes them (D12); the link opens the
        // composer with a short request.
        <Link href={askHref} className="mt-0.5 block text-end text-sm text-primary underline-offset-2 hover:underline" data-portal-ask-change="">
          {t("me", "askCareTeamField")}
        </Link>
      )}
    </div>
  )
}

function formatDob(dob: string | null, language: PatientLanguage): string | null {
  const m = dob ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob) : null
  if (!m) return null
  return new Intl.DateTimeFormat(dateLocale(language), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))),
  )
}

function lastUsed(at: string, language: PatientLanguage): string {
  const minutes = Math.round((new Date(at).getTime() - Date.now()) / 60_000)
  const rtf = new Intl.RelativeTimeFormat(dateLocale(language), { numeric: "auto" })
  if (Math.abs(minutes) < 60) return rtf.format(minutes, "minute")
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return rtf.format(hours, "hour")
  return rtf.format(Math.round(hours / 24), "day")
}

function isPhone(label: string): boolean {
  return /iphone|android|phone|mobile|ipad/i.test(label)
}

export function MeScreen({ initial }: { initial: PortalMe }) {
  const { info, setInfo, language, t } = usePortal()
  const [me, setMe] = useState(initial)
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [confirm, setConfirm] = useState<null | "everywhere" | "telegram">(null)
  const [editing, setEditing] = useState(false)
  const [detailsSaved, setDetailsSaved] = useState(false)
  const askHref = `${PORTAL_ROUTES.pages.home}/messages?ask=details`
  // "5 minutes ago" needs the patient's clock: shown once hydrated.
  const hydrated = useHydrated()
  const clinic = info.clinic.name
  const d = me.details
  const name = [d.firstName, d.lastName].filter(Boolean).join(" ") || null

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label)
    setFailed(false)
    try {
      await action()
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  const signOut = (everywhere: boolean) =>
    run(everywhere ? "everywhere" : "one", async () => {
      await portalFetch(PORTAL_ROUTES.api.signOut, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ everywhere }),
        language,
      })
      goSignedOut(language, everywhere ? "signed_out_everywhere" : "signed_out")
    })

  const signOutDevice = (id: string) =>
    run(id, async () => {
      await portalFetch(`${PORTAL_ROUTES.api.me}/devices/${encodeURIComponent(id)}`, { method: "DELETE", language })
      setMe((current) => ({ ...current, devices: current.devices.filter((x) => x.id !== id) }))
    })

  const choose = (channel: ChannelChoice) =>
    run(channel, async () => {
      await portalJson(PORTAL_ROUTES.api.channel, language, { channel })
      if (channel === "telegram") {
        goSignedOut(language, "mode_changed")
        return
      }
      const fresh = await portalJson<PortalSessionInfo>(PORTAL_ROUTES.api.session, language)
      if (fresh) setInfo(fresh)
    })

  const roleText = (role: string | null) => (role && ROLE_TEXT[role] ? t("me", ROLE_TEXT[role]!) : null)

  return (
    <div className="flex flex-col gap-4 px-4 py-6" data-portal-screen="me">
      <h1 className="text-2xl font-semibold">{t("me", "title")}</h1>

      <Section title={t("me", "details")} icon={UserRound} id="details">
        <dl className="divide-y divide-border">
          <DetailRow label={t("me", "name")} value={name} askHref={askHref} />
          <DetailRow label={t("me", "dob")} value={formatDob(d.dob, language)} askHref={askHref} />
          <DetailRow label={t("me", "phone")} value={d.phone} ltr />
          <DetailRow label={t("me", "email")} value={d.email} ltr />
          <DetailRow label={t("me", "city")} value={d.city} />
          <DetailRow label={t("me", "country")} value={d.country ? countryName(d.country, language) : null} />
          <DetailRow label={t("me", "occupation")} value={d.occupation} />
        </dl>
        {detailsSaved && (
          <p role="status" className="mt-2 flex items-start gap-2 text-sm text-emerald-800 dark:text-emerald-300" data-portal-details-saved="">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{t("me", "detailsSaved")}</span>
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setDetailsSaved(false)
            setEditing(true)
          }}
          className={cn(buttonVariants({ variant: "outline" }), "mt-3 h-auto min-h-11 w-full gap-1.5 whitespace-normal py-2 text-base")}
          data-portal-edit-details=""
        >
          <Pencil className="h-4 w-4" aria-hidden />
          {t("me", "editDetails")}
        </button>
      </Section>
      {editing && (
        <DetailsDialog
          details={d}
          language={language}
          onClose={() => setEditing(false)}
          onSaved={(fresh) => {
            setMe(fresh)
            setEditing(false)
            setDetailsSaved(true)
          }}
        />
      )}

      <Section title={t("me", "language")} icon={Globe} id="language">
        <div className="flex items-center justify-between gap-4">
          <p className="text-base font-medium">
            <bdi>{languageOwnName(language)}</bdi>
          </p>
          <LanguageMenu variant="row" />
        </div>
        {info.sessionLanguage && (
          <p className="mt-2 text-sm text-muted-foreground">
            {t("me", "languageForNow", {
              language: languageOwnName(language),
              stored: languageNameIn(info.patient.language, language),
            })}
          </p>
        )}
      </Section>

      <Section title={t("me", "notices")} id="notices">
        <div className="flex items-start gap-2">
          <TelegramIcon fill={MESSAGING_CHANNELS.telegram.brandColor} className="mt-0.5 h-5 w-5 shrink-0" />
          <p className={cn("text-sm", me.doorbell === "blocked" ? "text-destructive" : "text-muted-foreground")} data-portal-doorbell={me.doorbell}>
            {me.doorbell === "blocked" ? t("me", "noticesBlocked", { clinic }) : t("me", "noticesOk")}
          </p>
        </div>
      </Section>

      {info.mode === "chooser" && (
        <Section title={t("me", "whereWeTalk")} icon={MessageCircle} id="where">
          <p className="text-sm text-muted-foreground">{t("me", "whereIntro", { clinic })}</p>
          <p className="mt-3 text-base font-medium" data-portal-channel={info.channel}>
            {t("me", "whereNow", {
              where: info.channel === "portal" ? t("me", "wherePortal") : t("me", "whereTelegram"),
            })}
          </p>
          {info.channel === "portal" ? (
            <button
              type="button"
              onClick={() => setConfirm("telegram")}
              disabled={busy !== null}
              className={cn(buttonVariants({ variant: "outline" }), "mt-3 h-11 w-full text-base")}
              data-portal-choose="telegram"
            >
              {t("me", "useTelegram")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void choose("portal")}
              disabled={busy !== null}
              className={cn(buttonVariants(), "mt-3 h-11 w-full text-base")}
              data-portal-choose="portal"
            >
              {busy === "portal" && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
              {t("me", "usePortal")}
            </button>
          )}
        </Section>
      )}

      <Section title={t("me", "devices")} id="devices">
        <ul className="divide-y divide-border">
          {me.devices.map((device) => {
            const Icon = isPhone(device.label) ? Smartphone : Laptop
            return (
              <li key={device.id} className="flex items-center gap-3 py-3" data-portal-device={device.current ? "current" : "other"}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 grow">
                  <p className="truncate font-medium">
                    <bdi>{device.label}</bdi>
                  </p>
                  <p className="min-h-5 text-sm text-muted-foreground">
                    {hydrated && t("me", "lastUsed", { time: lastUsed(device.lastSeenAt, language) })}
                  </p>
                </div>
                {device.current ? (
                  <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                    {t("me", "thisDevice")}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signOutDevice(device.id)}
                    disabled={busy !== null}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-10 shrink-0")}
                    data-portal-device-sign-out=""
                  >
                    {busy === device.id && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
                    {t("me", "signOutDevice")}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        <div className="mt-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void signOut(false)}
            disabled={busy !== null}
            className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
            data-portal-sign-out=""
          >
            {busy === "one" ? <Loader2 className="me-2 h-5 w-5 animate-spin" /> : <LogOut className="me-2 h-5 w-5 rtl:-scale-x-100" aria-hidden />}
            {t("signIn", "signOut")}
          </button>
          <button
            type="button"
            onClick={() => setConfirm("everywhere")}
            disabled={busy !== null}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 w-full text-base text-destructive")}
            data-portal-sign-out-everywhere=""
          >
            {t("signIn", "signOutEverywhere")}
          </button>
          <p className="text-center text-xs text-muted-foreground">{t("signIn", "signOutEverywhereHint")}</p>
        </div>
      </Section>

      <Section title={t("me", "whoCanRead")} icon={LockKeyhole} id="who">
        {me.careTeam.length > 0 ? (
          <ul className="space-y-2" data-portal-care-team="">
            {me.careTeam.map((member, i) => (
              <li key={`${member.name}-${i}`} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--org-secondary,#359D98)]/15 text-xs font-semibold text-[var(--org-secondary,#359D98)]">
                  {initialsOf(member.name)}
                </span>
                <span>
                  <bdi>{member.name}</bdi>
                  {roleText(member.role) && <span className="text-muted-foreground">{` · ${roleText(member.role)}`}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("me", "noCareTeam")}</p>
        )}
        <p className="mt-3 flex items-start gap-1.5 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{t("me", "whoCanReadText", { clinic })}</span>
        </p>
      </Section>

      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("signIn", "errorGeneric")}
        </p>
      )}

      <div className="text-center">
        <a href={portalDocsUrl("patientHelp")} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline" data-portal-help="">
          {t("signIn", "help")}
        </a>
      </div>
      <PatientFooter className="pt-0" />

      <PortalDialog
        open={confirm === "everywhere"}
        onOpenChange={(open) => !open && setConfirm(null)}
        language={language}
        title={t("signIn", "signOutEverywhere")}
        description={t("me", "signOutEverywhereConfirm")}
      >
        <button
          type="button"
          onClick={() => void signOut(true)}
          disabled={busy !== null}
          className={cn(buttonVariants({ variant: "destructive", size: "lg" }), "h-12 w-full text-base")}
          data-portal-confirm-everywhere=""
        >
          {busy === "everywhere" && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
          {t("signIn", "signOutEverywhere")}
        </button>
        <button type="button" onClick={() => setConfirm(null)} className={cn(buttonVariants({ variant: "ghost" }), "h-11 w-full")}>
          {t("chat", "cancel")}
        </button>
      </PortalDialog>

      <PortalDialog
        open={confirm === "telegram"}
        onOpenChange={(open) => !open && setConfirm(null)}
        language={language}
        title={t("me", "useTelegram")}
        description={t("me", "confirmTelegram")}
      >
        <button
          type="button"
          onClick={() => void choose("telegram")}
          disabled={busy !== null}
          className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
          data-portal-confirm-telegram=""
        >
          {busy === "telegram" && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
          {t("me", "confirmTelegramYes")}
        </button>
        <button type="button" onClick={() => setConfirm(null)} className={cn(buttonVariants({ variant: "ghost" }), "h-11 w-full")}>
          {t("chat", "cancel")}
        </button>
      </PortalDialog>
    </div>
  )
}
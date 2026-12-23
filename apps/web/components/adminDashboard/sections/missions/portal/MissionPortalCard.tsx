// apps/web/components/adminDashboard/sections/missions/portal/MissionPortalCard.tsx
//
// "How this mission talks with patients" (docs/features/patient-portal/README.md → Admin; the
// prototype's picture 12): the three modes, a note to check the mission country's rules, the
// sign-in row (always on), session lengths, the Telegram notice's text (the organization's or
// this mission's own, Phase 6's editor) and the invite with its counts. Every mission starts on
// "Telegram chat (today)" (D19).
"use client"

import { ExternalLink, Loader2, Lock, Send } from "lucide-react"
import { portalDocsUrl, portalText } from "@firstline/shared/patient-portal"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { NoticeTextsEditor } from "../../organization/portal/NoticeTextsEditor"
import { PortalModePicker, SessionLengthFields } from "./PortalSettingFields"
import { useMissionPortalCardViewModel } from "./MissionPortalCardViewModel"

/** The English privacy statement patients get for a portal or chooser mission, with a stand-in
 *  for the clinic's name ("Your organization" when the statement starts with it). */
function patientStatement(mode: "portal" | "chooser"): string {
  const text = portalText("privacy", mode === "portal" ? "portalIntro" : "chooserInvite", "English")
  return text.startsWith("{clinic}")
    ? "Your organization" + text.slice("{clinic}".length).replaceAll("{clinic}", "your organization")
    : text.replaceAll("{clinic}", "your organization")
}

function DocsLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-sm font-medium text-foreground underline underline-offset-2"
    >
      {children}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
    </a>
  )
}

export function MissionPortalCard({ missionId, missionName }: { missionId: string; missionName: string }) {
  const vm = useMissionPortalCardViewModel(missionId)

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    )
  }
  if (vm.loadError || !vm.form || !vm.saved) {
    return <p className="p-6 text-sm text-red-700 dark:text-red-400">{vm.loadError ?? "Could not load the settings."}</p>
  }

  const { form, saved, org } = vm
  const telegramOnly = form.mode === "telegram"
  const country = saved.country?.trim() || "the country where this mission works"
  const orgSessions = org ? `${org.idleMinutes} minutes without use, ${org.maxHours} hours at most` : "the organization's"

  return (
    <Card className="border border-border" data-portal-mission-card>
      <CardHeader>
        <CardTitle>How this mission talks with patients</CardTitle>
        <CardDescription>
          {`Applies to every patient of ${missionName}. Other missions keep their own setting. Nothing changes for patients until you pick Portal or Patient chooses.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <PortalModePicker
          value={form.mode}
          onChange={(mode) => vm.update({ mode })}
          label="How this mission talks with patients"
        />
        {vm.errors.mode && <p className="text-xs text-red-700 dark:text-red-400">{vm.errors.mode}</p>}

        <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-4" data-portal-patient-statement>
          <p className="text-sm font-semibold">What patients read about this</p>
          <p className="text-sm text-muted-foreground">
            {form.mode === "telegram"
              ? "Nothing new: patients keep talking with you in their Telegram chat, as today."
              : `“${patientStatement(form.mode)}”`}
          </p>
          {form.mode !== "telegram" && (
            <p className="text-xs text-muted-foreground">
              Sent with the invite and after registration, in each patient&apos;s language.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4">
          <p className="text-sm text-foreground">
            {`Before choosing Telegram chat, check whether the rules in ${country} allow talking with patients about their health over Telegram. Some countries and organizations don't.`}
          </p>
          <div className="flex flex-wrap gap-4">
            <DocsLink href={portalDocsUrl("countryRules")}>How to check</DocsLink>
            <DocsLink href={portalDocsUrl("adminPage")}>About the patient portal</DocsLink>
          </div>
        </div>

        <Separator />

        <div className={cn("flex flex-col gap-3", telegramOnly && "opacity-60")}>
          <p className="text-sm font-semibold">Sign-in</p>
          <div className="flex items-center justify-between gap-6">
            <div>
              <p className="text-sm font-medium">Telegram link or approval</p>
              <p className="text-xs text-muted-foreground">
                A one-time link from the bot, or a yes in Telegram for a new device. No passwords.
              </p>
            </div>
            <Badge variant="secondary" className="shrink-0 gap-1">
              <Lock className="h-3 w-3" aria-hidden /> Always on
            </Badge>
          </div>
        </div>

        <Separator />

        <div className={cn("flex flex-col gap-3", telegramOnly && "opacity-60")}>
          <div>
            <p className="text-sm font-semibold">Session length</p>
            <p className="text-xs text-muted-foreground">How long a patient stays signed in to the portal.</p>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch
              checked={form.followOrgSessions}
              onCheckedChange={(v) => vm.update({ followOrgSessions: v })}
              aria-label="Use the organization's session lengths"
            />
            {`Use the organization's (${orgSessions})`}
          </label>
          {!form.followOrgSessions && (
            <SessionLengthFields
              idPrefix={`mission-${missionId}`}
              idleMinutes={form.idleMinutes}
              maxHours={form.maxHours}
              onChange={(p) => vm.update(p)}
              errors={vm.errors}
            />
          )}
        </div>

        <Separator />

        <div className={cn("flex flex-col gap-3", telegramOnly && "opacity-60")}>
          <div>
            <p className="text-sm font-semibold">What the Telegram notice says</p>
            <p className="text-xs text-muted-foreground">
              Never the message itself, never a name. Patients get it only when something new waits in the portal.
            </p>
          </div>
          <NoticeTextsEditor scope={missionId} />
        </div>

        <Separator />

        <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold">Invite this mission&apos;s patients</p>
            <p className="text-sm text-muted-foreground">
              {saved.mode === "telegram"
                ? `${saved.linkedPatients} patient${saved.linkedPatients === 1 ? "" : "s"} with Telegram. Switch to Portal or Patient chooses, and save, to invite them.`
                : `${saved.linkedPatients} patient${saved.linkedPatients === 1 ? "" : "s"} with Telegram. Each gets one Telegram message in their language: who can read messages where, and a button to the portal${saved.mode === "chooser" ? " or to stay in Telegram" : ""}.`}
            </p>
            {vm.invites && (vm.invites.queued > 0 || vm.invites.sent > 0) && (
              <p className="text-sm text-foreground" data-invite-counts>
                {`${vm.invites.queued} waiting to go out, ${vm.invites.sent} sent.`}
              </p>
            )}
            {vm.inviteMessage && (
              <p className="text-sm text-muted-foreground" role="status">
                {vm.inviteMessage}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={saved.mode === "telegram" || vm.changed || vm.inviting}
            onClick={vm.invite}
            className="shrink-0"
          >
            {vm.inviting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
            Invite
          </Button>
        </div>
      </CardContent>
      <CardFooter className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={vm.save} disabled={vm.saving || !vm.changed}>
          {vm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save
        </Button>
        {vm.message && (
          <span className="text-sm text-muted-foreground" role="status">
            {vm.message}
          </span>
        )}
      </CardFooter>
    </Card>
  )
}

export default MissionPortalCard

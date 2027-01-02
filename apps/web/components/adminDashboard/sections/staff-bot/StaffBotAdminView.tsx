"use client";
import { clinicalDateOr } from "@firstline/shared/i18n";
// apps/web/components/adminDashboard/sections/staff-bot/StaffBotAdminView.tsx
// Admin dashboard: the staff Telegram bot. Status, settings, who can be
// reached, and a delivery log. The bot token is set in the server's
// environment only; here it shows as a hint (first and last two characters).
import { accountTypeWord } from "@firstline/shared/patient";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { renderStaffBotNotice } from "@firstline/shared/staff-bot";
import type {
  StaffBotDetailLevel,
  StaffBotMode,
  StaffBotQuietHoursBehavior,
} from "@firstline/shared/staff-bot";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStaffBotAdmin } from "./StaffBotAdminViewModel";
import { useOrg } from "@/components/org/OrgProvider";
import { InviteToAppCard } from "./InviteToAppCard";

const MODE_TEXT: Record<StaffBotMode, { label: string; help: string }> = {
  bot_only: {
    label: "Telegram only",
    help: "Notices go to Telegram. Apple push isn't used for them.",
  },
  push_first: {
    label: "Apple push, Telegram as backup",
    help: "People with the iPhone app get Apple push. Everyone else gets Telegram, if connected.",
  },
  both: {
    label: "Both",
    help: "Everyone gets Apple push where possible, and Telegram if connected.",
  },
};

const LEVEL_TEXT: Record<StaffBotDetailLevel, { label: string; help: string }> = {
  minimal: { label: "Minimal", help: "Only that something happened. No names." },
  standard: {
    label: "Standard",
    help: "What kind of notice, and which colleague. No patient details.",
  },
  full: {
    label: "Full",
    help: "The same text as an Apple push, which can include patient names and details. Telegram stores messages on its servers.",
  },
};

const QUIET_TEXT: Record<StaffBotQuietHoursBehavior, string> = {
  drop: "Don't send",
  silent: "Send without sound",
};

const SAMPLE = {
  title: "New case: Fatima Al-Sayed",
  body: "Fatima Al-Sayed, 34, needs an orthopaedic review today.",
  senderName: "Dr. Amira Hassan",
};

const STATUS_COLORS: Record<string, string> = {
  sent: "text-green-700 dark:text-green-400",
  pending: "text-muted-foreground",
  sending: "text-muted-foreground",
  failed: "text-red-600 dark:text-red-400",
  dropped: "text-amber-600 dark:text-amber-400",
};

const when = (iso: string | null) => (iso ? clinicalDateOr(new Date(iso).toLocaleString(), new Date(iso), "dateTime") : "—");

function StatusLine({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600" />
      ) : (
        <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
      )}
      <span>{children}</span>
    </li>
  );
}

export default function StaffBotAdminView() {
  const vm = useStaffBotAdmin();
  const o = vm.overview;
  // The bot's messages use the name from Organization Profile.
  const org = useOrg();

  if (vm.isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }
  if (!o) return <p className="p-6 text-red-600">{vm.loadError ?? "Couldn't load."}</p>;

  const { settings: s, bot, stats, coverage } = o;
  const people = coverage.people;
  const allSelected = people.length > 0 && people.every((p) => vm.selected.has(p.userId));

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        A Telegram bot that sends staff their notices when the app is closed. It works without
        Apple push, so it suits servers that don't have it. Each person connects their own
        Telegram from their profile.
      </p>

      {vm.notice && (
        <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
          <span>{vm.notice}</span>
          <button className="text-muted-foreground" onClick={vm.clearNotice}>
            Dismiss
          </button>
        </div>
      )}

      <InviteToAppCard orgName={org.displayName} />

      {/* Status */}
      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="font-semibold">Status</h3>
        {!bot.configured ? (
          <div className="space-y-2 text-sm">
            <p>No bot is set up on this server yet. To add one:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>In Telegram, message @BotFather, send /newbot and follow the steps.</li>
              <li>
                Put the token it gives you in the telegram-bots container&apos;s environment as{" "}
                <code>STAFF_BOT_TOKEN</code>. Use a different bot from the patient bot.
              </li>
              <li>Restart the telegram-bots container. This page updates within a minute.</li>
            </ol>
          </div>
        ) : (
          <ul className="space-y-1.5 text-sm">
            <StatusLine ok>
              Bot <strong>@{bot.username}</strong>
              {bot.tokenHint && (
                <span className="text-muted-foreground"> · token {bot.tokenHint}</span>
              )}
            </StatusLine>
            <StatusLine ok={bot.online}>
              {bot.online
                ? "Running"
                : `Not running. Last seen ${when(bot.heartbeatAt)}. Check the telegram-bots container.`}
            </StatusLine>
            <StatusLine ok={bot.apnsConfigured}>
              {bot.apnsConfigured
                ? "iPhone push works on this server"
                : "iPhone push is off or not working (Notifications → iPhone Push)"}
            </StatusLine>
            {bot.lastError && (
              <li className="flex items-start gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>
                  Last error ({when(bot.lastErrorAt)}): {bot.lastError}
                </span>
              </li>
            )}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          Last 24 hours: {stats.sent24h} sent, {stats.failed24h} failed, {stats.dropped24h} not
          sent (quiet hours or settings). {stats.queued > 0 && `${stats.queued} waiting.`}
        </p>
      </section>

      {/* Settings */}
      <section className="flex flex-col gap-6 rounded-lg border p-4">
        <h3 className="font-semibold">Settings</h3>

        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="staff-bot-enabled">Send notices to Telegram</Label>
            <p className="text-sm text-muted-foreground">
              When off, nothing goes to Telegram and staff can&apos;t connect.
            </p>
          </div>
          <Switch
            id="staff-bot-enabled"
            checked={s.enabled}
            disabled={vm.saving || (!bot.configured && !s.enabled)}
            onCheckedChange={(enabled) => vm.save({ enabled })}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Who gets what</Label>
          <Select value={s.effectiveMode} onValueChange={(v) => vm.save({ mode: v as StaffBotMode })}>
            <SelectTrigger className="max-w-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(MODE_TEXT) as StaffBotMode[]).map((m) => (
                <SelectItem key={m} value={m}>
                  {MODE_TEXT[m].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">{MODE_TEXT[s.effectiveMode].help}</p>
          {!bot.apnsConfigured && s.effectiveMode !== "bot_only" && (
            <p className="text-sm text-amber-600 dark:text-amber-400">
              iPhone push isn&apos;t working here, so in practice everyone gets Telegram.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>How much a notice says</Label>
          <Select
            value={s.detailLevel}
            onValueChange={(v) => vm.save({ detailLevel: v as StaffBotDetailLevel })}
          >
            <SelectTrigger className="max-w-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(LEVEL_TEXT) as StaffBotDetailLevel[]).map((l) => (
                <SelectItem key={l} value={l}>
                  {LEVEL_TEXT[l].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">{LEVEL_TEXT[s.detailLevel].help}</p>
          <p className="text-sm text-muted-foreground">
            This is for Telegram only. Phone push about a patient has its own setting in{" "}
            <a className="underline" href="/admin?section=privacy-settings">
              Privacy Settings
            </a>
            .
          </p>
          <div className="rounded-md bg-muted px-3 py-2 text-sm">
            <span className="text-muted-foreground">Example: </span>
            <span className="whitespace-pre-line">
              {renderStaffBotNotice({ key: "patient_update", level: s.detailLevel, ...SAMPLE })}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>During someone&apos;s quiet hours</Label>
          <Select
            value={s.quietHoursBehavior}
            onValueChange={(v) => vm.save({ quietHoursBehavior: v as StaffBotQuietHoursBehavior })}
          >
            <SelectTrigger className="max-w-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(QUIET_TEXT) as StaffBotQuietHoursBehavior[]).map((q) => (
                <SelectItem key={q} value={q}>
                  {QUIET_TEXT[q]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">Calls ring through quiet hours either way.</p>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="staff-bot-calls">Tell people about calls</Label>
            <p className="text-sm text-muted-foreground">
              Telegram can&apos;t ring, but the bot can tell connected staff who is calling (with
              Apple push first, only those the app can&apos;t ring). When the call ends the message
              changes to &quot;Missed call&quot; or &quot;Answered call&quot;.
            </p>
          </div>
          <Switch
            id="staff-bot-calls"
            checked={s.callsEnabled}
            disabled={vm.saving}
            onCheckedChange={(callsEnabled) => vm.save({ callsEnabled })}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="staff-bot-delete-read">Remove notices once read</Label>
            <p className="text-sm text-muted-foreground">
              When someone reads a notice in the app, the bot deletes its Telegram copy, so less
              stays in Telegram. Telegram only allows this for 48 hours.
            </p>
          </div>
          <Switch
            id="staff-bot-delete-read"
            checked={s.deleteOnRead}
            disabled={vm.saving}
            onCheckedChange={(deleteOnRead) => vm.save({ deleteOnRead })}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="staff-bot-sign-in">Let staff approve sign-ins in Telegram</Label>
            <p className="text-sm text-muted-foreground">
              Staff who connected Telegram can approve a sign-in there instead of typing an
              authenticator code. They tap the number shown on the sign-in screen.
            </p>
          </div>
          <Switch
            id="staff-bot-sign-in"
            checked={s.signInApproval}
            disabled={vm.saving}
            onCheckedChange={(signInApproval) => vm.save({ signInApproval })}
          />
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Organization name</p>
          <p className="text-sm text-muted-foreground">
            The bot uses <span className="font-medium text-foreground">{org.name ?? s.orgDisplayName ?? "no name"}</span>{" "}
            in its messages. Change it in Organization Profile.
          </p>
        </div>
      </section>

      {/* Coverage */}
      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="font-semibold">Who can be reached</h3>
        <p className="text-sm">
          Of {coverage.total} approved staff: {coverage.push} by Apple push only, {coverage.telegram}{" "}
          by Telegram only, {coverage.both} by both,{" "}
          <span className={coverage.neither > 0 ? "font-medium text-amber-600 dark:text-amber-400" : ""}>
            {coverage.neither} by neither
          </span>
          .
        </p>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={vm.selected.size === 0 || vm.acting}
            onClick={() => vm.act("remind")}
          >
            Remind to connect
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={vm.selected.size === 0 || vm.acting || !s.enabled}
            onClick={() => vm.act("test")}
          >
            Send test
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={vm.selected.size === 0 || vm.acting}
            onClick={() => {
              if (window.confirm(`Disconnect Telegram for ${vm.selected.size} selected?`)) vm.act("disconnect");
            }}
          >
            Disconnect
          </Button>
          <span className="self-center text-sm text-muted-foreground">
            {vm.selected.size > 0 && `${vm.selected.size} selected`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-2">
                  <input
                    type="checkbox"
                    aria-label="Select everyone"
                    checked={allSelected}
                    onChange={() =>
                      vm.setSelected(allSelected ? new Set() : new Set(people.map((p) => p.userId)))
                    }
                  />
                </th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Apple push</th>
                <th className="py-2 pr-4">Telegram</th>
                <th className="py-2">Last notice</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.userId} className="border-b last:border-0">
                  <td className="py-2 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.name}`}
                      checked={vm.selected.has(p.userId)}
                      onChange={() => vm.toggle(p.userId)}
                    />
                  </td>
                  <td className="py-2 pr-4">
                    <div>{p.name || p.email}</div>
                    <div className="text-xs text-muted-foreground">{p.email}</div>
                  </td>
                  <td className="py-2 pr-4">{accountTypeWord(p.accountType)}</td>
                  <td className="py-2 pr-4">{p.hasPush ? "Yes" : "—"}</td>
                  <td className="py-2 pr-4">
                    {!p.telegram
                      ? "Not connected"
                      : {
                          active: "Connected",
                          paused: "Paused",
                          blocked: "Blocked the bot",
                          needs_relink: "Needs to connect again",
                        }[p.telegram.status] ?? p.telegram.status}
                    {p.telegram?.username && (
                      <div className="text-xs text-muted-foreground">@{p.telegram.username}</div>
                    )}
                  </td>
                  <td className="py-2">{when(p.telegram?.lastDeliveryAt ?? null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Delivery log */}
      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Delivery log</h3>
          <Select value={vm.logStatus || "all"} onValueChange={(v) => vm.setLogStatus(v === "all" ? "" : v)}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
              <SelectItem value="pending">Waiting</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="dropped">Not sent</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-sm text-muted-foreground">
          The last 30 days. Message text isn&apos;t kept.
        </p>
        {vm.logLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : vm.log.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-4">When</th>
                  <th className="py-2 pr-4">To</th>
                  <th className="py-2 pr-4">Kind</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody>
                {vm.log.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 whitespace-nowrap">{when(d.createdAt)}</td>
                    <td className="py-2 pr-4">{d.name}</td>
                    <td className="py-2 pr-4">{d.kind.replace(/_/g, " ")}</td>
                    <td className={`py-2 pr-4 ${STATUS_COLORS[d.status] ?? ""}`}>{d.status}</td>
                    <td className="py-2 text-muted-foreground">
                      {d.dropReason?.replace(/_/g, " ") ?? d.lastError ?? (d.attempts > 1 ? `${d.attempts} tries` : "")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

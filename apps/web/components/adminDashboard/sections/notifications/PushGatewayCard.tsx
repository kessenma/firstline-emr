"use client";
// apps/web/components/adminDashboard/sections/notifications/PushGatewayCard.tsx
// Admin dashboard → Notifications → iPhone push (docs/features/push-gateway/plan.md, D7).
// The switch, what leaves this server when it is on, the registration state, the last check
// and the last problem, and Register now / Check / New key. The key shows as a hint only.
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { PUSH_DETAIL_TEXT } from "@firstline/shared/org";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { usePushGatewayCard } from "./PushGatewayCardViewModel";

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : "—");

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

export function PushGatewayCard() {
  const vm = usePushGatewayCard();
  const o = vm.overview;

  if (vm.isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }
  if (!o) return <p className="p-6 text-red-600">{vm.loadError ?? "Couldn't load."}</p>;

  const gatewayName = o.firstlineGateway ? "Firstline's push gateway at push.firstline.care" : `the push gateway at ${o.gatewayUrl}`;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Sends notices and call rings to staff iPhones through {gatewayName}, which signs them for
        Apple. The gateway keeps no copy and no record of what it sends.
      </p>

      {vm.notice && (
        <div
          className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm ${vm.notice.ok ? "" : "border-amber-500 text-amber-700 dark:text-amber-400"}`}
        >
          <span>{vm.notice.text}</span>
          <Button type="button" intent="ghost" size="sm" onClick={vm.clearNotice}>
            Dismiss
          </Button>
        </div>
      )}

      <section className="flex flex-col gap-4 rounded-lg border p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="push-gateway-enabled">Send iPhone push</Label>
            <p className="text-sm text-muted-foreground">
              {o.enabledBy === "env"
                ? "Turned on in the server's environment (PUSH_GATEWAY_ENABLED). Change it there to turn it off."
                : "Off until you turn it on. Turning it on registers this server with the gateway."}
            </p>
          </div>
          <Switch
            id="push-gateway-enabled"
            checked={o.enabled}
            disabled={vm.busy || o.enabledBy === "env"}
            onCheckedChange={(checked) => vm.setEnabled(checked)}
          />
        </div>

        <div className="rounded-md bg-muted/50 p-3 text-sm">
          <p className="font-medium">What leaves this server when it&apos;s on</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Each phone&apos;s device token, so Apple knows where to deliver.</li>
            <li>
              The notice text, at your detail level ({PUSH_DETAIL_TEXT[o.detailLevel].label}):{" "}
              {PUSH_DETAIL_TEXT[o.detailLevel].help} Change it in Privacy Settings.
            </li>
            <li>For call rings, the caller&apos;s name.</li>
            <li>It goes to {gatewayName}, then to Apple.</li>
          </ul>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="font-semibold">Status</h3>
        <ul className="space-y-1.5 text-sm">
          <StatusLine ok={o.registered}>
            {o.keySource === "env"
              ? `Uses the key set in the server's environment (PUSH_GATEWAY_KEY, ${o.keyHint ?? "…"}).`
              : o.registered
                ? `Registered${o.installId ? ` as ${o.installId}` : ""} on ${when(o.registeredAt)} · key ${o.keyHint ?? "…"}`
                : o.storedKeyUnreadable
                  ? "A key is stored but can't be read: TOTP_ENCRYPTION_KEY changed. Get a new key from the gateway's operator."
                  : "Not registered yet."}
          </StatusLine>
          <StatusLine ok={!!o.address}>
            {o.address ? `This server's address: ${o.address}` : "This server's address isn't set (NEXTAUTH_URL)."}
          </StatusLine>
          <StatusLine ok={!!o.lastCheck?.ok}>
            {o.lastCheck
              ? `Last check ${when(o.lastCheck.at)}: ${o.lastCheck.detail ?? (o.lastCheck.ok ? "fine" : "failed")}`
              : "Not checked yet."}
          </StatusLine>
          {o.lastProblem && (
            <li className="flex items-start gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>
                Last problem ({when(o.lastProblem.at)}): {o.lastProblem.detail ?? o.lastProblem.problem}
              </span>
            </li>
          )}
        </ul>

        <div className="flex flex-wrap gap-2">
          <Button
            intent="outline"
            size="sm"
            disabled={vm.busy || o.keySource === "env" || !o.enabled}
            onClick={vm.register}
          >
            {vm.busyAction === "register" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Register now
          </Button>
          <Button intent="outline" size="sm" disabled={vm.busy || !o.registered} onClick={vm.check}>
            {vm.busyAction === "check" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Check
          </Button>
          <Button
            intent="outline"
            size="sm"
            disabled={vm.busy || o.keySource !== "stored"}
            onClick={() => {
              if (window.confirm("Get a new key? The current key stops working at once.")) vm.rotate();
            }}
          >
            {vm.busyAction === "rotate" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            New key
          </Button>
        </div>
      </section>
    </div>
  );
}

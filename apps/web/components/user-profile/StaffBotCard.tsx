// Docs: https://docs.firstline.care/clinicians/telegram-notices/
"use client";
// apps/web/components/user-profile/StaffBotCard.tsx
// "Telegram notices" on the notification settings page: connect, confirm,
// pause, test, disconnect. Hidden entirely when the organization hasn't
// switched the staff bot on and the user has no link.
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import QRCode from "qrcode";
import { Send, AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import type {
  StaffBotLinkTokenResponse,
  StaffBotMe,
} from "@firstline/shared/staff-bot";
import { t } from "@firstline/shared/i18n";
import { T } from "@firstline/shared/i18n/react";

function useAuthHeaders() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const errorText = (e: unknown) =>
  (axios.isAxiosError(e) && (e.response?.data as { error?: string })?.error) ||
  "Something went wrong. Try again.";

export function StaffBotCard() {
  const headers = useAuthHeaders();
  const queryClient = useQueryClient();
  const [started, setStarted] = useState<StaffBotLinkTokenResponse | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const { data: me, isLoading } = useQuery({
    queryKey: ["staffBotMe"],
    queryFn: async () =>
      (await axios.get<StaffBotMe>("/api/staff-bot/me", { headers })).data,
    // Watch for the Start press in Telegram while a link is open.
    refetchInterval: (q) =>
      q.state.data?.pending && !q.state.data.pending.claimedBy ? 3000 : false,
  });

  useEffect(() => {
    if (!started) return setQr(null);
    QRCode.toDataURL(started.deepLink, { width: 180, margin: 1 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [started]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["staffBotMe"] });
  const onError = (e: unknown) => setMessage(errorText(e));

  const start = useMutation({
    mutationFn: async () =>
      (await axios.post<StaffBotLinkTokenResponse>("/api/staff-bot/link-token", {}, { headers })).data,
    onSuccess: (data) => {
      setMessage(null);
      setStarted(data);
      refresh();
    },
    onError,
  });
  const confirm = useMutation({
    mutationFn: async (vars: { tokenId: string; accept: boolean }) =>
      axios.post("/api/staff-bot/confirm", vars, { headers }),
    onSuccess: (_d, vars) => {
      setStarted(null);
      setMessage(vars.accept ? null : "Not connected.");
      refresh();
    },
    onError,
  });
  const pause = useMutation({
    mutationFn: async (paused: boolean) =>
      axios.patch("/api/staff-bot/link", { paused }, { headers }),
    onSuccess: refresh,
    onError,
  });
  const disconnect = useMutation({
    mutationFn: async () => axios.delete("/api/staff-bot/link", { headers }),
    onSuccess: () => {
      setMessage("Disconnected.");
      refresh();
    },
    onError,
  });
  const test = useMutation({
    mutationFn: async () => axios.post("/api/staff-bot/test", {}, { headers }),
    onSuccess: () => setMessage("Test sent. It should arrive in Telegram in a few seconds."),
    onError,
  });

  if (isLoading || !me) return null;
  if (!me.available && !me.link) return null;

  const link = me.link;
  const pending = me.pending;
  const who = (p: { telegramUsername: string | null; telegramFirstName: string | null }) =>
    [p.telegramFirstName, p.telegramUsername ? `@${p.telegramUsername}` : null]
      .filter(Boolean)
      .join(" ") || t("a Telegram account");
  const claimedName = pending?.claimedBy ? who(pending.claimedBy) : "";
  const codeShown = started ? `${started.code.slice(0, 4)} ${started.code.slice(4)}` : "";

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <Send className="mt-0.5 h-5 w-5 text-primary" />
        <div className="flex-1">
          <Label className="text-sm font-medium">Telegram notices</Label>
          <p className="text-xs text-muted-foreground mt-0.5">
            {me.botUsername
              ? t("Get short notices in Telegram when the app is closed. They follow the settings below. The bot is @{bot}; it never asks for passwords or codes.", { bot: me.botUsername })
              : t("Get short notices in Telegram when the app is closed. They follow the settings below.")}
          </p>
        </div>
      </div>

      {/* Waiting for "that's me" */}
      {pending?.claimedBy && (
        <div className="rounded-md bg-muted p-3 space-y-2">
          <p className="text-sm">
            <T>Connect Telegram account <strong>{claimedName}</strong>?</T>
          </p>
          <div className="flex gap-2">
            <Button intent="primary"
              size="sm"
              disabled={confirm.isPending}
              onClick={() => confirm.mutate({ tokenId: pending.tokenId, accept: true })}
            >
              Yes, that&apos;s me
            </Button>
            <Button
              size="sm"
              intent="outline"
              disabled={confirm.isPending}
              onClick={() => confirm.mutate({ tokenId: pending.tokenId, accept: false })}
            >
              Not me
            </Button>
          </div>
        </div>
      )}

      {/* Link shown, waiting for Start in Telegram */}
      {!pending?.claimedBy && started && (
        <div className="rounded-md bg-muted p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-4">
            {qr && <img src={qr} alt="QR code that opens the bot in Telegram" className="h-36 w-36 rounded" />}
            <div className="space-y-2 text-sm">
              <p>Scan the code with your phone, or open the link, then press Start.</p>
              <Button intent="primary" size="sm" asChild>
                <a href={started.deepLink} target="_blank" rel="noreferrer">
                  Open Telegram
                </a>
              </Button>
              <p className="text-xs text-muted-foreground">
                <T>No link? Send this code to the bot:{" "}
                <span className="font-mono text-foreground">
                  {codeShown}
                </span></T>
              </p>
            </div>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Waiting for Telegram…
          </p>
        </div>
      )}

      {!pending?.claimedBy && !started && pending && !link && (
        <p className="text-xs text-muted-foreground">
          <T>A connection was started but not finished.{" "}
          <Button type="button" intent="link" size="sm" onClick={() => start.mutate()}>
            Start again
          </Button></T>
        </p>
      )}

      {/* Connected */}
      {link && (link.status === "active" || link.status === "paused") && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            {link.status === "paused" ? t("Connected as {name} (paused)", { name: who(link) }) : t("Connected as {name}", { name: who(link) })}
          </p>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="staff-bot-pause" className="text-sm">
              Pause Telegram notices
            </Label>
            <Switch
              id="staff-bot-pause"
              checked={link.status === "paused"}
              disabled={pause.isPending}
              onCheckedChange={(paused) => pause.mutate(paused)}
            />
          </div>
          <div className="flex gap-2">
            <Button size="sm" intent="outline" disabled={test.isPending} onClick={() => test.mutate()}>
              Send test
            </Button>
            <Button
              size="sm"
              intent="outline"
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              Disconnect
            </Button>
          </div>
        </div>
      )}

      {/* Broken link */}
      {link && (link.status === "blocked" || link.status === "needs_relink") && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
          <p className="flex items-start gap-2 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
            {link.status === "blocked"
              ? "Telegram notices stopped: the bot is blocked in Telegram. Unblock it there, or connect again."
              : "Telegram notices stopped: this connection no longer works. Connect again."}
          </p>
          {me.available && (
            <Button intent="primary" size="sm" disabled={start.isPending} onClick={() => start.mutate()}>
              Connect again
            </Button>
          )}
        </div>
      )}

      {/* Not connected */}
      {!link && !started && !pending && me.available && (
        <Button intent="primary" size="sm" disabled={start.isPending} onClick={() => start.mutate()}>
          Connect Telegram
        </Button>
      )}

      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}

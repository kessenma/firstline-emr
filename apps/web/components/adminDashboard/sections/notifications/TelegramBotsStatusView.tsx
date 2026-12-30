"use client";
// apps/web/components/adminDashboard/sections/notifications/TelegramBotsStatusView.tsx
// Admin dashboard → Notifications → Telegram bots: whether the telegram-bots container
// (apps/telegram-bots) is running, and each of its parts. iPhone push has its own card.
import { Activity, CheckCircle2, CircleDashed, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  COMPONENT_LABELS,
  componentText,
  formatUptime,
  useTelegramBotsStatus,
  type ComponentState,
} from "./TelegramBotsStatusViewModel";

function StateIcon({ state }: { state: ComponentState | undefined }) {
  if (state === "ok") return <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600" />;
  if (state === "down") return <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-600" />;
  return <CircleDashed className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />;
}

export function TelegramBotsStatusView() {
  const { health, checkedAt, isLoading, check } = useTelegramBotsStatus();
  const reached = !!health && !health.error;
  const parts = Object.keys(COMPONENT_LABELS);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          The telegram-bots container runs the patient and staff Telegram bots and the timer for
          automatic sending to OpenEMR. Each part runs only when it is set up.
        </p>
        <Button size="sm" intent="outline" onClick={() => void check()} disabled={isLoading}>
          {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Activity className="mr-2 h-4 w-4" />}
          Check
        </Button>
      </div>

      {!health ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking…
        </div>
      ) : !reached ? (
        <p className="text-sm text-red-600 dark:text-red-400">
          Can&apos;t reach the telegram-bots container ({health.error}). The web app works
          without it; the Telegram bots don&apos;t.
        </p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          <li className="flex items-start gap-2">
            <StateIcon state={health.status === "healthy" ? "ok" : "down"} />
            <span>
              {health.status === "healthy" ? "Running" : "Running, but a part that is set up isn't working"}
              {typeof health.uptime === "number" && (
                <span className="text-muted-foreground"> · up {formatUptime(health.uptime)}</span>
              )}
            </span>
          </li>
          {parts.map((part) => (
            <li key={part} className="flex items-start gap-2">
              <StateIcon state={health.components?.[part]} />
              <span>
                {COMPONENT_LABELS[part]}:{" "}
                <span className="text-muted-foreground">{componentText(health.components?.[part])}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {checkedAt && (
        <p className="text-xs text-muted-foreground">Checked {checkedAt.toLocaleTimeString()}</p>
      )}
    </div>
  );
}

"use client";
// apps/web/components/adminDashboard/sections/notifications/TelegramBotsStatusViewModel.ts
// The telegram-bots container's /health, through GET /api/notifications/health (admins only).

import { useCallback, useEffect, useState } from "react";

/** "ok", "down" or "not_configured" for each part of the container. */
export type ComponentState = "ok" | "down" | "not_configured" | string;

export interface TelegramBotsHealth {
  status: "healthy" | "unhealthy";
  service?: string;
  uptime?: number;
  database_connected?: boolean;
  components?: Record<string, ComponentState>;
  /** Set by the web app when it couldn't reach the container. */
  error?: string;
}

/** The parts the container reports, in the order shown. */
export const COMPONENT_LABELS: Record<string, string> = {
  patient_bot: "Patient bot",
  staff_bot: "Staff bot",
  database: "Database",
  openemr_auto_send: "Automatic sending to OpenEMR",
};

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function componentText(state: ComponentState | undefined): string {
  if (state === "ok") return "Running";
  if (state === "down") return "Not working";
  if (state === "not_configured") return "Not set up";
  return "Unknown";
}

export function useTelegramBotsStatus() {
  const [health, setHealth] = useState<TelegramBotsHealth | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const check = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/notifications/health", { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as TelegramBotsHealth | null;
      setHealth(body ?? { status: "unhealthy", error: `Answered ${res.status}` });
    } catch (err) {
      setHealth({ status: "unhealthy", error: err instanceof Error ? err.message : "Can't reach the server" });
    } finally {
      setCheckedAt(new Date());
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  return { health, checkedAt, isLoading, check };
}

// lib/fhir/autosend/settings.ts
// Reading `fhir_auto_send` rows as AutoSendSettings (P6-0). No row means off with the defaults,
// so a fresh install and a new connection need no row until an admin turns sending on.

import type { FhirAutoSendRow } from "@/db/schema/dataExchange";
import {
  AUTO_SEND_MODES,
  MAX_WAIT_DEFAULT_S,
  PAUSE_REASONS,
  QUIET_DEFAULT_S,
  START_CHOICES,
  type AutoSendSettings,
} from "./types";

function oneOf<T extends string>(list: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : null;
}

function positive(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Settings of one connection; `row` undefined (or null) means automatic sending was never set up. */
export function settingsFromRow(
  row: Partial<FhirAutoSendRow> | null | undefined,
  connectionId: string,
): AutoSendSettings {
  const r = row ?? {};
  const quietSeconds = positive(r.quietSeconds, QUIET_DEFAULT_S);
  return {
    connectionId,
    mode: oneOf(AUTO_SEND_MODES, r.mode) ?? "off",
    missionIds: Array.isArray(r.missionIds) ? r.missionIds.filter((m): m is string => typeof m === "string") : [],
    onSince: r.onSince ?? null,
    startChoice: oneOf(START_CHOICES, r.startChoice),
    startJobId: r.startJobId ?? null,
    // An unknown reason (a newer release's) still pauses: read it as an admin pause.
    pausedReason: r.pausedReason ? (oneOf(PAUSE_REASONS, r.pausedReason) ?? "admin") : null,
    pausedAt: r.pausedAt ?? null,
    quietSeconds,
    // The cap is never shorter than the quiet period.
    maxWaitSeconds: Math.max(positive(r.maxWaitSeconds, MAX_WAIT_DEFAULT_S), quietSeconds),
    changedById: r.changedById ?? null,
    changedAt: r.changedAt ?? null,
    retryAt: r.retryAt ?? null,
    failures: typeof r.failures === "number" && r.failures > 0 ? r.failures : 0,
    stuckSince: r.stuckSince ?? null,
    stuckNotifiedAt: r.stuckNotifiedAt ?? null,
    scannedUntil: r.scannedUntil ?? null,
    leaseUntil: r.leaseUntil ?? null,
    lastTickAt: r.lastTickAt ?? null,
    tickerSeenAt: r.tickerSeenAt ?? null,
  };
}

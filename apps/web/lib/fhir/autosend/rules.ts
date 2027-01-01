// lib/fhir/autosend/rules.ts
// The rules of automatic sending as pure functions (P6-0), so the tick (P6-A), the admin card
// (P6-C) and the end-to-end test (P6-D) agree on them. No database, no clock: callers pass `now`.

import type { SendPatientReport } from "../jobs/types";
import {
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  MAX_WAIT_DEFAULT_S,
  QUIET_DEFAULT_S,
  ROW_RETRY_MS,
  SCAN_OVERLAP_MS,
  STUCK_NOTICE_MS,
  TICK_EVERY_MS,
  TICK_MAX_MS,
  TICK_MIN_MS,
  TICKER_SILENT_MS,
  type AutoSendSettings,
  type AutoSendState,
  type OutboxState,
  type PatientSendKind,
  type PauseReason,
} from "./types";

export interface QuietSettings {
  quietSeconds: number;
  maxWaitSeconds: number;
}

export const DEFAULT_QUIET: QuietSettings = {
  quietSeconds: QUIET_DEFAULT_S,
  maxWaitSeconds: MAX_WAIT_DEFAULT_S,
};

/**
 * When a changed patient is due (Q113): `quietSeconds` after its latest change, but never later
 * than `maxWaitSeconds` after its first unsent change. Never earlier than `now`, so `due_at`
 * reads as a real time (a change found late is due at once).
 */
export function nextSendAt(
  firstChangeAt: Date,
  lastChangeAt: Date,
  now: Date,
  settings: QuietSettings = DEFAULT_QUIET,
): Date {
  const afterQuiet = lastChangeAt.getTime() + settings.quietSeconds * 1000;
  const cap = firstChangeAt.getTime() + settings.maxWaitSeconds * 1000;
  return new Date(Math.max(now.getTime(), Math.min(afterQuiet, cap)));
}

/** The part of a queue row the change rules read. */
export interface OutboxRowState {
  state: OutboxState;
  firstChangedAt: Date;
  changedAt: Date;
  dueAt: Date;
  attempts: number;
  /** Changes up to here are already in OpenEMR. */
  sentThrough: Date | null;
}

/** What the scan found for one patient: its earliest and latest change in the scan window. */
export interface ScannedChange {
  firstAt: Date;
  lastAt: Date;
}

/** The queue row's new values after a change was found, or null when there is nothing to do. */
export type MergedChange = Pick<OutboxRowState, "state" | "firstChangedAt" | "changedAt" | "dueAt" | "attempts">;

/**
 * Folds a change the scan found into the patient's queue row (AD1, AD2, AD6):
 * - a change already sent (at or before `sent_through`) or already known: nothing to do. The scan
 *   re-reads the last 10 minutes every time, so this is the common case;
 * - a waiting row: the latest change moves the due time (latest wins); the first change and a
 *   pending retry time are kept, so the one-hour cap still holds;
 * - any other row (sent, needs attention, not ready, from a file, failed), or no row: a new
 *   round of waiting starting at this change.
 */
export function mergeChange(
  row: OutboxRowState | null,
  change: ScannedChange,
  now: Date,
  settings: QuietSettings = DEFAULT_QUIET,
): MergedChange | null {
  const lastAt = change.lastAt;
  const sentThrough = row?.sentThrough?.getTime() ?? null;
  if (sentThrough !== null && lastAt.getTime() <= sentThrough) return null;
  // The earliest change not yet sent; when the window holds both sent and unsent changes, the
  // sent mark is the safe lower bound (the cap then comes a little early, never late).
  const firstAt = new Date(Math.max(change.firstAt.getTime(), sentThrough ?? -Infinity));

  if (row && row.state === "waiting") {
    if (lastAt.getTime() <= row.changedAt.getTime()) return null;
    const first = row.firstChangedAt;
    const due = nextSendAt(first, lastAt, now, settings);
    return {
      state: "waiting",
      firstChangedAt: first,
      changedAt: lastAt,
      // A row waiting for a retry keeps its retry time when that is later.
      dueAt: row.attempts > 0 && row.dueAt > due ? row.dueAt : due,
      attempts: row.attempts,
    };
  }

  return {
    state: "waiting",
    firstChangedAt: firstAt,
    changedAt: lastAt,
    dueAt: nextSendAt(firstAt, lastAt, now, settings),
    attempts: 0,
  };
}

/**
 * Where the scan starts: the mark minus the overlap, but never before automatic sending was
 * turned on ("changes from now on", Q112). Null when it isn't on.
 */
export function scanFrom(
  scannedUntil: Date | null,
  onSince: Date | null,
  overlapMs: number = SCAN_OVERLAP_MS,
): Date | null {
  if (!onSince) return null;
  if (!scannedUntil) return onSince;
  return new Date(Math.max(scannedUntil.getTime() - overlapMs, onSince.getTime()));
}

/** Connection backoff after `failures` failed tries in a row (AD7): 30 s doubling to 1 h. */
export function connectionBackoffMs(failures: number): number {
  if (failures <= 0) return 0;
  return Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
}

/**
 * Wait before retrying one patient after `attempts` unexpected errors in a row (AD7), or null
 * when there are no retries left (the row becomes failed).
 */
export function rowRetryDelayMs(attempts: number): number | null {
  if (attempts <= 0) return 0;
  return attempts <= ROW_RETRY_MS.length ? ROW_RETRY_MS[attempts - 1] : null;
}

/** Item outcomes that need a person (Q114): changed in OpenEMR, refused there, or failed. */
const ATTENTION_OUTCOMES = new Set(["changed_there", "refused", "failed"]);

/** The queue row's state after a finished send of the patient (manual or automatic). */
export function outcomeState(report: Pick<SendPatientReport, "ready" | "items">): OutboxState {
  if (!report.ready) return "not_ready";
  return report.items.some((i) => ATTENTION_OUTCOMES.has(i.outcome)) ? "needs_attention" : "sent";
}

/** The content-free reasons a person should read, once each (for the Needs attention list). */
export function attentionReasons(report: Pick<SendPatientReport, "ready" | "reasons" | "items">): string[] {
  const out = new Set<string>(report.ready ? [] : report.reasons);
  for (const i of report.items) if (ATTENTION_OUTCOMES.has(i.outcome) && i.reason) out.add(i.reason);
  return [...out];
}

/** One `external_identifiers` Patient link of a patient, as `patientSendKind` reads it. */
export interface PatientLinkFact {
  /** The link's `system`, normalized like `connectionSystem`. */
  system: string;
  /** Written by a Firstline send job (including a pending create). */
  fromSend: boolean;
}

/** How a patient stands with the connected server (AD9, Q111). */
export function patientSendKind(links: readonly PatientLinkFact[], system: string): PatientSendKind {
  const here = links.filter((l) => l.system === system);
  if (here.some((l) => l.fromSend)) return "sent";
  if (here.length > 0) return "pulled";
  return links.length > 0 ? "from_file" : "never_sent";
}

/** May automatic sending send this patient at all? A file-imported, never-sent one: no (Q111). */
export function mayAutoSend(kind: PatientSendKind): boolean {
  return kind !== "from_file";
}

/** Is the patient in the chosen scope (checked when it is found and again when it is sent)? */
export function inScope(
  settings: Pick<AutoSendSettings, "mode" | "missionIds">,
  patient: { missionId: string | null },
): boolean {
  if (settings.mode === "all") return true;
  if (settings.mode === "missions") return !!patient.missionId && settings.missionIds.includes(patient.missionId);
  return false;
}

/** Events that can lift a pause (AD8). */
export type PauseEvent = "admin_resume" | "signed_in" | "certificate_ok" | "version_ok";

const CLEARS: Record<PauseEvent, readonly PauseReason[]> = {
  admin_resume: ["admin", "restore"],
  signed_in: ["sign_in"],
  certificate_ok: ["certificate"],
  version_ok: ["version"],
};

/** Does this event lift a pause with this reason? */
export function pauseClearedBy(event: PauseEvent, reason: PauseReason | null): boolean {
  return reason !== null && CLEARS[event].includes(reason);
}

/** Resume is offered to an admin only for their own pause and the restore pause (Q117). */
export function canAdminResume(reason: PauseReason | null): boolean {
  return pauseClearedBy("admin_resume", reason);
}

/** The overall state for the card and the tick answer. */
export function autoSendState(
  settings: Pick<AutoSendSettings, "mode" | "pausedReason" | "retryAt"> | null,
  connection: { signedIn: boolean } | null,
  now: Date,
): AutoSendState {
  if (!settings || settings.mode === "off") return "off";
  if (!connection || !connection.signedIn) return "not_signed_in";
  if (settings.pausedReason) return "paused";
  if (settings.retryAt && settings.retryAt.getTime() > now.getTime()) return "backing_off";
  return "on";
}

/** The telegram-bots container hasn't ticked for a while: an open admin page ticks instead (AD3). */
export function isTickerSilent(tickerSeenAt: Date | null, now: Date): boolean {
  return !tickerSeenAt || now.getTime() - tickerSeenAt.getTime() > TICKER_SILENT_MS;
}

/** Q118: stuck (paused or unreachable) long enough for the one notice of this episode. */
export function isStuck(stuckSince: Date | null, now: Date): boolean {
  return !!stuckSince && now.getTime() - stuckSince.getTime() >= STUCK_NOTICE_MS;
}

/** The wait a ticker (or the admin page) follows after a tick answer's hint (none: 15 s). */
export function clampNextInMs(hint: number | null | undefined): number {
  if (typeof hint !== "number" || !Number.isFinite(hint)) return TICK_EVERY_MS;
  return Math.min(TICK_MAX_MS, Math.max(TICK_MIN_MS, Math.round(hint)));
}

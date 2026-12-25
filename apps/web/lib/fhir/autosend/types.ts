// lib/fhir/autosend/types.ts
// Automatic sending to OpenEMR (Phase 6, docs/features/openemr-compatibility/phases/
// phase-6-auto-send.md): the shared words and numbers every package builds on. Pure types and
// constants; no database or Next imports (the schema imports the unions from here).
//
// Model in one paragraph: one settings row per connection (`fhir_auto_send`, no row = off) and
// one queue row per changed patient (`fhir_outbox`). A tick (the telegram-bots container every 15 s,
// or an open admin page when that stops) scans the watched tables' `updated_at` for changed
// patients, upserts their queue rows, and sends the due ones one at a time through the same
// per-patient send code as a manual run, with overwrite off.

/** Who is sent: nobody, every patient, or the patients of chosen missions (Kyle, 2026-12-13). */
export const AUTO_SEND_MODES = ["off", "all", "missions"] as const;
export type AutoSendMode = (typeof AUTO_SEND_MODES)[number];

/**
 * A queue row's state. "Being sent" is not a state: it is `locked_until` in the future, so a
 * process that dies mid-send leaves nothing stuck.
 * - waiting: changed; due at `due_at` (quiet period, or a retry time)
 * - sent: everything Firstline changed up to `sent_through` is in OpenEMR
 * - needs_attention: sent, but at least one item was changed in OpenEMR, refused or failed;
 *   a person looks (Q114). Waits until the patient changes again or an admin presses Retry
 * - not_ready: missing what OpenEMR needs (sex, full birth date); waits for the next change
 * - from_file: imported from a file and never sent to this server: never created automatically
 *   (Q111); an admin sends it by hand after checking
 * - failed: unexpected errors after every row retry (AD7); Retry or the next change
 */
export const OUTBOX_STATES = ["waiting", "sent", "needs_attention", "not_ready", "from_file", "failed"] as const;
export type OutboxState = (typeof OUTBOX_STATES)[number];

/**
 * Why sending is paused (AD8). `admin` and `restore` are cleared only by an admin's Resume;
 * the others clear themselves when their cause is fixed (sign in again, check the certificate,
 * a version check passes).
 */
export const PAUSE_REASONS = ["admin", "sign_in", "certificate", "version", "restore"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

/** The answer to the prompt shown right after turning it on (Q112). Null: not answered yet. */
export const START_CHOICES = ["send_existing", "changes_only"] as const;
export type StartChoice = (typeof START_CHOICES)[number];

/** Who ran a tick: the telegram-bots container, or the admin page standing in for it (AD3). */
export type TickSource = "ticker" | "admin_page";

/** Who last sent a patient: automatic sending or a manual send job. */
export type SendSource = "auto" | "manual";

/**
 * The overall state the card and the tick answer show.
 * - off: mode off (or no settings row)
 * - not_signed_in: on, but the connection has no send sign-in (or no connection)
 * - paused: `paused_reason` set
 * - backing_off: OpenEMR couldn't be reached; next try at `retry_at`
 * - on: sending as changes come
 */
export const AUTO_SEND_STATES = ["off", "not_signed_in", "paused", "backing_off", "on"] as const;
export type AutoSendState = (typeof AUTO_SEND_STATES)[number];

/**
 * How a patient stands with the connected server, from its Patient links (AD9):
 * - sent: linked to this server by a Firstline send (or a pending send link)
 * - pulled: linked to this server, but the link came from a pull (only Firstline-made records go)
 * - from_file: no link to this server, linked to another system (a file import): never created
 * - never_sent: no Patient link at all: created when ready (Q111)
 */
export type PatientSendKind = "sent" | "pulled" | "from_file" | "never_sent";

/** Settings and state of one connection's automatic sending (`fhir_auto_send`), as code reads them. */
export interface AutoSendSettings {
  connectionId: string;
  mode: AutoSendMode;
  /** Chosen missions (mode `missions`). */
  missionIds: string[];
  /** When it was last turned on: the scan never looks before this ("changes from now on"). */
  onSince: Date | null;
  /** Q112 answer for the current "on" (null: the card still asks). */
  startChoice: StartChoice | null;
  /** The send job the `send_existing` answer started. */
  startJobId: string | null;
  pausedReason: PauseReason | null;
  pausedAt: Date | null;
  /** Q113: due this long after the latest change… */
  quietSeconds: number;
  /** …but never later than this after the first unsent change. */
  maxWaitSeconds: number;
  changedById: string | null;
  changedAt: Date | null;
  /** Connection backoff (AD7): no sending before this time; consecutive failures. */
  retryAt: Date | null;
  failures: number;
  /** Q118: paused or unreachable since; when the one notice for this episode went out. */
  stuckSince: Date | null;
  stuckNotifiedAt: Date | null;
  /** The scan has seen every change up to here (it re-reads SCAN_OVERLAP_MS before it). */
  scannedUntil: Date | null;
  /** A tick holds the row until this time (AD4). */
  leaseUntil: Date | null;
  lastTickAt: Date | null;
  /** The telegram-bots container's last tick (the admin page doesn't move it). */
  tickerSeenAt: Date | null;
}

// ── Numbers (phase file → P6-0) ──

/** The telegram-bots container ticks this often when the answer has no sooner hint (Q115). */
export const TICK_EVERY_MS = 15_000;
/** The ticker never follows a `nextInMs` below this… */
export const TICK_MIN_MS = 1_000;
/** …or above this. */
export const TICK_MAX_MS = 5 * 60_000;
/** Work one tick may do before it answers (same as a job step, DEFAULT_STEP_BUDGET_MS). */
export const TICK_BUDGET_MS = 8_000;
/** A tick's lease on the settings row; outlives the budget so a stuck tick frees it (AD4). */
export const TICK_LEASE_MS = 20_000;
/** A patient's queue row lock while one sender (tick or manual step) sends it. */
export const PATIENT_LOCK_MS = 20_000;
/** The answer's hint when another tick holds the lease. */
export const BUSY_RETRY_MS = 5_000;
/** The scan re-reads this far before its mark (slow transactions, other processes' clocks). */
export const SCAN_OVERLAP_MS = 10 * 60_000;
/** Q113: 15 minutes without changes… */
export const QUIET_DEFAULT_S = 15 * 60;
/** …at most an hour after the first change. */
export const MAX_WAIT_DEFAULT_S = 60 * 60;
/** Connection backoff (AD7): 30 s doubling up to an hour. */
export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 60 * 60_000;
/** One patient's unexpected errors (AD7): wait before retry n; after the last, the row fails. */
export const ROW_RETRY_MS: readonly number[] = [5 * 60_000, 15 * 60_000, 60 * 60_000, 60 * 60_000];
/** The ticker counts as gone after this; an open admin page then ticks itself (AD3). */
export const TICKER_SILENT_MS = 2 * 60_000;
/** Q118: one notice to admins once sending has been stuck this long. */
export const STUCK_NOTICE_MS = 24 * 60 * 60_000;
/** The ticker waits this long after a 404 (a web app without the route yet; AD15). */
export const OLD_WEB_WAIT_MS = 5 * 60_000;
/** `data_exchange_log.detail` of a patient sent automatically, and the log action for settings. */
export const AUTO_SEND_LOG_DETAIL = "automatic";
export const AUTO_SEND_LOG_ACTION = "auto_send";

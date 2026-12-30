// lib/fhir/autosend/api.ts
// Route shapes for automatic sending (Phase 6). P6-0 ships the shapes only; each route belongs
// to the package that builds it (phase file → Route contract).
//
//   POST /api/data-exchange/internal/auto-send/tick                       → TickAnswer      (P6-A)
//        Called by the telegram-bots container every TICK_EVERY_MS or after `nextInMs`, with
//        `Authorization: Bearer <FIRSTLINE_SERVICE_KEY>` (compared in constant time); empty
//        body. 401 without the key. A web app without this route answers 404: the ticker waits
//        OLD_WEB_WAIT_MS and logs once. Never carries patient ids or names.
//   GET  /api/admin/data-exchange/auto-send                               → AutoSendStatus  (P6-C)
//   PUT  /api/admin/data-exchange/auto-send   body AutoSendSettingsRequest → AutoSendStatus
//        Turning on (or widening the scope) needs `confirmServer` equal to the connection's
//        address; 409 without a send sign-in or with a server below 8.5. The answer carries
//        `startPrompt` when the Q112 question is open.
//   POST /api/admin/data-exchange/auto-send/start  body StartChoiceRequest → StartChoiceResponse
//        The Q112 answer. `send_existing` starts a normal `send` job (overwrite off) with the
//        patients in scope that were never sent, are ready and didn't come from a file (Q126).
//   POST /api/admin/data-exchange/auto-send/pause                         → AutoSendStatus
//   POST /api/admin/data-exchange/auto-send/resume                        → AutoSendStatus
//        Resume lifts only the `admin` and `restore` pauses (canAdminResume); after `restore`
//        the Q112 question opens again (Q128).
//   POST /api/admin/data-exchange/auto-send/retry  body RetryRequest       → AutoSendStatus
//        One patient's row, or every failed and needs-attention row: due now.
//   POST /api/admin/data-exchange/auto-send/tick                          → TickAnswer
//        The admin page standing in for a silent ticker (AD3); same work as the internal tick.
//   GET  /api/admin/data-exchange/auto-send/patients?state=&cursor=       → QueueListResponse
//        A read: no data_exchange_log row; names through lib/fhir/send/names.ts.
//
// Admin routes: 401 signed out, 403 not an admin. Errors: { error: string, details?: string[] }
// with 400, 401/403, 404, 409, as the other data exchange routes.

import type { FhirJobStatus } from "../jobs/types";
import type {
  AutoSendMode,
  AutoSendState,
  OutboxState,
  PauseReason,
  SendSource,
  StartChoice,
} from "./types";

export const AUTO_SEND_ROUTES = {
  /** The telegram-bots container's tick (service key). */
  tick: "/api/data-exchange/internal/auto-send/tick",
  status: "/api/admin/data-exchange/auto-send",
  start: "/api/admin/data-exchange/auto-send/start",
  pause: "/api/admin/data-exchange/auto-send/pause",
  resume: "/api/admin/data-exchange/auto-send/resume",
  retry: "/api/admin/data-exchange/auto-send/retry",
  adminTick: "/api/admin/data-exchange/auto-send/tick",
  patients: "/api/admin/data-exchange/auto-send/patients",
} as const;

/** Rows per page of the queue list. */
export const QUEUE_PAGE_SIZE = 50;

/** The answer to a tick (both routes). Counts only. */
export interface TickAnswer {
  state: AutoSendState;
  /** Rows waiting (due or not) after this tick. */
  waiting: number;
  /** Patients finished in this tick (sent, needs attention or not ready). */
  sentThisTick: number;
  /**
   * When to tick again: 0 = at once (due rows left; the ticker still waits TICK_MIN_MS),
   * otherwise until something could change (the next due row, the end of a backoff).
   * Followers clamp it with `clampNextInMs`.
   */
  nextInMs: number;
}

/** The Q112 question's numbers for the patients in scope. */
export interface StartPrompt {
  /** Never sent to this server, ready, not from a file: what "send now" would send. */
  neverSent: number;
  /** Never sent and not ready (sent at their next change once ready). */
  notReady: number;
  /** Imported from a file and never sent here: never sent automatically (Q111). */
  fromFile: number;
}

/** GET /auto-send and the answer of every admin write. */
export interface AutoSendStatus {
  /** A connection exists. */
  connected: boolean;
  /** The connection has a send sign-in. */
  signedIn: boolean;
  /** The connection's address, for the confirm step. */
  serverName: string | null;
  mode: AutoSendMode;
  missionIds: string[];
  state: AutoSendState;
  pausedReason: PauseReason | null;
  pausedAt: string | null;
  /** Backing off: the next try (ISO). */
  retryAt: string | null;
  /**
   * Since when sending has been stuck (paused, OpenEMR unreachable, not signed in), ISO; null
   * while it works or is off. Optional: an older server leaves it out. The card shows
   * "Waiting for OpenEMR for 2 h".
   */
  stuckSince?: string | null;
  /** Rows per state. */
  counts: Record<OutboxState, number>;
  /** Patients sent automatically or by hand in the last 24 hours. */
  sentLast24h: number;
  /** First change of the oldest waiting row (ISO). */
  oldestWaitingSince: string | null;
  /** The next waiting row's due time (ISO). */
  nextDueAt: string | null;
  /** The telegram-bots container's last tick; `tickerSilent` after TICKER_SILENT_MS. */
  tickerSeenAt: string | null;
  tickerSilent: boolean;
  lastTickAt: string | null;
  /** Q113, for the card's wording ("about 15 minutes after the last change"). */
  quietMinutes: number;
  maxWaitMinutes: number;
  /** The Q112 answer for the current "on"; null while the question is open. */
  startChoice: StartChoice | null;
  /** Set while the question is open (on, not answered). */
  startPrompt: StartPrompt | null;
  /** The send job "send now" started; open it from Past runs. */
  startJobId: string | null;
  changedByName: string | null;
  changedAt: string | null;
  // Optional, added for the card's progress bars and timers; an older server leaves them out
  // and the card shows what it did before.
  /** The server's clock when this answer was made (ISO): the card's timers count from it. */
  serverTime?: string;
  /** Patients sent automatically or by hand in the last hour. */
  sentLastHour?: number;
  /** Patients due now and those finished since the oldest of them came due; null when none is due. */
  catchUp?: CatchUp | null;
  /** The "send the existing patients now" run (`startJobId`); null without one. */
  startRun?: StartRun | null;
}

/**
 * Bounded sending work: the patients whose wait is over. `due` are still waiting to go, `done`
 * finished (sent, needs attention, not ready, failed) since `since`, the time the oldest of the
 * due ones came due. Patients whose wait isn't over aren't in it: the queue itself has no end.
 */
export interface CatchUp {
  due: number;
  done: number;
  since: string;
}

/** The Q112 send run, from its job row. Patients found not ready are left out of both numbers. */
export interface StartRun {
  jobId: string;
  status: FhirJobStatus;
  done: number;
  total: number;
  startedAt: string;
  finishedAt: string | null;
  /** Content-free: why it is retrying or stopped ("OpenEMR didn't answer…"). */
  error?: string | null;
}

export interface AutoSendSettingsRequest {
  mode: AutoSendMode;
  /** Required for mode `missions` (at least one). */
  missionIds?: string[];
  /** The server address the admin confirmed; required when turning on or widening the scope. */
  confirmServer?: string;
}

export interface StartChoiceRequest {
  choice: StartChoice;
}

export interface StartChoiceResponse {
  status: AutoSendStatus;
  /** The send job started by `send_existing`; null for `changes_only` or nobody to send. */
  jobId: string | null;
}

export interface RetryRequest {
  /** One patient; omitted = every failed and needs-attention row. */
  patientId?: string;
}

/** One row of a queue list. No patient content beyond the name and record number. */
export interface QueueRow {
  patientId: string;
  recordNumber: string | null;
  name: string;
  state: OutboxState;
  /** Waiting: first change; other states: when the row reached it (ISO). */
  since: string;
  dueAt: string | null;
  lastSentAt: string | null;
  lastSource: SendSource | null;
  /** Content-free reasons (`attentionReasons`, readiness reasons, "came from a file"). */
  reasons: string[];
  attempts: number;
}

export interface QueueListResponse {
  rows: QueueRow[];
  /** Opaque; pass back as `cursor` for the next page. */
  nextCursor: string | null;
}

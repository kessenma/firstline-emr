// apps/web/lib/portal/notices/rules.ts
//
// The pure decisions of the Telegram notices for portal patients (docs/features/patient-portal/
// README.md → Flows → "Doorbell (D9), precisely"). No database, no network, the clock passed in:
// rules.test.ts holds one row per README rule with a fixed clock.
//
// A doorbell that comes due is checked in this order:
//   0. the patient's replies no longer go to the portal, or bot notices can't reach them → skip
//   1. they already read the newest staff message                        → skip (already read)
//   2. a live portal page of theirs was visible within the presence window → wait one recheck
//   3. a doorbell went out after they last opened the portal, less than the reminder time ago
//                                                                        → wait until then
//   4. the daily cap is reached (doorbells sent in the last 24 hours)    → wait for the oldest
//                                                                          to leave the window
//   5. otherwise                                                         → send
//
// Invites and mode-change notices aren't batched or presence-checked: they go out when due,
// unless the patient's situation changed since they were queued (then skipped).

import { PORTAL_TIMINGS, type DoorbellState, type NoticeKind, type PatientChannel } from "@firstline/shared/patient-portal";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const GATHER_MS = PORTAL_TIMINGS.doorbellGatherMin * MIN;
export const PRESENCE_WINDOW_MS = PORTAL_TIMINGS.presenceWindowMin * MIN;
export const RECHECK_MS = PORTAL_TIMINGS.doorbellRecheckMin * MIN;
export const REMIND_AFTER_MS = PORTAL_TIMINGS.doorbellRemindAfterHours * HOUR;
export const MAX_PER_DAY = PORTAL_TIMINGS.doorbellMaxPerDay;
export const DAY_MS = DAY;

/** Attempts before a notice that keeps failing (429, 5xx, network) is given up. */
export const MAX_ATTEMPTS = 5;
/** How long a claimed notice is held while the tick sends it (a crashed tick frees it after). */
export const CLAIM_LEASE_MS = 2 * MIN;
/** The tick's answer while nothing uses the portal: ask again in 5 minutes. */
export const OFF_NEXT_IN_MS = 300_000;
/** Sent and skipped notices are deleted this long after they were made. */
export const KEEP_NOTICES_DAYS = 30;

export type SkipReason =
  | "read"
  | "left_portal"
  | "blocked"
  | "no_chat"
  | "back_in_portal"
  | "not_in_portal"
  | "merged";

export type WaitReason = "visible" | "remind_window" | "daily_cap";

export type NoticeDecision =
  | { kind: "send" }
  | { kind: "wait"; until: Date; why: WaitReason }
  | { kind: "skip"; why: SkipReason };

/** What the tick knows about the patient of a due notice. */
export interface NoticeFacts {
  /** The patient's current chat; null when they have none any more. */
  chatId: string | null;
  /** Where staff replies go now (decideChannel). */
  channel: PatientChannel;
  /** May they use the portal (portal, or a "Patient chooses" mission)? */
  mayUsePortal: boolean;
  doorbellState: DoorbellState;
  /** Newest staff message stored for the portal (portal_message_meta `staff_portal`). */
  newestStaffMessageAt: Date | null;
  /** How far the patient has read in the portal (portal_patient_state.read_through). */
  readThrough: Date | null;
  /** The newest `last_visible_at` of the patient's live portal sessions. */
  lastVisibleAt: Date | null;
  /** Any signed-in portal request (portal_patient_state.last_opened_at). */
  lastOpenedAt: Date | null;
  /** The last doorbell sent (portal_patient_state.last_doorbell_at). */
  lastDoorbellAt: Date | null;
  /** When the doorbells of the last 24 hours went out, any order. */
  sentLast24h: Date[];
}

const ms = (d: Date | null) => (d ? d.getTime() : null);

/** Steps 0-5 above, for a doorbell. */
export function decideDoorbell(f: NoticeFacts, now: Date): NoticeDecision {
  const t = now.getTime();
  if (!f.chatId) return { kind: "skip", why: "no_chat" };
  if (f.channel !== "portal") return { kind: "skip", why: "left_portal" };
  if (f.doorbellState === "blocked") return { kind: "skip", why: "blocked" };

  // 1. Read already: the read marker reaches the newest staff message.
  const newest = ms(f.newestStaffMessageAt);
  const read = ms(f.readThrough);
  if (newest !== null && read !== null && read >= newest) return { kind: "skip", why: "read" };

  // 2. The portal is open and visible: keep waiting, look again in a minute.
  const visible = ms(f.lastVisibleAt);
  if (visible !== null && t - visible <= PRESENCE_WINDOW_MS) {
    return { kind: "wait", until: new Date(t + RECHECK_MS), why: "visible" };
  }

  // 3. Rung already, and the patient hasn't opened the portal since: one reminder after 6 h.
  const rung = ms(f.lastDoorbellAt);
  const opened = ms(f.lastOpenedAt);
  if (rung !== null && (opened === null || rung > opened) && t - rung < REMIND_AFTER_MS) {
    return { kind: "wait", until: new Date(rung + REMIND_AFTER_MS), why: "remind_window" };
  }

  // 4. At most four a day.
  const today = f.sentLast24h.map((d) => d.getTime()).filter((s) => t - s < DAY);
  if (today.length >= MAX_PER_DAY) {
    return { kind: "wait", until: new Date(Math.min(...today) + DAY), why: "daily_cap" };
  }

  return { kind: "send" };
}

/** An invite goes to patients who may use the portal, and whose chat bot notices reach. */
export function decideInvite(f: NoticeFacts): NoticeDecision {
  if (!f.chatId) return { kind: "skip", why: "no_chat" };
  if (!f.mayUsePortal) return { kind: "skip", why: "not_in_portal" };
  if (f.doorbellState === "blocked") return { kind: "skip", why: "blocked" };
  return { kind: "send" };
}

/** "Telegram again": only while the patient's replies really go to Telegram. */
export function decideModeChanged(f: NoticeFacts): NoticeDecision {
  if (!f.chatId) return { kind: "skip", why: "no_chat" };
  if (f.channel === "portal") return { kind: "skip", why: "back_in_portal" };
  if (f.doorbellState === "blocked") return { kind: "skip", why: "blocked" };
  return { kind: "send" };
}

export function decideNotice(kind: NoticeKind, f: NoticeFacts, now: Date): NoticeDecision {
  switch (kind) {
    case "doorbell":
      return decideDoorbell(f, now);
    case "invite":
      return decideInvite(f);
    case "mode_changed":
      return decideModeChanged(f);
  }
}

// ── After a send ───────────────────────────────────────────────────────────────────────────

/** What the Bot API answered, as the sender reads it (lib/portal/bot/doorbell.ts). */
export type SendResult =
  | { ok: true; messageId: number | null }
  | { ok: false; status: number | null; retryAfterSec: number | null; code: string };

export type AfterSend =
  | { status: "sent"; messageId: number | null }
  | { status: "failed"; code: string; blocked: boolean }
  | { status: "pending"; dueAt: Date; code: string };

/** The wait before attempt n+1 after n failed attempts (n ≥ 1): 30 s, 1, 2, 4 min … capped at 15. */
export function backoffMs(attempts: number): number {
  const n = Math.max(1, attempts);
  return Math.min(15 * MIN, 30_000 * 2 ** (n - 1));
}

/**
 * The notice's next state after a send. `attempts` counts this one.
 *
 *   ok                    → sent
 *   403 (bot blocked)     → failed, the patient's notices are marked blocked
 *   429                   → again after Telegram's `retry_after` (or the backoff)
 *   5xx, network, timeout → again after the backoff, failed after MAX_ATTEMPTS
 *   other 4xx             → failed (chat not found, bad request: trying again won't help)
 *   no bot token          → again in 5 minutes, not counted as a failure of this notice
 */
export function afterSend(result: SendResult, attempts: number, now: Date): AfterSend {
  if (result.ok) return { status: "sent", messageId: result.messageId };
  const t = now.getTime();
  if (result.code === "not_configured") return { status: "pending", dueAt: new Date(t + 5 * MIN), code: result.code };
  if (result.status === 403) return { status: "failed", code: "blocked", blocked: true };
  const retryable = result.status === null || result.status === 429 || result.status >= 500;
  if (!retryable) return { status: "failed", code: result.code, blocked: false };
  if (attempts >= MAX_ATTEMPTS) return { status: "failed", code: result.code, blocked: false };
  const wait =
    result.status === 429 && result.retryAfterSec !== null && result.retryAfterSec > 0
      ? result.retryAfterSec * 1000
      : backoffMs(attempts);
  return { status: "pending", dueAt: new Date(t + wait), code: result.code };
}

/**
 * When the knocker should come back while the portal is on: at the earliest due notice, but at
 * least every tick interval (a staff message queued meanwhile is due two minutes later, and the
 * Go side would otherwise wait up to its five-minute clamp).
 */
export function nextInMs(earliestDue: Date | null, now: Date): number {
  const every = PORTAL_TIMINGS.tickEveryMs;
  if (!earliestDue) return every;
  return Math.max(0, Math.min(every, earliestDue.getTime() - now.getTime()));
}

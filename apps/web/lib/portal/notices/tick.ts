// apps/web/lib/portal/notices/tick.ts
//
// One tick of the portal notices (POST /api/portal-bot/tick; README → D21 "Go knocks, web
// works"). The notifications server knocks about every 15 s; the web picks the due notices and
// sends them through lib/portal/bot/doorbell.ts (callTelegramBotApi, with its demo guard).
//
//   1. Clean up now and then: sign-in leftovers (sweepPortalSignIn) and notices older than 30
//      days that are done (sent, skipped, failed). At most every 10 minutes per process.
//   2. Nothing uses the portal (no mission in portal or chooser mode, the organization default
//      is Telegram, nothing waiting) → {state: "off", nextInMs: 300000}.
//   3. Claim up to PORTAL_TIMINGS.tickMaxNotices due notices (FOR UPDATE SKIP LOCKED), decide
//      each (rules.ts), send the ones that should go, store what became of each.
//   4. Answer the counts and when to knock again (the earliest due notice, at most 15 s).
//
// Works within 8 s: sends stop after SEND_BUDGET_MS and the rest go back to waiting, due now.
// The answer and the logs carry counts only.

import { PORTAL_TIMINGS, type BotTickAnswer } from "@firstline/shared/patient-portal";
import { getPool } from "@/db/connection";
import { errorSummary } from "@/lib/errorSummary";
import { getOrgDisplayName } from "@/lib/org/profile";
import { sendNotice } from "@/lib/portal/bot/doorbell";
import { sweepPortalSignIn } from "@/lib/portal/session/sweep";
import { loadNoticeTextSettings, type NoticeTextSettings } from "./noticeTexts";
import {
  afterSend,
  backoffMs,
  decideNotice,
  KEEP_NOTICES_DAYS,
  nextInMs,
  OFF_NEXT_IN_MS,
  type SendResult,
} from "./rules";
import { noticeStore, type NoticeOutcome, type NoticeStore } from "./store";
import { effectiveNoticeSetting, noticeMessage, type NoticeMessage } from "./texts";

/** Sends stop after this long; the tick answers well within 8 s. */
export const SEND_BUDGET_MS = 6_000;
const SWEEP_EVERY_MS = 10 * 60_000;

export interface TickDeps {
  store: NoticeStore;
  now: () => Date;
  textSettings: () => Promise<NoticeTextSettings>;
  clinic: () => Promise<string>;
  send: (chatId: string, notice: NoticeMessage) => Promise<SendResult>;
  /** The cleanup of step 1; called when due. */
  sweep: () => Promise<void>;
}

let lastSweepAt: number | null = null;

/** Deletes finished notices older than KEEP_NOTICES_DAYS. */
export async function sweepOldNotices(): Promise<number> {
  const result = await getPool().query(
    `delete from portal_notices
      where status in ('sent', 'skipped', 'failed')
        and created_at < now() - make_interval(days => $1)`,
    [KEEP_NOTICES_DAYS],
  );
  return result.rowCount ?? 0;
}

const defaultDeps = (): TickDeps => ({
  store: noticeStore(),
  now: () => new Date(),
  textSettings: loadNoticeTextSettings,
  clinic: getOrgDisplayName,
  send: sendNotice,
  sweep: async () => {
    await sweepPortalSignIn();
    await sweepOldNotices();
  },
});

async function maybeSweep(deps: TickDeps, now: Date) {
  if (lastSweepAt !== null && now.getTime() - lastSweepAt < SWEEP_EVERY_MS) return;
  lastSweepAt = now.getTime();
  try {
    await deps.sweep();
  } catch (error) {
    console.error("[portal][tick] Cleanup failed:", errorSummary(error));
  }
}

/** Tests: run the cleanup again on the next tick. */
export function resetSweepClock() {
  lastSweepAt = null;
}

/** What to store for a send's result. `attempts` counts this send. */
function outcomeOfSend(result: SendResult, attempts: number, now: Date): NoticeOutcome {
  const next = afterSend(result, attempts, now);
  const attempted = result.ok || result.code !== "not_configured";
  if (next.status === "sent") return { status: "sent", messageId: next.messageId };
  if (next.status === "failed") return { status: "failed", code: next.code, blocked: next.blocked, attempted };
  return { status: "pending", dueAt: next.dueAt, code: next.code, attempted };
}

export async function runPortalTick(overrides: Partial<TickDeps> = {}): Promise<BotTickAnswer> {
  const deps = { ...defaultDeps(), ...overrides };
  const started = deps.now();
  await maybeSweep(deps, started);

  if (!(await deps.store.portalInUse())) {
    return { state: "off", sent: 0, waiting: 0, nextInMs: OFF_NEXT_IN_MS };
  }

  const claimed = await deps.store.claimDue(started, PORTAL_TIMINGS.tickMaxNotices);
  let sent = 0;
  if (claimed.length > 0) {
    let settings: NoticeTextSettings | null = null;
    let clinic: string | null = null;
    for (const notice of claimed) {
      const now = deps.now();
      if (now.getTime() - started.getTime() > SEND_BUDGET_MS) {
        // Out of time: back to waiting, due now, for the next tick.
        await deps.store.finish(notice, { status: "pending", dueAt: now, code: null, attempted: false }, now);
        continue;
      }
      try {
        const decision = decideNotice(notice.kind, notice.facts, now);
        if (decision.kind === "skip") {
          await deps.store.finish(notice, { status: "skipped", code: decision.why }, now);
          continue;
        }
        if (decision.kind === "wait") {
          await deps.store.finish(notice, { status: "pending", dueAt: decision.until, code: null, attempted: false }, now);
          continue;
        }
        settings ??= await deps.textSettings();
        clinic ??= await deps.clinic();
        const message = noticeMessage({
          kind: notice.kind,
          language: notice.language,
          clinic,
          mode: notice.mode,
          setting: effectiveNoticeSetting(settings.org, notice.missionId ? settings.missions.get(notice.missionId) ?? null : null),
        });
        const result = await deps.send(notice.facts.chatId!, message);
        const outcome = outcomeOfSend(result, notice.attempts + 1, deps.now());
        await deps.store.finish(notice, outcome, deps.now());
        if (outcome.status === "sent") sent += 1;
      } catch (error) {
        console.error("[portal][tick] A notice could not be handled:", errorSummary(error));
        await deps.store
          .finish(notice, { status: "pending", dueAt: new Date(now.getTime() + backoffMs(notice.attempts + 1)), code: "error", attempted: true }, now)
          .catch(() => {});
      }
    }
  }

  const stats = await deps.store.waitingStats();
  return { state: "on", sent, waiting: stats.waiting, nextInMs: nextInMs(stats.earliestDue, deps.now()) };
}

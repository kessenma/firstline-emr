// lib/cli/notices.ts
// Admin notices for the command line (OpenEMR plan, Phase 8 → CD15, CD16), sent the way Phase 6's
// "stuck" notice is (CF16): `notificationService.sendToAdmins`, `system_notification`,
// a link to `/admin` (catalog kinds admin.cli_key_expiry, admin.fhir_handover), `sourceId` = the key or the job. Each goes out once, claimed with a
// conditional update (`cli_keys.expiry_notice_stage`, `fhir_jobs.admin_notice_at`). The text names
// the key and a date or counts only: no patient content.
//
//   Expiry (CD15): 7 days, 3 days, 24 hours before and at expiry; only the newest step when several
//   passed at once; none for revoked or unpaired keys. Checked after telegram-bots ticks (at
//   most once a day per process), on each token request (that key) and when the keys panel loads.
//   Hand-over (CD16): an import or pull waiting on possible duplicates, handed to the admins by an
//   unattended CLI run or by a web admin ("Leave for another admin", who doesn't get it); one
//   notice per job, dismissed for every admin once an admin confirms or cancels the job.

import { noticeLink } from "@firstline/shared/notifications";
import { and, eq, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { cliKeys, fhirJobs, type FhirJob } from "@/db/schema/dataExchange";
import { expiryNoticeDue, type ExpiryStage } from "@firstline/shared/cli";
import type { db as appDb } from "@/db";
import { keyDate } from "./keys/code";

export type NoticeDb = Pick<typeof appDb, "select" | "update">;

export interface AdminNotice {
  /** The catalog kind (@firstline/shared/notifications). */
  kind: "admin.cli_key_expiry" | "admin.fhir_handover";
  title: string;
  message: string;
  sourceId: string;
  /** Admins who don't get it (the web admin who handed a run over). */
  excludeUserIds?: string[];
}

/** Sends to every admin, and dismisses a source's notices for every admin (tests pass fakes). */
export interface Notifier {
  send(notice: AdminNotice): Promise<void>;
  dismiss(sourceId: string, subjects?: readonly string[]): Promise<void>;
}

export const defaultNotifier: Notifier = {
  async send(notice) {
    const { notificationService } = await import("@/lib/NotificationService");
    await notificationService.sendToAdmins({
      type: "system_notification",
      title: notice.title,
      subject: notice.title,
      message: notice.message,
      redirectTo: noticeLink(notice.kind),
      sourceId: notice.sourceId,
      ...(notice.excludeUserIds?.length ? { excludeUserIds: notice.excludeUserIds } : {}),
    });
  },
  async dismiss(sourceId, subjects) {
    const { dismissNotificationsBySource } = await import("@/lib/notification-helpers");
    await dismissNotificationsBySource(sourceId, subjects ? { subjects } : {});
  },
};

// ── Key expiry (CD15) ──

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const EXPIRY_TITLES = {
  soon: "Command-line key expires soon",
  expired: "Command-line key expired",
} as const;

export function expiryNotice(key: { id: string; name: string; expiresAt: Date }, stage: Exclude<ExpiryStage, 0>): AdminNotice {
  const date = keyDate(key.expiresAt);
  if (stage === 4) {
    return {
      kind: "admin.cli_key_expiry",
      title: EXPIRY_TITLES.expired,
      message: `Command-line key "${key.name}" expired on ${date}. Make a new key in Data exchange if it is still needed.`,
      sourceId: key.id,
    };
  }
  const when = stage === 3 ? "within 24 hours" : stage === 2 ? "in 3 days" : "in 7 days";
  return {
    kind: "admin.cli_key_expiry",
    title: EXPIRY_TITLES.soon,
    message: `Command-line key "${key.name}" expires ${when}, on ${date}. Make a new key in Data exchange and run firstline login again on that machine.`,
    sourceId: key.id,
  };
}

/**
 * Sends the expiry notices that are due now (all keys, or one key), each once. Returns the
 * notices sent. A notice that can't be sent keeps its claim: the step isn't retried (as Phase 6).
 */
export async function checkExpiryNotices(
  db: NoticeDb,
  opts: { now: Date; notifier?: Notifier; keyId?: string },
): Promise<Array<{ keyId: string; stage: number }>> {
  const notifier = opts.notifier ?? defaultNotifier;
  const horizon = new Date(opts.now.getTime() + WEEK_MS);
  const rows = await db
    .select({ id: cliKeys.id, name: cliKeys.name, expiresAt: cliKeys.expiresAt, stage: cliKeys.expiryNoticeStage })
    .from(cliKeys)
    .where(
      and(
        isNull(cliKeys.revokedAt),
        isNotNull(cliKeys.publicJwk),
        lte(cliKeys.expiresAt, horizon),
        lt(cliKeys.expiryNoticeStage, 4),
        opts.keyId ? eq(cliKeys.id, opts.keyId) : undefined,
      ),
    )
    .limit(200);
  const sent: Array<{ keyId: string; stage: number }> = [];
  for (const row of rows) {
    const due = expiryNoticeDue(row.expiresAt, row.stage, opts.now);
    if (!due) continue;
    const [claimed] = await db
      .update(cliKeys)
      .set({ expiryNoticeStage: due })
      .where(and(eq(cliKeys.id, row.id), lt(cliKeys.expiryNoticeStage, due), isNull(cliKeys.revokedAt)))
      .returning({ id: cliKeys.id });
    if (!claimed) continue;
    try {
      await notifier.send(expiryNotice(row, due));
      sent.push({ keyId: row.id, stage: due });
    } catch (err) {
      console.error(`[cli-keys] expiry notice failed: ${(err as Error)?.name ?? "Error"}`);
    }
  }
  return sent;
}

/** How often the tick hook runs the full check (Kyle, 2026-12-15: "daily is enough"). */
export const TICK_EXPIRY_CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
let lastTickCheckAt = 0;

/**
 * After a telegram-bots tick: the full check, at most once a day per process. Token
 * requests and the keys panel still check (and claim stages) every time.
 */
export async function maybeCheckExpiryAfterTick(now = new Date(), run?: () => Promise<unknown>): Promise<boolean> {
  if (lastTickCheckAt && now.getTime() - lastTickCheckAt < TICK_EXPIRY_CHECK_EVERY_MS) return false;
  lastTickCheckAt = now.getTime();
  try {
    if (run) await run();
    else {
      const { db } = await import("@/db");
      await checkExpiryNotices(db, { now });
    }
  } catch (err) {
    console.error(`[cli-keys] expiry check failed: ${(err as Error)?.name ?? "Error"}`);
  }
  return true;
}

/** Tests only. */
export function resetTickExpiryCheck(): void {
  lastTickCheckAt = 0;
}

// ── Hand-over (CD16) ──

export const HAND_OVER_TITLES = {
  import_file: "Import waiting for an admin",
  pull: "Pull waiting for an admin",
} as const;

export function possibleDuplicateCount(job: Pick<FhirJob, "report">): number {
  const report = job.report as { possibleDuplicates?: unknown[] } | null;
  return Array.isArray(report?.possibleDuplicates) ? report.possibleDuplicates.length : 0;
}

/**
 * Who handed the run over: a command-line key (its name), or a web admin who pressed "Leave for
 * another admin" (their name; they don't get the notice themselves; Kyle, 2026-12-15).
 */
export type HandOverBy = { keyName: string | null } | { admin: { userId: string; name: string | null } };

export function handOverNotice(job: Pick<FhirJob, "id" | "kind" | "report">, by: HandOverBy | string | null): AdminNotice {
  const who: HandOverBy = by === null || typeof by === "string" ? { keyName: by } : by;
  const n = possibleDuplicateCount(job);
  const decide =
    n > 0 ? `${n} possible duplicate${n === 1 ? "" : "s"} to decide in Data exchange` : "its preview is ready to review in Data exchange";
  const title = job.kind === "pull" ? HAND_OVER_TITLES.pull : HAND_OVER_TITLES.import_file;
  if ("admin" in who) {
    const what = job.kind === "pull" ? "A pull from OpenEMR" : "An import";
    return {
      kind: "admin.fhir_handover",
      title,
      message: `${what} is waiting: ${decide}. ${who.admin.name?.trim() || "An admin"} left it for another admin.`,
      sourceId: job.id,
      excludeUserIds: [who.admin.userId],
    };
  }
  const from = `from the command line${who.keyName ? ` (${who.keyName})` : ""}`;
  const what = job.kind === "pull" ? `A pull from OpenEMR ${from}` : `An import ${from}`;
  return { kind: "admin.fhir_handover", title, message: `${what} is waiting: ${decide}.`, sourceId: job.id };
}

/**
 * Claims the job's one hand-over notice and sends it. False when it had already gone out (or the
 * job is no longer waiting for confirmation).
 */
export async function handOverJob(
  db: NoticeDb,
  job: Pick<FhirJob, "id" | "kind" | "report">,
  by: HandOverBy | string | null,
  opts: { now: Date; notifier?: Notifier },
): Promise<boolean> {
  const [claimed] = await db
    .update(fhirJobs)
    .set({ adminNoticeAt: opts.now })
    .where(and(eq(fhirJobs.id, job.id), isNull(fhirJobs.adminNoticeAt), eq(fhirJobs.status, "awaiting_confirmation")))
    .returning({ id: fhirJobs.id });
  if (!claimed) return false;
  try {
    await (opts.notifier ?? defaultNotifier).send(handOverNotice(job, by));
  } catch (err) {
    console.error(`[cli-keys] hand-over notice failed: ${(err as Error)?.name ?? "Error"}`);
  }
  return true;
}

/** After an admin confirmed or cancelled a handed-over job: its notice goes for every admin. */
export async function dismissHandOver(job: Pick<FhirJob, "id" | "adminNoticeAt">, notifier: Notifier = defaultNotifier): Promise<void> {
  if (!job.adminNoticeAt) return;
  try {
    await notifier.dismiss(job.id, Object.values(HAND_OVER_TITLES));
  } catch (err) {
    console.error(`[cli-keys] dismissing a hand-over notice failed: ${(err as Error)?.name ?? "Error"}`);
  }
}

/** A revoked key's expiry notices go for every admin. */
export async function dismissKeyNotices(keyId: string, notifier: Notifier = defaultNotifier): Promise<void> {
  try {
    await notifier.dismiss(keyId, Object.values(EXPIRY_TITLES));
  } catch (err) {
    console.error(`[cli-keys] dismissing key notices failed: ${(err as Error)?.name ?? "Error"}`);
  }
}

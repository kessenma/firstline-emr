// apps/web/lib/notices/send.ts
// The database half of `firstline notices send` (notification-taps plan, D9): which test
// accounts `--to` names, the records of their own a sample may point at, and the sending
// itself, through the server's real send path. A notice with a row goes through
// NotificationService.send like every sender's (row, unread count, push and staff bot, each by
// the person's own settings); the one kind with no row (a patient's Telegram message) goes
// through lib/delivery like its sender. Every message starts with "Test: ".

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { isClinician } from "@firstline/shared/user";
import { isTestAccountEmail, isTestAccountLabel } from "@firstline/shared/test-accounts";
import { NOTICE_TEST_PREFIX, noticeKind, type NoticeKindId, type NoticesSentView } from "@firstline/shared/notifications";
import type { db as appDb } from "@/db";
import type { NotificationCategory, SendNotificationOptions } from "@/lib/NotificationService";
import type { DeliverExternalOptions } from "@/lib/delivery";
import type { NoticeTarget, PlannedNotice } from "./plan";

export type NoticesDb = Pick<typeof appDb, "execute">;

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

export type ResolveOutcome =
  | { ok: true; to: string; targets: NoticeTarget[] }
  | { ok: false; status: 400 | 404 | 409; error: string };

export const TO_SHAPE_ERROR = "--to is a test account's e-mail address or the label of a set of test accounts.";

/**
 * The accounts `to` names: one test account by its address, or every account of a set by its
 * label. Never an account that isn't a test account, and never one whose time has run out.
 */
export async function resolveTargets(database: NoticesDb, to: string, now: Date): Promise<ResolveOutcome> {
  const text = to.trim();
  const byEmail = text.includes("@");
  if (byEmail && !isTestAccountEmail(text)) {
    return { ok: false, status: 404, error: `${text} is not a test account. Test notices go to test accounts only.` };
  }
  if (!byEmail && !isTestAccountLabel(text)) return { ok: false, status: 400, error: TO_SHAPE_ERROR };
  const rows = rowsOf<{ id: string; email: string; account_type: string | null; admin: boolean; label: string; expires_at: Date | string | null }>(
    await database.execute(sql`
      SELECT u.id, u.email, u.account_type, (a.id IS NOT NULL) AS admin, t.label, t.expires_at
        FROM test_accounts t
        JOIN users u ON u.id = t.user_id
        LEFT JOIN admins a ON a.user_id = u.id
       WHERE ${byEmail ? sql`lower(u.email) = lower(${text})` : sql`t.label = ${text}`}
       ORDER BY u.email`),
  );
  if (!rows.length) {
    return {
      ok: false,
      status: 404,
      error: byEmail
        ? `${text} is not a test account on this server. Test notices go to test accounts only.`
        : `No set of test accounts on this server is labelled "${text}".`,
    };
  }
  const live = rows.filter((r) => r.expires_at === null || new Date(r.expires_at).getTime() > now.getTime());
  if (!live.length) {
    return {
      ok: false,
      status: 409,
      error: byEmail
        ? `The time of ${text} has run out: it can't sign in to read a notice. Make a new set.`
        : `The time of the set "${text}" has run out: its accounts can't sign in to read a notice. Make a new set.`,
    };
  }
  const targets: NoticeTarget[] = [];
  for (const r of live) {
    targets.push({
      userId: r.id,
      email: r.email,
      kind: isClinician(r.account_type) ? "clinician" : "triage",
      admin: r.admin === true,
      refs: await ownRecords(database, r.id, r.label, r.email),
    });
  }
  return { ok: true, to: text, targets };
}

/**
 * The records a sample may point at: a made-up patient of the set (one on the account's own
 * care team first), the set's made-up mission, and the newest staff chat the account is in.
 */
async function ownRecords(database: NoticesDb, userId: string, label: string, email: string): Promise<NoticeTarget["refs"]> {
  const set = sql`(SELECT user_id FROM test_accounts WHERE label = ${label})`;
  const [patient] = rowsOf<{ id: string }>(
    await database.execute(sql`
      SELECT p.id
        FROM patients p
       WHERE p.created_by_id IN ${set}
       ORDER BY EXISTS (SELECT 1 FROM patient_care_team c
                         WHERE c.patient_id = p.id AND c.user_id = ${userId}::uuid AND c.removed_at IS NULL) DESC,
                p.created_at, p.id
       LIMIT 1`),
  );
  const [mission] = rowsOf<{ id: string }>(
    await database.execute(sql`SELECT m.id FROM missions m WHERE m.created_by IN ${set} ORDER BY m.created_at, m.id LIMIT 1`),
  );
  const [thread] = rowsOf<{ id: string }>(
    await database.execute(sql`
      SELECT t.id FROM internal_message_threads t
       WHERE ${userId} = ANY(t.participants) AND t.status = 'active'
       ORDER BY t.last_activity DESC
       LIMIT 1`),
  );
  return { patientId: patient?.id ?? null, missionId: mission?.id ?? null, threadId: thread?.id ?? null, email };
}

/** The push fields a kind's real sender adds beside `type`. */
export function extraPushData(kind: NoticeKindId, missionId: string | null | undefined): Record<string, string> {
  const [area, name] = kind.split(".");
  if (noticeKind(kind).pushDataType === "case_list") return { kind: name, missionId: missionId ?? "org" };
  if (area === "mission" && missionId) return { missionId };
  return {};
}

/** What NotificationService.send is asked for one planned notice (a kind with a row). */
export function rowSendOptions(p: PlannedNotice, callerId: string): SendNotificationOptions {
  const entry = noticeKind(p.kind);
  if (entry.store !== "notifications" || !entry.rowType) throw new Error(`${p.kind} has no row`);
  return {
    type: entry.rowType,
    message: NOTICE_TEST_PREFIX + entry.sample.message,
    recipientIds: [p.target.userId],
    ...(p.patientId ? { patientId: p.patientId } : {}),
    ...(p.link ? { redirectTo: p.link } : {}),
    ...(entry.category ? { category: entry.category as NotificationCategory } : {}),
    sourceId: callerId,
    senderId: callerId,
    // A kind its sender never pushes stays in the app here too.
    external: entry.pushDataType !== null,
    ...(entry.pushDataType ? { pushData: { type: entry.pushDataType, ...extraPushData(p.kind, p.target.refs.missionId) } } : {}),
  };
}

/** What lib/delivery is asked for a planned notice with no row (a patient's Telegram message). */
export function pushOnlyOptions(p: PlannedNotice, callerId: string): DeliverExternalOptions {
  const entry = noticeKind(p.kind);
  return {
    userIds: [p.target.userId],
    title: `${NOTICE_TEST_PREFIX}patient message`,
    body: NOTICE_TEST_PREFIX + entry.sample.message,
    data: { type: entry.pushDataType ?? p.kind, ...(p.patientId ? { patientId: p.patientId } : {}) },
    ...(entry.category ? { category: entry.category as NotificationCategory } : {}),
    kind: entry.pushDataType ?? p.kind,
    dedupeScope: `notices-test:${randomUUID()}`,
    senderId: callerId,
    targetPath: p.link ?? null,
  };
}

export interface Senders {
  send: (options: SendNotificationOptions) => Promise<{ notification: { id?: string } }>;
  deliver: (options: DeliverExternalOptions) => Promise<unknown>;
}

export const realSenders: Senders = {
  send: async (options) => (await import("@/lib/NotificationService")).notificationService.send(options),
  deliver: async (options) => (await import("@/lib/delivery")).deliverExternal(options),
};

/** Sends one planned notice through the real path; answers what the command reports. */
export async function sendPlanned(p: PlannedNotice, callerId: string, senders: Senders = realSenders): Promise<NoticesSentView> {
  const entry = noticeKind(p.kind);
  let notificationId: string | null = null;
  if (entry.store === "notifications") {
    const result = await senders.send(rowSendOptions(p, callerId));
    notificationId = result.notification?.id ?? null;
  } else {
    await senders.deliver(pushOnlyOptions(p, callerId));
  }
  return {
    kind: p.kind,
    email: p.target.email,
    notificationId,
    redirectTo: p.link ?? null,
    ...(p.outsideRole ? { outsideRole: true as const } : {}),
  };
}

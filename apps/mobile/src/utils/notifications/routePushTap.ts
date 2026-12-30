// apps/mobile/src/utils/notifications/routePushTap.ts
//
// What happens when a tapped notification is opened (docs/features/notification-taps/plan.md,
// D4 and the Phase 3 edge cases):
// 1. A push for another server than the one signed in opens the app and nothing else. Push
//    data names its server only when it carries `server` (the server sends none today; the
//    rule is ready for when it does).
// 2. With a `notificationId`: the notice is loaded (GET /api/notifications/item/<id>, own rows
//    only), marked read, and routed like a tap in the Notifications list (targetFor, then
//    openTarget). The push's case-list fields (kind, missionId, day) fill what the row lacks.
// 3. No id (push-only kinds: patient_message; the app's own alerts), an announcement, or
//    the load failed (offline, deleted, 404): routed from the push data strings.
// Opening it (openNotice) closes an open notice sheet first when the answer isn't a sheet; a
// sheet answer takes the open sheet's place (PushNotificationService.openNotice).
//
// Pure: everything outside comes in as deps, so tests can record the calls.

import type { NoticeInput } from './target';
import { noticeInputFromData } from './target';
import { presentString } from './linkParse';
import type { PushTap } from './pushTapQueue';

/** A notice as GET /api/notifications/item/<id> answers (the list's item shape). */
export interface LoadedNotice extends NoticeInput {
  _id?: string;
  read?: boolean;
  createdAt?: string;
}

export type LoadNoticeResult = { ok: true; notice: LoadedNotice } | { ok: false; status: number };

export interface RoutePushTapDeps {
  loadNotice: (notificationId: string) => Promise<LoadNoticeResult>;
  markRead: (notificationId: string) => Promise<unknown>;
  /** targetFor + openTarget with the signed-in person's context. */
  openNotice: (input: LoadedNotice) => void;
  /** The signed-in server's address. */
  currentServer: () => string | null;
  isSameServer: (pushServer: string, current: string) => boolean;
}

export type RouteOutcome = 'row' | 'push-data' | 'other-server';

/** The fields of a loaded row the router reads ('' and non-strings count as absent). */
const ROW_KEYS = ['type', 'redirectTo', 'patientId', 'sourceId', 'category', 'notificationId', 'message', 'actionUrl'] as const;

/** The loaded row over the push data: the row decides; the push fills what the row lacks. */
export function mergeRowAndPush(row: LoadedNotice, push: NoticeInput): LoadedNotice {
  const merged: LoadedNotice = { ...push };
  for (const key of ROW_KEYS) {
    const value = presentString(row[key]);
    if (value !== undefined) merged[key] = value;
  }
  // A row with no link must not take the push's link (the push repeats the row's, as "").
  if (!presentString(row.redirectTo)) delete merged.redirectTo;
  if (row._id) merged._id = row._id;
  if (row.createdAt) merged.createdAt = row.createdAt;
  if (typeof row.read === 'boolean') merged.read = row.read;
  if (row.isAdminNotification !== undefined && row.isAdminNotification !== null) {
    merged.isAdminNotification = row.isAdminNotification;
  }
  return merged;
}

export async function routePushTap(tap: PushTap, deps: RoutePushTapDeps): Promise<RouteOutcome> {
  const pushServer = presentString(tap.data.server);
  const current = deps.currentServer();
  if (pushServer && current && !deps.isSameServer(pushServer, current)) return 'other-server';

  const fromPush: LoadedNotice = noticeInputFromData(tap.data);
  // The alert's text, for a sheet that shows the message (the push's own `message` wins).
  if (!fromPush.message && presentString(tap.body)) fromPush.message = presentString(tap.body);

  // An announcement's notificationId is its admin_notifications row, which the item route
  // doesn't read (it answers notifications rows only): its push routes from the data.
  const id = fromPush.type === 'admin_notification' ? undefined : presentString(tap.data.notificationId);
  if (id) {
    let loaded: LoadNoticeResult;
    try {
      loaded = await deps.loadNotice(id);
    } catch {
      loaded = { ok: false, status: 0 };
    }
    if (loaded.ok) {
      void Promise.resolve()
        .then(() => deps.markRead(id))
        .catch(() => {
          // Marking read is a nicety: the list marks it when opened there.
        });
      deps.openNotice(mergeRowAndPush(loaded.notice, fromPush));
      return 'row';
    }
  }

  deps.openNotice(fromPush);
  return 'push-data';
}

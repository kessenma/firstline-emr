// apps/mobile/src/utils/notifications/routePushTap.ts
//
// What happens when a tapped notification is opened (docs/features/notification-taps/plan.md,
// D4 and the Phase 3 edge cases):
// 1. A push for another server than the one signed in opens the app and nothing else. Push
//    data names its server in `server`: the server's public host (host[:port], from
//    apps/web/lib/notifications/pushData.ts), compared by host with isSamePushServer. Pushes
//    without it (older servers, '' when the server doesn't know its address) route as usual.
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
import { originOf } from '../staffBotLinks';

const DEFAULT_PORTS = new Set(['80', '443']);

/**
 * host[:port] of a server named in push data or the signed-in address: lower case, no trailing
 * dot, slash or path, default ports (80, 443) left out. Takes a bare host (what the server
 * sends) or a full http(s) address. Null when it can't be read.
 */
export function pushServerHost(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v) return null;
  const origin = originOf(v);
  if (origin) {
    const host = origin.replace(/^https?:\/\//, '');
    const m = /^(.*?)(?::(\d+))?$/.exec(host);
    return m && m[2] && DEFAULT_PORTS.has(m[2]) ? m[1] : host;
  }
  // Another scheme with an address (ftp://…): not a server. "host:port" falls through.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return null;
  const authority = v.split(/[/?#]/, 1)[0].replace(/^[^@]*@/, '');
  const m = /^(\[[^\]]+\]|[^:[\]]+)(?::(\d*))?$/.exec(authority);
  if (!m) return null;
  const host = m[1].toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  const port = m[2] ? String(Number(m[2])) : '';
  return port && !DEFAULT_PORTS.has(port) ? `${host}:${port}` : host;
}

/** Whether push data's `server` names the signed-in server (by host; unreadable: no). */
export function isSamePushServer(pushServer: string, current: string): boolean {
  const a = pushServerHost(pushServer);
  const b = pushServerHost(current);
  return !!a && !!b && a === b;
}

/**
 * Whether a push should be routed on the signed-in server. A push is held back only when its
 * `server` is the host of ANOTHER server this phone has used (the recent-servers list) and not
 * the signed-in one. A host the phone doesn't know (a server whose public address differs from
 * the address the phone signed in with) still routes: the notice is loaded with the signed-in
 * account, so a wrong guess costs a 404 and the push-data fallback, not a dead tap.
 */
export function pushIsForThisServer(
  pushServer: string,
  current: string,
  knownServers: readonly string[],
): boolean {
  if (isSamePushServer(pushServer, current)) return true;
  const push = pushServerHost(pushServer);
  if (!push) return true;
  const here = pushServerHost(current);
  return !knownServers.some((s) => {
    const host = pushServerHost(s);
    return !!host && host === push && host !== here;
  });
}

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

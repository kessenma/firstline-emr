// apps/mobile/src/services/noticeTaps.ts
//
// Every tap on a notification, from the lock screen, a banner or Notification Center, comes
// here (docs/features/notification-taps/plan.md, D8):
// - server pushes through the native NotificationTaps module (services/NotificationTaps.ts);
// - the app's own alerts (transcription done, My cases draft reminder) through notifee's
//   press events: onForegroundEvent here, onBackgroundEvent registered in index.js.
//
// Listeners are registered once, at app start (installNoticeTaps from App.tsx), never per
// sign-in. A tap waits in one queue (utils/notifications/pushTapQueue.ts) until the main
// navigator is up, i.e. signed in and approved; MainNavigator says so (setNoticeTapsReady).
// The app has no PIN or biometric lock of its own: iOS asks for the phone's code before a
// lock-screen tap opens the app.
//
// While a call screen is up the tap waits too, and opens when the call screen closes: the call
// wins (utils/notifications/callScreen.ts). Opening it: utils/notifications/routePushTap.ts
// (load the notice, mark it read, route like a list tap; from the push data when it can't).

import notifee, { EventType, type Event } from '@notifee/react-native';
import { notificationTaps, type NativeNotificationTap } from './NotificationTaps';
import { createPushTapQueue, type PushTap } from '../utils/notifications/pushTapQueue';
import { pushNotificationService } from './PushNotificationService';
import { fetchNotice, markNoticeRead } from './noticeApi';
import { getBaseUrl, getRecentServers } from '../config';
import { errorForLog } from '../utils/logSafe';
import { pushIsForThisServer, routePushTap } from '../utils/notifications/routePushTap';
import { noticeEvents } from '../utils/notifications/noticeEvents';
import { isCallScreenOpen, onCallScreenChange } from '../utils/notifications/callScreen';

/** Push or notifee data as strings only (numbers and booleans as text, the rest left out). */
export function stringValues(data: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!data || typeof data !== 'object') return out;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value === 'string') out[key] = value;
    else if (typeof value === 'number' || typeof value === 'boolean') out[key] = String(value);
  }
  return out;
}

/** A tap from the native module as a queue entry. */
export function tapFromNative(tap: NativeNotificationTap, now: number): PushTap {
  return {
    id: typeof tap.id === 'string' && tap.id ? `push:${tap.id}` : undefined,
    data: stringValues(tap.data),
    title: typeof tap.title === 'string' ? tap.title : undefined,
    body: typeof tap.body === 'string' ? tap.body : undefined,
    at: typeof tap.at === 'number' && Number.isFinite(tap.at) ? tap.at : now,
    source: 'push',
  };
}

/** A notifee press as a queue entry; null for any other event. */
export function tapFromNotifee(event: Event, now: number): PushTap | null {
  if (event.type !== EventType.PRESS) return null;
  const notification = event.detail?.notification;
  if (!notification) return null;
  return {
    id: notification.id ? `local:${notification.id}` : undefined,
    data: stringValues(notification.data),
    title: notification.title ?? undefined,
    body: notification.body ?? undefined,
    at: now,
    source: 'local',
  };
}

/** Opens a tap's notice. */
async function routeTap(tap: PushTap): Promise<void> {
  try {
    console.log('[NoticeTaps] opening a tap, source:', tap.source, 'type:', tap.data.type ?? 'none');
    const outcome = await routePushTap(tap, {
      loadNotice: fetchNotice,
      markRead: async (id) => {
        if (await markNoticeRead(id)) noticeEvents.emitRead();
      },
      openNotice: (input) => pushNotificationService.openNotice(input),
      currentServer: () => getBaseUrl(),
      isSameServer: (pushServer, current) =>
        pushIsForThisServer(pushServer, current, getRecentServers().map((s) => s.baseUrl)),
    });
    console.log('[NoticeTaps] opened from:', outcome);
  } catch (error) {
    console.error('[NoticeTaps] could not open a tap:', errorForLog(error));
  }
}

export const noticeTapQueue = createPushTapQueue({ route: (tap) => routeTap(tap) });

/** A tap, from any source. */
export function receiveNoticeTap(tap: PushTap | null): void {
  if (!tap) return;
  const result = noticeTapQueue.receive(tap);
  console.log('[NoticeTaps] tap', result, 'source:', tap.source);
}

/** Signed in, approved, navigator up (MainNavigator), or not any more. */
export function setNoticeTapsReady(ready: boolean): void {
  noticeTapQueue.setReady(ready);
}

let installed: (() => void) | null = null;

/**
 * Start listening for taps: native push taps (and the ones that waited for JS, on a cold
 * start) and notifee presses while the app is open. Once per app run; safe to call again.
 */
export function installNoticeTaps(): () => void {
  if (installed) return installed;
  const unsubscribers: Array<() => void> = [];

  noticeTapQueue.setCallOpen(isCallScreenOpen());
  unsubscribers.push(onCallScreenChange((open) => noticeTapQueue.setCallOpen(open)));

  unsubscribers.push(notificationTaps.subscribe((tap) => receiveNoticeTap(tapFromNative(tap, Date.now()))));

  unsubscribers.push(notifee.onForegroundEvent((event) => receiveNoticeTap(tapFromNotifee(event, Date.now()))));

  // A local alert that launched the app (Android; iOS also sends it as a foreground press,
  // and the queue takes it once).
  notifee
    .getInitialNotification()
    .then((initial) => {
      if (!initial?.notification) return;
      receiveNoticeTap(
        tapFromNotifee({ type: EventType.PRESS, detail: { notification: initial.notification } }, Date.now()),
      );
    })
    .catch(() => {});

  installed = () => {
    unsubscribers.forEach((off) => off());
    installed = null;
  };
  return installed;
}

let backgroundInstalled = false;

/**
 * notifee's background handler: index.js calls this at load, as notifee asks (one handler per
 * app). A press while the app was in the background joins the same queue.
 */
export function installNoticeBackgroundHandler(): void {
  if (backgroundInstalled) return;
  backgroundInstalled = true;
  notifee.onBackgroundEvent(async (event) => {
    receiveNoticeTap(tapFromNotifee(event, Date.now()));
  });
}

// apps/mobile/src/services/NotificationTaps.ts
//
// Taps on server pushes, from the native NotificationTaps module (ios/FajrEMR/NotificationTaps.swift;
// docs/features/notification-taps/plan.md, D8). Notifee reports taps only on alerts it drew
// itself; a server push's tap reaches AppDelegate, which hands it to that module.
//
// subscribe(cb): listens for taps from now on, then asks the module for the taps that came
// before JS was listening (a cold start from a tap) and hands those to cb too. The module
// keeps waiting taps until then, so none is lost.
//
// No module (Android, jest): subscribe does nothing.

import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { errorForLog } from '../utils/logSafe';

/** One tap as the module sends it: push data as strings, the alert's text, when. */
export interface NativeNotificationTap {
  /** The notification's request id (the same tap reported twice has the same id). */
  id?: string;
  title?: string;
  body?: string;
  /** Top-level push keys except `aps`, as strings. */
  data?: Record<string, string>;
  action?: string;
  /** When the tap happened, ms since 1970. */
  at?: number;
}

export const NOTIFICATION_TAP_EVENT = 'notificationTap';

interface NotificationTapsModule {
  drain(): Promise<NativeNotificationTap[]>;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
}

interface Subscription {
  remove(): void;
}

interface TapEmitter {
  addListener(event: string, listener: (tap: NativeNotificationTap) => void): Subscription;
}

/** The wrapper over a given module and emitter (tests pass their own). */
export function createNotificationTaps(
  module: NotificationTapsModule | null | undefined,
  makeEmitter: (module: NotificationTapsModule) => TapEmitter,
) {
  return {
    isAvailable(): boolean {
      return !!module;
    },

    /** Taps from now on, then the ones that waited (oldest first). Returns an unsubscribe. */
    subscribe(callback: (tap: NativeNotificationTap) => void): () => void {
      if (!module) return () => {};
      let active = true;
      const deliver = (tap: NativeNotificationTap) => {
        if (!active || !tap || typeof tap !== 'object') return;
        try {
          callback(tap);
        } catch (error) {
          console.warn('[NotificationTaps] tap handler failed:', errorForLog(error));
        }
      };
      const subscription = makeEmitter(module).addListener(NOTIFICATION_TAP_EVENT, deliver);
      module
        .drain()
        .then((taps) => {
          if (Array.isArray(taps)) taps.forEach(deliver);
        })
        .catch((error) => console.warn('[NotificationTaps] drain failed:', errorForLog(error)));
      return () => {
        active = false;
        subscription.remove();
      };
    },
  };
}

const nativeModule: NotificationTapsModule | undefined =
  Platform.OS === 'ios' ? (NativeModules.NotificationTaps as NotificationTapsModule | undefined) : undefined;

export const notificationTaps = createNotificationTaps(
  nativeModule,
  (module) => new NativeEventEmitter(module as never) as unknown as TapEmitter,
);

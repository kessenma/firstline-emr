// apps/mobile/src/utils/notifications/openTarget.ts
//
// Opens what targetFor decided (docs/features/notification-taps, D3, D7). One place for the
// list, the sheets' buttons, push taps and go-links, so they navigate the same way:
// - screens open with `fromNotification: true` (Back returns to the Notifications tab, D7);
//   stack screens with `initial: false`, so the tab's first screen stays under them;
// - sheets open in the Notifications tab's sheet host; from outside the tab (a push, a
//   go-link) the tab opens and the host shows the sheet;
// - web pages open in the browser through the server-link check.
//
// Pure: navigation and the browser come in as functions, so tests can record the calls.

import type { NoticeInput, SheetTarget, Target } from './target';
import { isScreenTarget, isSheetTarget, isWebTarget } from './target';

/** What a sheet shows of the notice besides the target (a push brings only its text). */
export interface NoticeForSheet extends NoticeInput {
  _id?: string;
  createdAt?: string;
}

/** The Notifications tab's params when a sheet should open there (push, go-link). */
export interface NoticeSheetRequest {
  target: SheetTarget;
  notice: NoticeForSheet;
}

export interface OpenTargetDeps {
  navigate: (name: string, params?: object) => void;
  /** Opens a full web address (the server-link check: openServerLinkOrSay). */
  openWeb: (url: string) => void;
  /** The sheet host, when the Notifications tab is the one calling. */
  openSheet?: (target: SheetTarget, notice: NoticeForSheet) => void;
  serverBase?: string | null;
  /** A fresh value per open, so tapping the same notice again opens it again. */
  now?: () => number;
}

/** A web target as a full address: server paths are put on the signed-in server. */
export function webAddress(web: string, serverBase: string | null | undefined): string | null {
  const link = web.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return link;
  const base = (serverBase ?? '').trim().replace(/\/+$/, '');
  if (!base) return null;
  return `${base}${link.startsWith('/') ? link : `/${link}`}`;
}

export function openTarget(target: Target, deps: OpenTargetDeps, notice: NoticeForSheet = {}): void {
  const at = (deps.now ?? Date.now)();

  if (isSheetTarget(target)) {
    if (deps.openSheet) {
      deps.openSheet(target, notice);
    } else {
      const request: NoticeSheetRequest = { target, notice };
      deps.navigate('Notifications', { noticeSheet: request, at });
    }
    return;
  }

  if (isWebTarget(target)) {
    const url = webAddress(target.web, deps.serverBase);
    // No server address (shouldn't happen signed in): the check says it can't be opened.
    deps.openWeb(url ?? target.web);
    return;
  }

  if (isScreenTarget(target)) {
    switch (target.screen) {
      case 'PatientChart':
      case 'MyCases':
      case 'TheatreList':
      case 'AnesthesiaSettings':
      case 'ModuleOff':
        deps.navigate('Dashboard', {
          screen: target.screen,
          params: { ...target.params, fromNotification: true },
          initial: false,
        });
        return;
      case 'Messages':
        deps.navigate('Messages', { ...target.params, fromNotification: true, at });
        return;
      case 'AdminSection':
        deps.navigate('Admin', {
          screen: 'AdminDashboard',
          params: {
            ...(target.params.section ? { initialSection: target.params.section } : {}),
            ...(target.params.email ? { email: target.params.email } : {}),
            fromNotification: true,
            at,
          },
        });
        return;
      case 'Profile':
        // The profile screen is the first screen of the Profile tab's stack; this also leaves a
        // settings screen open on top of it (navigation/ProfileStackNavigator.tsx).
        deps.navigate('Profile', { screen: 'ProfileMain', params: { ...target.params, at } });
        return;
    }
  }

  deps.navigate('Notifications');
}

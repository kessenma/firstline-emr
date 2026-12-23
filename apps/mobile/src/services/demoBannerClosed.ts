// apps/mobile/src/services/demoBannerClosed.ts
//
// The demo banner's close button (components/demo/DemoBanner.tsx): closed stays closed for
// that visitor on this phone, also after a relaunch, and is back for a new visitor.
//
// Kept in MMKV per demo server: the mark of the visitor who closed it (`demoVisitorMark` of the
// signed-in account's made-up address, shared by the visitor's admin and doctor accounts). A new
// visitor (after "Leave the demo", or once an unused copy was cleared on the server) has another
// mark, so the banner shows again. An account without a mark (a seeded one, such as the
// reviewer's) can close it until the app is closed.

import { demoVisitorMark } from '@firstline/shared/demo';
import { storage } from '../utils/storage';

const PREFIX = 'demo_banner_closed:';

function keyFor(baseUrl: string): string {
  return `${PREFIX}${baseUrl.trim().replace(/\/+$/, '').toLowerCase()}`;
}

/** Accounts without a mark that closed it since launch (server + e-mail). */
const closedThisRun = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function runKey(baseUrl: string, email: string | null | undefined): string {
  return `${keyFor(baseUrl)}|${(email ?? '').toLowerCase()}`;
}

/** Is the banner closed for the account signed in on this server? */
export function isDemoBannerClosed(baseUrl: string, email: string | null | undefined): boolean {
  const mark = demoVisitorMark(email);
  if (!mark) return closedThisRun.has(runKey(baseUrl, email));
  try {
    return storage.getString(keyFor(baseUrl)) === mark;
  } catch {
    return closedThisRun.has(runKey(baseUrl, email));
  }
}

/** The close button: kept for this visitor, or until the app is closed for any other account. */
export function closeDemoBanner(baseUrl: string, email: string | null | undefined): void {
  const mark = demoVisitorMark(email);
  closedThisRun.add(runKey(baseUrl, email));
  if (mark) {
    try {
      storage.set(keyFor(baseUrl), mark);
    } catch (error) {
      console.warn('[Demo] Could not keep the closed banner:', error);
    }
  }
  changed();
}

/** The header's demo mark (DemoHeaderMark): shows the banner again for this account. */
export function reopenDemoBanner(baseUrl: string, email: string | null | undefined): void {
  closedThisRun.delete(runKey(baseUrl, email));
  const mark = demoVisitorMark(email);
  if (mark) {
    try {
      if (storage.getString(keyFor(baseUrl)) === mark) storage.remove(keyFor(baseUrl));
    } catch (error) {
      console.warn('[Demo] Could not show the banner again:', error);
    }
  }
  changed();
}

/** "Leave the demo": the next visitor on this phone sees the banner again. */
export function forgetDemoBannerClosed(baseUrl: string): void {
  const prefix = `${keyFor(baseUrl)}|`;
  for (const key of [...closedThisRun]) if (key.startsWith(prefix)) closedThisRun.delete(key);
  try {
    storage.remove(keyFor(baseUrl));
  } catch (error) {
    console.warn('[Demo] Could not forget the closed banner:', error);
  }
  changed();
}

/** For useSyncExternalStore: a number that changes whenever the closed state may have. */
export function demoBannerVersion(): number {
  return version;
}

export function subscribeDemoBanner(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

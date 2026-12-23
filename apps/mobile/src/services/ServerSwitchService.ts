// Docs: https://docs.firstline.care/self-hosting/mobile-app/
// apps/mobile/src/services/ServerSwitchService.ts
//
// Point the app at another organization's server, the same way from every entry point:
// the first-open screen, Settings → Server and firstline://connect links
// (organization sign-in plan, D2 and D3). The confirm card comes first, in the UI.

import { chooseServer } from '../config';
import { orgProfileStore } from './OrgProfileService';
import { clearLocalData, prepareLocalData } from './LocalDataGuard';
import { demoInfoOf } from '../utils/orgProfile';
import type { ServerCheckResult } from '../utils/serverCheck';

export type UsableServer = Extract<ServerCheckResult, { kind: 'firstline' | 'firstline_older' }>;

export interface SwitchOptions {
  /** Signs the current person out. Present when someone is signed in. */
  signOut?: () => Promise<void>;
  /** Manual PowerSync address (Settings → Server). */
  powersyncOverride?: string;
}

/**
 * Deal with the local data (asks about unsent changes), sign out if needed, clear the
 * local database when it belongs to another server, then point the app at `server`.
 * False when the person cancelled; nothing changed then.
 */
export async function switchToServer(
  server: UsableServer,
  options: SwitchOptions = {},
): Promise<boolean> {
  const outcome = await prepareLocalData({
    nextServer: server.baseUrl,
    ownerSignedIn: !!options.signOut,
  });
  if (outcome === 'cancel') return false;

  // Point at the new server before signing out: signing out shows the sign-in form at
  // once, and it must already show (and talk to) the new server.
  chooseServer(server.baseUrl, {
    displayName: server.kind === 'firstline' ? server.profile.displayName : null,
    // An older server has no `services`: forget anything stored, go back to guessing.
    services: server.kind === 'firstline' ? (server.profile.services ?? null) : null,
    powersyncOverride: options.powersyncOverride,
  });
  // A demo server (its profile says so): keep the profile that was just checked, so the
  // app knows it is in a demo from the first screen on, not only after the next fetch.
  if (server.kind === 'firstline' && demoInfoOf(server.profile)) {
    orgProfileStore.adopt(server.baseUrl, server.profile);
  }
  // Show the new organization's name and logo at once (cached), then fetch.
  void orgProfileStore.refresh();

  if (options.signOut) await options.signOut();
  if (outcome === 'clear') await clearLocalData();
  return true;
}

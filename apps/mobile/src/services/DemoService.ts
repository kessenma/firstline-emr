// apps/mobile/src/services/DemoService.ts
//
// Leaving the demo (docs/features/demo-mode-contract.md, section 6): sign out, remove the
// demo's data from the phone and go back to the first screen. Entering needs no service of
// its own: it is the usual server check and switch, then authService.demoSession().

import { forgetServer, getActiveBaseUrl } from '../config';
import { clearDemoMedia } from './demoMedia';
import { clearLocalData } from './LocalDataGuard';
import { letDemoVisitorGo } from './demoVisitor';
import { sessionEvents } from './sessionEvents';

/**
 * Leave the demo server the app points at. `signOut` is the app's one sign-out
 * (useAuth().logout). Never throws: whatever fails, the person ends up signed out on the
 * first screen.
 *
 * A plain sign-out keeps the local database for the same person's next sign-in. That is
 * wrong here, since the demo's patients must not stay on the phone, so the database goes
 * through the same clearing step a switch to another organization uses (LocalDataGuard).
 * Unsent changes are dropped without asking: they are made-up data for a server that
 * resets itself.
 *
 * The visitor's own demo account is let go on the server and its id forgotten here first.
 *
 * Photos and voice notes the visitor tried (kept on this phone, never uploaded) go first:
 * the list is empty at once, and their files are deleted before this returns.
 */
export async function leaveDemo(signOut: () => Promise<void>): Promise<void> {
  const mediaCleared = clearDemoMedia();

  // The visitor's own demo account: the server lets it go and this phone forgets its id, so
  // the next entry starts with a new one (docs/features/demo-per-visitor.md). Waits a few
  // seconds at most; offline, the account goes by itself after a day without use.
  await letDemoVisitorGo(getActiveBaseUrl());

  // Forget the server before signing out: signing out shows the signed-out screens at
  // once, and that must be "Your organization's address", not the demo's sign-in screen.
  forgetServer(getActiveBaseUrl());
  sessionEvents.emitServerForgotten();

  try {
    await signOut();
  } catch (error) {
    console.warn('[Demo] Sign-out while leaving the demo failed:', error);
  }

  // Only once nobody is syncing (sign-out disconnects PowerSync).
  try {
    await clearLocalData();
  } catch (error) {
    console.warn('[Demo] Could not clear the demo data from this phone:', error);
  }

  await mediaCleared;
}

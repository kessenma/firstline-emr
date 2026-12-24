// apps/mobile/src/services/LocalDataGuard.ts
//
// One organization's data on the phone at a time (organization sign-in plan, D3).
// Before a server switch or a sign-in:
//   1. decide (utils/localDataDecision) whether the local database stays or goes;
//   2. if it holds unsent changes, ask: Send now (only while their owner is signed in and
//      online), or Discard after a second confirmation that names the count;
//   3. clear the database (PowerSyncService.clearForNewAccount) and forget its owner.
// The same person signing in again on the same server keeps their data.

import { Alert, type AlertButton } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  clearLocalDataOwner,
  countAccountsOnPhone,
  getActiveBaseUrl,
  getLocalDataOwner,
  getRecentServers,
  recordLocalDataOwner,
} from '../config';
import { powerSyncSchema } from '../db/powerSyncSchema';
import { PowerSyncService } from './powersync/PowerSyncService';
import { removeLeftovers } from './localLeftovers';
import { sessionEvents } from './sessionEvents';
import {
  changesLabel,
  decideLocalData,
  type LocalDataChoice,
  type LocalDataDecision,
} from '../utils/localDataDecision';
import { hostLabel, isSameServer } from '../utils/serverAddress';
import { signOutQuestion, type SignOutChoice, type SignOutQuestion } from '../utils/signOutData';

/** What to do with the local database once the person has decided. */
export type LocalDataOutcome = 'keep' | 'clear' | 'cancel';

export interface LocalDataCheck {
  /** The server about to be used. */
  nextServer: string;
  /** Who is signing in (sign-in checks only). */
  nextUserId?: string | null;
  /** The owner of the local data is signed in right now (switching from Settings or a link). */
  ownerSignedIn: boolean;
}

const SEND_TIMEOUT_MS = 30_000;

async function isOnline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected === true && state.isInternetReachable !== false;
  } catch {
    return true;
  }
}

/** Unsent changes in the local database, signed in or not. */
export function countPendingChanges(): Promise<number> {
  return PowerSyncService.getInstance().countPendingChangesOnDisk(powerSyncSchema);
}

/**
 * Delete the local database and forget whose it was. Nobody may be syncing. Then, once the
 * listeners of onLocalDataCleared have dropped their own files and entries, what else the
 * phone kept (services/localLeftovers.ts): the photo picker's copies, the network cache and
 * cookies, and removed entries still in the key-value store's file.
 */
export async function clearLocalData(): Promise<void> {
  try {
    await PowerSyncService.getInstance().clearForNewAccount();
    clearLocalDataOwner();
    sessionEvents.emitLocalDataCleared();
  } finally {
    await removeLeftovers();
  }
}

/** Connect, let PowerSync upload, and wait (bounded). Returns what is still unsent. */
async function sendPendingChanges(): Promise<number> {
  const powerSync = PowerSyncService.getInstance();
  // Nothing to send with: report what is on disk rather than a misleading 0.
  if (!powerSync.isReady()) return countPendingChanges();
  try {
    await powerSync.reconnect();
  } catch (error) {
    console.warn('[LocalDataGuard] Reconnect to send changes failed:', error);
  }
  const deadline = Date.now() + SEND_TIMEOUT_MS;
  let count = await powerSync.getPendingChangesCount();
  while (count > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    count = await powerSync.getPendingChangesCount();
  }
  return count;
}

/** The organization's name for a server we used before, or its address. */
function serverName(server: string): string {
  const recent = getRecentServers().find((s) => isSameServer(s.baseUrl, server));
  return recent?.displayName || hostLabel(server);
}

function ask<T extends string>(
  title: string,
  message: string,
  buttons: { text: string; value: T; style?: AlertButton['style']; preferred?: boolean }[],
  dismissValue: T,
): Promise<T> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      buttons.map((b) => ({
        text: b.text,
        style: b.style,
        isPreferred: b.preferred,
        onPress: () => resolve(b.value),
      })),
      { cancelable: true, onDismiss: () => resolve(dismissValue) },
    );
  });
}

function askAboutUnsent(
  decision: Extract<LocalDataDecision, { action: 'ask' }>,
  ownerServer: string,
  check: LocalDataCheck,
  afterFailedSend: boolean,
): Promise<LocalDataChoice> {
  const changes = changesLabel(decision.pendingCount);
  const from = serverName(ownerServer);
  const canSend = decision.choices.includes('send');

  let title = 'Unsent changes';
  let message: string;
  if (afterFailedSend) {
    title = 'Not sent yet';
    message = `${changes} still haven't been sent to ${from}. Try again, or discard them.`;
  } else if (decision.reason === 'user') {
    message =
      `${changes} from the last person who signed in here haven't been sent yet. ` +
      'They can sign in to send them. Or discard them to continue.';
  } else if (canSend) {
    message = `${changes} on this phone haven't been sent to ${from} yet. Send them before switching?`;
  } else if (check.ownerSignedIn) {
    message =
      `${changes} on this phone haven't been sent to ${from} yet, and can't be sent right now. ` +
      'Connect to the internet and try again, or discard them.';
  } else {
    message =
      `${changes} on this phone haven't been sent to ${from} yet. ` +
      `To send them, sign in to ${hostLabel(ownerServer)} first. Or discard them.`;
  }

  const buttons: { text: string; value: LocalDataChoice; style?: AlertButton['style'] }[] = [
    { text: 'Cancel', value: 'cancel', style: 'cancel' },
    { text: 'Discard', value: 'discard', style: 'destructive' },
  ];
  if (canSend) buttons.push({ text: afterFailedSend ? 'Try again' : 'Send now', value: 'send' });
  return ask(title, message, buttons, 'cancel');
}

function confirmDiscard(count: number): Promise<boolean> {
  return ask(
    `Discard ${changesLabel(count)}?`,
    "They'll be deleted from this phone and can't be recovered.",
    [
      { text: 'Keep them', value: 'keep', style: 'cancel' },
      { text: 'Discard', value: 'discard', style: 'destructive' },
    ],
    'keep',
  ).then((v) => v === 'discard');
}

/**
 * Decide, asking the person when unsent changes are at stake, what happens to the local
 * database. Doesn't clear anything itself: signed-in callers sign out first, then clear.
 */
export async function prepareLocalData(check: LocalDataCheck): Promise<LocalDataOutcome> {
  const owner = getLocalDataOwner();
  const base = {
    lastServer: owner.server,
    nextServer: check.nextServer,
    lastUserByServer: owner.lastUserByServer,
    nextUserId: check.nextUserId,
    // "Send now" needs the owner's session and a running sync.
    ownerSignedIn: check.ownerSignedIn && PowerSyncService.getInstance().isReady(),
  };

  // Without counting first: most checks keep the data.
  if (decideLocalData({ ...base, pendingCount: 0, online: true }).action === 'keep') return 'keep';

  let decision = decideLocalData({
    ...base,
    pendingCount: await countPendingChanges(),
    online: await isOnline(),
  });
  let afterFailedSend = false;

  while (decision.action === 'ask') {
    const choice = await askAboutUnsent(decision, owner.server ?? '', check, afterFailedSend);
    if (choice === 'cancel') return 'cancel';
    if (choice === 'discard') {
      if (await confirmDiscard(decision.pendingCount)) return 'clear';
      continue;
    }
    const left = await sendPendingChanges();
    if (left === 0) return 'clear';
    afterFailedSend = true;
    decision = decideLocalData({ ...base, pendingCount: left, online: await isOnline() });
  }
  return decision.action === 'keep' ? 'keep' : 'clear';
}

/**
 * Before a sign-in finishes (LoginScreen): a different person than the last one on this
 * server, or a different server, starts from an empty database. False when cancelled.
 */
export async function prepareSignIn(userId: string): Promise<boolean> {
  const server = getActiveBaseUrl();
  const outcome = await prepareLocalData({ nextServer: server, nextUserId: userId, ownerSignedIn: false });
  if (outcome === 'cancel') return false;
  if (outcome === 'clear') await clearLocalData();
  recordLocalDataOwner(server, userId);
  return true;
}

/**
 * Safety net before sync starts (AuthContext), for sign-ins that didn't pass through
 * prepareSignIn (sign-up, a restored session). Never asks: with no unsent changes a
 * stranger's database is cleared; with some, sync doesn't start, so they are neither
 * lost nor uploaded under the wrong person. False when sync must not start.
 */
export async function ensureLocalDataBelongsTo(userId: string): Promise<boolean> {
  const server = getActiveBaseUrl();
  const owner = getLocalDataOwner();
  const decision = decideLocalData({
    lastServer: owner.server,
    nextServer: server,
    lastUserByServer: owner.lastUserByServer,
    nextUserId: userId,
    pendingCount: 0,
    online: true,
    ownerSignedIn: false,
  });
  if (decision.action !== 'keep') {
    const pending = await countPendingChanges();
    if (pending > 0) {
      console.warn('[LocalDataGuard] Unsent changes from another account: sync not started');
      Alert.alert(
        'Unsent changes from another account',
        `This phone has ${changesLabel(pending)} from another sign-in that haven't been sent. ` +
          'Your data will sync after you sign out and sign in again, where you can choose ' +
          'what happens to them.',
      );
      return false;
    }
    await clearLocalData();
  }
  recordLocalDataOwner(server, userId);
  return true;
}

/** Unsent changes before removing the data at sign-out: send, discard or stay signed in. */
function askUnsentBeforeRemoval(
  count: number,
  canSend: boolean,
  afterFailedSend: boolean,
): Promise<LocalDataChoice> {
  const changes = changesLabel(count);
  let message: string;
  if (afterFailedSend) {
    message = `${changes} still haven't been sent. Try again, or discard them with the data.`;
  } else if (canSend) {
    message = `${changes} on this phone haven't been sent yet. Send them before removing the data?`;
  } else {
    message =
      `${changes} on this phone haven't been sent yet, and can't be sent right now. ` +
      'Connect to the internet and try again, or discard them with the data.';
  }
  const buttons: { text: string; value: LocalDataChoice; style?: AlertButton['style'] }[] = [
    { text: 'Cancel', value: 'cancel', style: 'cancel' },
    { text: 'Discard', value: 'discard', style: 'destructive' },
  ];
  if (canSend) buttons.push({ text: afterFailedSend ? 'Try again' : 'Send now', value: 'send' });
  return ask(afterFailedSend ? 'Not sent yet' : 'Unsent changes', message, buttons, 'cancel');
}

/**
 * The sign-out question (profile screen): sign out and keep this phone's patient data, or
 * remove it too. Removing comes first when more than one account has used the phone.
 * Unsent changes are settled before anything happens (sent while still signed in, or
 * discarded after a second confirmation). Null when the person cancels; pass the answer to
 * useAuth().logout.
 */
export async function askSignOut(
  choose: (question: SignOutQuestion) => Promise<SignOutChoice> = (q) =>
    ask<SignOutChoice>(q.title, q.message, q.buttons, 'cancel'),
): Promise<{ removeLocalData: boolean } | null> {
  const question = signOutQuestion(countAccountsOnPhone());
  // The profile screen asks in its sign-out sheet (components/SignOutSheet.tsx, with the
  // storage picture); anywhere else gets the plain alert.
  const choice = await choose(question);
  if (choice === 'cancel') return null;
  if (choice === 'keep') return { removeLocalData: false };

  let pending = await countPendingChanges();
  let afterFailedSend = false;
  while (pending > 0) {
    const canSend = PowerSyncService.getInstance().isReady() && (await isOnline());
    const answer = await askUnsentBeforeRemoval(pending, canSend, afterFailedSend);
    if (answer === 'cancel') return null;
    if (answer === 'discard') {
      if (await confirmDiscard(pending)) break;
      continue;
    }
    pending = await sendPendingChanges();
    afterFailedSend = pending > 0;
  }
  return { removeLocalData: true };
}

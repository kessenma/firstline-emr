// apps/mobile/src/services/LocalDataGuard.ts
//
// One organization's data on the phone at a time (organization sign-in plan, D3).
// Before a server switch or a sign-in:
//   1. decide (utils/localDataDecision) whether the local database stays or goes;
//   2. if it holds anything unsent (changes, what other features queued to send: messages,
//      photos, …, and anesthesia changes the server refused and the phone holds;
//      utils/unsentOnPhone), ask: Send now (only while their owner is signed in and
//      online), or Discard after a second confirmation that names what goes;
//   3. clear the database (PowerSyncService.clearForNewAccount) and forget its owner.
// When refused anesthesia changes are among them, the question also offers "Share a copy": a
// text of those changes (utils/anesthesia/heldCopy) for the system share sheet, so what was
// charted can be kept. Sharing deletes nothing; the same question comes back afterwards.
// The same person signing in again on the same server keeps their data.

import { Alert, Platform, Share, type AlertButton } from 'react-native';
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
  decideLocalData,
  type LocalDataChoice,
  type LocalDataDecision,
} from '../utils/localDataDecision';
import { HELD_COPY_TITLE, heldCopyText } from '../utils/anesthesia/heldCopy';
import { errorForLog } from '../utils/logSafe';
import { hostLabel, isSameServer } from '../utils/serverAddress';
import { signOutQuestion, type SignOutChoice, type SignOutQuestion } from '../utils/signOutData';
import {
  canSendSomeNow,
  hasHeldAnesthesia,
  hasQueuedChatSends,
  unsentCount,
  unsentLabel,
  type UnsentOnPhone,
} from '../utils/unsentOnPhone';
import { t } from '@firstline/shared/i18n';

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

/** An answer to an "unsent" question: the decision's choices, or sharing a copy first. */
type UnsentAnswer = LocalDataChoice | 'share';

const SEND_TIMEOUT_MS = 30_000;

async function isOnline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected === true && state.isInternetReachable !== false;
  } catch {
    return true;
  }
}

/** What the local database still has to send (changes and queued sends), signed in or not. */
export function readUnsent(): Promise<UnsentOnPhone> {
  return PowerSyncService.getInstance().readUnsentOnDisk(powerSyncSchema);
}

const CHAT_SENDS_HINT = ' Messages and other chat items are sent when their chat is opened online.';
const HELD_ANESTHESIA_HINT = ' Refused anesthesia record changes are sent again from their case.';

const SHARE_COPY = 'Share a copy';
/** The question's one line about the copy: it leaves the app with patient details in it. */
const SHARE_COPY_NOTE = '\n\nShare a copy keeps them as text. The copy includes patient details.';

/**
 * Offer "Share a copy" when refused anesthesia changes are held. Android shows three buttons at
 * most: next to Cancel, Discard and Send now it is left out there, and comes with the next
 * question (after sending, the held changes are what is left).
 */
function offersCopy(unsent: UnsentOnPhone, canSend: boolean): boolean {
  return hasHeldAnesthesia(unsent) && !(canSend && Platform.OS === 'android');
}

/** Cancel, Discard, then Send now / Try again and Share a copy when they apply. */
function unsentButtons(
  canSend: boolean,
  afterFailedSend: boolean,
  copy: boolean,
): { text: string; value: UnsentAnswer; style?: AlertButton['style'] }[] {
  const buttons: { text: string; value: UnsentAnswer; style?: AlertButton['style'] }[] = [
    { text: 'Cancel', value: 'cancel', style: 'cancel' },
    { text: 'Discard', value: 'discard', style: 'destructive' },
  ];
  if (canSend) buttons.push({ text: afterFailedSend ? 'Try again' : 'Send now', value: 'send' });
  if (copy) buttons.push({ text: SHARE_COPY, value: 'share' });
  return buttons;
}

/**
 * Open the share sheet with a text copy of the held anesthesia changes. Never deletes
 * anything; the caller asks its question again afterwards.
 */
export async function shareHeldAnesthesiaCopy(): Promise<void> {
  try {
    const onDisk = await PowerSyncService.getInstance().readHeldAnesthesiaOnDisk(powerSyncSchema);
    const message = heldCopyText(onDisk.held, {
      patients: onDisk.patients,
      cases: onDisk.cases,
      copiedAt: new Date().toISOString(),
    });
    await Share.share({ title: HELD_COPY_TITLE, message }, { subject: HELD_COPY_TITLE });
  } catch (error) {
    console.warn('[LocalDataGuard] Sharing the held anesthesia changes failed:', errorForLog(error));
    await ask('Could not share', 'The copy could not be shared. Nothing was deleted.', [{ text: 'OK', value: 'ok' }], 'ok');
  }
}

/** The end of a "still not sent" message: what waiting can't send, and what the buttons offer. */
function stillUnsentAdvice(unsent: UnsentOnPhone, canSend: boolean, discard: string): string {
  const hint =
    (hasQueuedChatSends(unsent) ? CHAT_SENDS_HINT : '') + (hasHeldAnesthesia(unsent) ? HELD_ANESTHESIA_HINT : '');
  return canSend ? `${hint} Try again, or ${discard}.` : `${hint} Cancel to go back, or ${discard}.`;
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

/**
 * Connect, let PowerSync upload the changes, and wait (bounded). Returns what is still
 * unsent: the queued sends are their own features' to send, so they are read again after.
 */
async function sendPendingChanges(): Promise<UnsentOnPhone> {
  const powerSync = PowerSyncService.getInstance();
  // Nothing to send with: report what is on disk rather than a misleading 0.
  if (!powerSync.isReady()) return readUnsent();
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
  return readUnsent();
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
  unsent: UnsentOnPhone,
  ownerServer: string,
  check: LocalDataCheck,
  afterFailedSend: boolean,
): Promise<UnsentAnswer> {
  const changes = unsentLabel(unsent);
  const from = serverName(ownerServer);
  const canSend = decision.choices.includes('send') && canSendSomeNow(unsent);
  // Only what a chat queued is left: being online is not what is missing.
  const onlyChatSends = !canSendSomeNow(unsent);

  let title = 'Unsent changes';
  let message: string;
  if (afterFailedSend) {
    title = 'Not sent yet';
    message =
      `${changes} still haven't been sent to ${from}.` + stillUnsentAdvice(unsent, canSend, 'discard them');
  } else if (decision.reason === 'user') {
    message =
      `${changes} from the last person who signed in here haven't been sent yet. ` +
      'They can sign in to send them. Or discard them to continue.';
  } else if (canSend) {
    message = `${changes} on this phone haven't been sent to ${from} yet. Send them before switching?`;
  } else if (check.ownerSignedIn && onlyChatSends) {
    message =
      `${changes} on this phone haven't been sent to ${from} yet.` +
      stillUnsentAdvice(unsent, false, 'discard them');
  } else if (check.ownerSignedIn) {
    message =
      `${changes} on this phone haven't been sent to ${from} yet, and can't be sent right now. ` +
      'Connect to the internet and try again, or discard them.';
  } else {
    message =
      `${changes} on this phone haven't been sent to ${from} yet. ` +
      `To send them, sign in to ${hostLabel(ownerServer)} first. Or discard them.`;
  }

  const copy = offersCopy(unsent, canSend);
  if (copy) message += SHARE_COPY_NOTE;
  return ask(title, message, unsentButtons(canSend, afterFailedSend, copy), 'cancel');
}

function confirmDiscard(unsent: UnsentOnPhone): Promise<boolean> {
  return ask(
    `Discard ${unsentLabel(unsent)}?`,
    "They'll be deleted from this phone and can't be recovered.",
    [
      { text: 'Keep them', value: 'keep', style: 'cancel' },
      { text: 'Discard', value: 'discard', style: 'destructive' },
    ],
    'keep',
  ).then((v) => v === 'discard');
}

/**
 * Decide, asking the person when anything unsent is at stake, what happens to the local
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

  let unsent = await readUnsent();
  let decision = decideLocalData({ ...base, pendingCount: unsentCount(unsent), online: await isOnline() });
  let afterFailedSend = false;

  while (decision.action === 'ask') {
    const choice = await askAboutUnsent(decision, unsent, owner.server ?? '', check, afterFailedSend);
    if (choice === 'cancel') return 'cancel';
    if (choice === 'share') {
      await shareHeldAnesthesiaCopy();
      continue;
    }
    if (choice === 'discard') {
      if (await confirmDiscard(unsent)) return 'clear';
      continue;
    }
    unsent = await sendPendingChanges();
    if (unsentCount(unsent) === 0) return 'clear';
    afterFailedSend = true;
    decision = decideLocalData({ ...base, pendingCount: unsentCount(unsent), online: await isOnline() });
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
 * prepareSignIn (sign-up, a restored session). Never asks: with nothing unsent a
 * stranger's database is cleared; with unsent changes or queued sends, sync doesn't start,
 * so they are neither lost nor uploaded under the wrong person. False when sync must not
 * start.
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
    const unsent = await readUnsent();
    if (unsentCount(unsent) > 0) {
      console.warn('[LocalDataGuard] Unsent changes from another account: sync not started');
      Alert.alert(
        'Unsent changes from another account',
        t("This phone has {unsent} from another sign-in that haven't been sent. Your data will sync after you sign out and sign in again, where you can choose what happens to them.", { unsent: unsentLabel(unsent) }),
      );
      return false;
    }
    await clearLocalData();
  }
  recordLocalDataOwner(server, userId);
  return true;
}

/** What is unsent before removing the data at sign-out: send, discard or stay signed in. */
function askUnsentBeforeRemoval(
  unsent: UnsentOnPhone,
  canSend: boolean,
  afterFailedSend: boolean,
): Promise<UnsentAnswer> {
  const changes = unsentLabel(unsent);
  let message: string;
  if (afterFailedSend) {
    message =
      `${changes} still haven't been sent.` + stillUnsentAdvice(unsent, canSend, 'discard them with the data');
  } else if (canSend) {
    message = `${changes} on this phone haven't been sent yet. Send them before removing the data?`;
  } else if (!canSendSomeNow(unsent)) {
    // Only what a chat queued is left: being online is not what is missing.
    message =
      `${changes} on this phone haven't been sent yet.` +
      stillUnsentAdvice(unsent, false, 'discard them with the data');
  } else {
    message =
      `${changes} on this phone haven't been sent yet, and can't be sent right now. ` +
      'Connect to the internet and try again, or discard them with the data.';
  }
  const copy = offersCopy(unsent, canSend);
  if (copy) message += SHARE_COPY_NOTE;
  return ask(afterFailedSend ? 'Not sent yet' : 'Unsent changes', message, unsentButtons(canSend, afterFailedSend, copy), 'cancel');
}

/**
 * The sign-out question (profile screen): sign out and keep this phone's patient data, or
 * remove it too. Removing comes first when more than one account has used the phone.
 * Unsent changes and queued sends are settled before anything happens (sent while still
 * signed in, or discarded after a second confirmation). Null when the person cancels; pass
 * the answer to useAuth().logout.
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

  let unsent = await readUnsent();
  let afterFailedSend = false;
  while (unsentCount(unsent) > 0) {
    const canSend =
      canSendSomeNow(unsent) && PowerSyncService.getInstance().isReady() && (await isOnline());
    const answer = await askUnsentBeforeRemoval(unsent, canSend, afterFailedSend);
    if (answer === 'cancel') return null;
    if (answer === 'share') {
      await shareHeldAnesthesiaCopy();
      continue;
    }
    if (answer === 'discard') {
      if (await confirmDiscard(unsent)) break;
      continue;
    }
    unsent = await sendPendingChanges();
    afterFailedSend = unsentCount(unsent) > 0;
  }
  return { removeLocalData: true };
}

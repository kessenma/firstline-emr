// apps/mobile/src/services/GoLinkService.ts
// Opens Telegram notice links in the app:
//   firstline://go/<deliveryId>?server=<url-encoded base URL>
//
// 1. A link for another server is refused with a message (never opened against
//    the wrong server's records).
// 2. Otherwise it is kept until the main navigator is ready, i.e. the user is
//    signed in and approved. A link tapped while signed out is handled right
//    after sign-in, if that happens within PENDING_TTL_MS.
// 3. GET /api/staff-bot/go/<id> says where it points (kind, path, patientId); routing then
//    goes through the notice router like a push tap (openNotificationTarget -> targetFor).
//
// React Navigation's own linking ignores these URLs (see the `filter` in
// MainNavigator), so they're only handled here.
import { Alert, Linking } from 'react-native';
import { getBaseUrl } from '../config';
import { storageUtils } from '../utils/storage';
import { hostLabel, isGoLink, isSameServer, parseGoLink, type GoLink } from '../utils/staffBotLinks';
import { staffBotApi, StaffBotApiError } from './StaffBotService';
import { pushNotificationService } from './PushNotificationService';
import { t } from '@firstline/shared/i18n';

const PENDING_TTL_MS = 15 * 60 * 1000;
const TITLE = "Can't open this notice";

let pending: { link: GoLink; receivedAt: number } | null = null;
let navigationReady = false;
let unsubscribe: (() => void) | null = null;

function receive(url: string | null | undefined) {
  if (!url || !isGoLink(url)) return;

  const link = parseGoLink(url);
  if (!link) {
    Alert.alert(TITLE, 'The link is incomplete.');
    return;
  }

  if (!isSameServer(link.server, getBaseUrl())) {
    Alert.alert(
      'Different server',
      t('This notice is from a different server ({host}). Switch servers in the app to open it.', { host: hostLabel(link.server ?? '') }),
    );
    return;
  }

  pending = { link, receivedAt: Date.now() };
  void flush();
}

async function flush() {
  if (!navigationReady || !pending) return;
  // Signed out: keep it for after sign-in.
  if (!storageUtils.getToken()) return;

  const { link, receivedAt } = pending;
  pending = null;
  if (Date.now() - receivedAt > PENDING_TTL_MS) return;

  try {
    const target = await staffBotApi.resolveGo(link.deliveryId);
    pushNotificationService.openNotificationTarget({
      type: target.kind,
      redirectTo: target.path,
      patientId: target.patientId,
      notificationId: target.notificationId,
    });
  } catch (error) {
    const status = error instanceof StaffBotApiError ? error.status : 0;
    const message =
      status === 404
        ? 'This notice has expired.'
        : status === 403
          ? 'This notice was sent to a different account.'
          : status === 401
            ? 'Sign in again, then open the notice.'
            : error instanceof StaffBotApiError
              ? error.message
              : 'Something went wrong. Try again.';
    Alert.alert(TITLE, message);
  }
}

/** Start listening for notice links. Safe to call more than once. */
export function initGoLinks(): void {
  if (unsubscribe) return;
  const sub = Linking.addEventListener('url', ({ url }) => receive(url));
  unsubscribe = () => sub.remove();
  Linking.getInitialURL()
    .then(receive)
    .catch(() => {});
}

/** The main navigator can (or can no longer) route. Handles a waiting link. */
export function setGoLinkNavigationReady(ready: boolean): void {
  navigationReady = ready;
  if (ready) void flush();
}

// apps/mobile/src/utils/patientChannel.ts
//
// Where a patient's messages go, for the chat's header badge, the composer hint, the "notices
// can't reach" banner and the "sent on Telegram" mark (docs/features/patient-portal/README.md →
// Staff; phases/12-phone-labels.md). The answer comes from GET /api/patient/{id}/channel, the
// same route the web chart reads; the texts are the web's (PortalChannelBadge.tsx), held equal by
// a test. Pure: the hook (messaging/hooks/usePatientChannel.ts) does the reading.
//
// Sending is not decided here: the phone posts to the same routes as before and the server picks
// Telegram or the portal. These labels only tell the sender which one it will be.

import type { DoorbellState, PatientChannel, PortalMode } from '@firstline/shared/patient-portal';
import type { TelegramMessage } from '../components/patient-chart/messaging/utils/telegramTypes';

/** GET /api/patient/{id}/channel, as the phone uses it. */
export interface PatientChannelView {
  channel: PatientChannel;
  mode: PortalMode;
  doorbell: DoorbellState | null;
  portalLastSeenAt: string | null;
  /** Ids of messages the patient sent on Telegram while on the portal (newest first). */
  sentOnTelegram: string[];
}

export const PORTAL_COMPOSER_HINT =
  "Goes to the patient's portal. Telegram only tells them something is new.";
export const NOTICES_BLOCKED_TEXT =
  "Telegram notices can't reach this patient (they may have blocked the bot). They see your messages when they open the portal.";
export const SENT_ON_TELEGRAM_LABEL = 'sent on Telegram';

const CHANNELS: readonly PatientChannel[] = ['telegram', 'portal', 'none'];
const MODES: readonly PortalMode[] = ['telegram', 'portal', 'chooser'];

/**
 * The answer, checked field by field; null for anything that isn't one. A server that doesn't
 * know the route (older than the portal: 404), a refusal, a network failure (`status` 0, the
 * phone is offline) and a body of another shape all give null, which shows nothing new.
 */
export function channelViewFromResponse(response: {
  status: number;
  data?: unknown;
}): PatientChannelView | null {
  if (response.status < 200 || response.status >= 300) return null;
  const body = response.data;
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const channel = raw.channel as PatientChannel;
  if (!CHANNELS.includes(channel)) return null;
  const mode = MODES.includes(raw.mode as PortalMode) ? (raw.mode as PortalMode) : 'telegram';
  const doorbell: DoorbellState | null =
    raw.doorbell === 'blocked' ? 'blocked' : raw.doorbell === 'ok' ? 'ok' : null;
  const portalLastSeenAt =
    typeof raw.portalLastSeenAt === 'string' ? raw.portalLastSeenAt : null;
  const sentOnTelegram = Array.isArray(raw.sentOnTelegram)
    ? raw.sentOnTelegram.filter((id): id is string => typeof id === 'string' && id !== '')
    : [];
  return { channel, mode, doorbell, portalLastSeenAt, sentOnTelegram };
}

export interface ChannelLabels {
  /** The header badge; null shows none. */
  badge: 'Portal' | 'Telegram' | null;
  /** The line under the composer (portal patients only). */
  composerHint: string | null;
  /** The banner over the messages (portal patients whose notices Telegram refused). */
  noticesBlocked: string | null;
}

const NO_LABELS: ChannelLabels = { badge: null, composerHint: null, noticesBlocked: null };

/**
 * What the chat shows. Nothing while the phone is offline (where a queued message ends up is
 * decided when it reaches the server) and nothing until an answer came in.
 */
export function channelLabels(
  view: PatientChannelView | null,
  options: { isOffline?: boolean } = {},
): ChannelLabels {
  if (!view || options.isOffline) return NO_LABELS;
  if (view.channel === 'portal') {
    return {
      badge: 'Portal',
      composerHint: PORTAL_COMPOSER_HINT,
      noticesBlocked: view.doorbell === 'blocked' ? NOTICES_BLOCKED_TEXT : null,
    };
  }
  if (view.channel === 'telegram') return { ...NO_LABELS, badge: 'Telegram' };
  return NO_LABELS;
}

/**
 * The messages with "sent on Telegram" added to the sender line of each patient message the
 * answer lists. The marks describe how those messages came in, so they stay while the phone is
 * offline. The same array comes back when nothing is marked, so memoised bubbles keep their
 * props.
 */
export function markSentOnTelegram(
  messages: TelegramMessage[],
  view: PatientChannelView | null,
): TelegramMessage[] {
  if (!view || view.sentOnTelegram.length === 0) return messages;
  const ids = new Set(view.sentOnTelegram);
  let changed = false;
  const marked = messages.map(message => {
    if (message.isSelf || !ids.has(message._id)) return message;
    changed = true;
    return { ...message, sender: `${message.sender} · ${SENT_ON_TELEGRAM_LABEL}` };
  });
  return changed ? marked : messages;
}

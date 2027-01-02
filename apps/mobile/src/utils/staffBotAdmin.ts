// apps/mobile/src/utils/staffBotAdmin.ts
// Wording for the admin Staff Telegram Bot section, kept the same as the web
// one (apps/web/components/adminDashboard/sections/staff-bot/StaffBotAdminView.tsx).
import type {
  DeliveryLogRow,
  StaffBotAdminAction,
  StaffBotAdminOverview,
  StaffBotCoverageRow,
  StaffBotDetailLevel,
  StaffBotMode,
  StaffBotQuietHoursBehavior,
} from '@firstline/shared/staff-bot';
import { clinicalDateOr, plural } from '@firstline/shared/i18n';

export const MODE_TEXT: Record<StaffBotMode, { label: string; help: string }> = {
  bot_only: {
    label: 'Telegram only',
    help: "Notices go to Telegram. Apple push isn't used for them.",
  },
  push_first: {
    label: 'Apple push, Telegram as backup',
    help: 'People with the iPhone app get Apple push. Everyone else gets Telegram, if connected.',
  },
  both: {
    label: 'Both',
    help: 'Everyone gets Apple push where possible, and Telegram if connected.',
  },
};

export const LEVEL_TEXT: Record<StaffBotDetailLevel, { label: string; help: string }> = {
  minimal: { label: 'Minimal', help: 'Only that something happened. No names.' },
  standard: {
    label: 'Standard',
    help: 'What kind of notice, and which colleague. No patient details.',
  },
  full: {
    label: 'Full',
    help:
      'The same text as an Apple push, which can include patient names and details. ' +
      'Telegram stores messages on its servers.',
  },
};

export const QUIET_TEXT: Record<StaffBotQuietHoursBehavior, string> = {
  drop: "Don't send",
  silent: 'Send without sound',
};

/** The sample shown under "How much a notice says". */
export const DETAIL_EXAMPLE = {
  key: 'patient_update',
  title: 'New case: Fatima Al-Sayed',
  body: 'Fatima Al-Sayed, 34, needs an orthopaedic review today.',
  senderName: 'Dr. Amira Hassan',
};

export const LOG_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'sent', label: 'Sent' },
  { value: 'pending', label: 'Waiting' },
  { value: 'failed', label: 'Failed' },
  { value: 'dropped', label: 'Not sent' },
];



/** "Of 7 approved staff: 0 by Apple push only, …" */
export function coverageSentence(c: StaffBotAdminOverview['coverage']): string {
  return (
    `Of ${c.total} approved staff: ${c.push} by Apple push only, ${c.telegram} by Telegram only, ` +
    `${c.both} by both, ${c.neither} by neither.`
  );
}

export function telegramStatusLabel(t: StaffBotCoverageRow['telegram']): string {
  if (!t) return 'Not connected';
  const labels: Record<string, string> = {
    active: 'Connected',
    paused: 'Paused',
    blocked: 'Blocked the bot',
    needs_relink: 'Needs to connect again',
  };
  return labels[t.status] ?? t.status;
}

/** The "Detail" column: why it wasn't sent, the error, or how many tries. */
export function deliveryDetail(
  d: Pick<DeliveryLogRow, 'dropReason' | 'lastError' | 'attempts'>,
): string {
  if (d.dropReason) return d.dropReason.replace(/_/g, ' ');
  if (d.lastError) return d.lastError;
  return d.attempts > 1 ? `${d.attempts} tries` : '';
}

export function deliveryKindLabel(kind: string): string {
  return kind.replace(/_/g, ' ');
}

export function actionDoneText(action: StaffBotAdminAction, count: number): string {
  switch (action) {
    case 'test':
      return plural(count, { one: 'Test sent to # connected person.', other: 'Test sent to # connected people.' });
    case 'disconnect':
      return plural(count, { one: 'Disconnected # person.', other: 'Disconnected # people.' });
    case 'remind':
      return plural(count, {
        one: "Reminder sent to # person who haven't connected.",
        other: "Reminder sent to # people who haven't connected.",
      });
  }
}

/** "Last 24 hours: 19 sent, …" */
export function statsSentence(s: StaffBotAdminOverview['stats']): string {
  const base =
    `Last 24 hours: ${s.sent24h} sent, ${s.failed24h} failed, ${s.dropped24h} not sent ` +
    '(quiet hours or settings).';
  return s.queued > 0 ? `${base} ${s.queued} waiting.` : base;
}

export function formatWhen(iso: string | null): string {
  return iso ? clinicalDateOr(new Date(iso).toLocaleString(), new Date(iso), 'dateTime') : '—';
}

/** The web's "Let staff approve sign-ins in Telegram" switch, word for word. */
export const SIGN_IN_APPROVAL_TEXT = {
  label: 'Let staff approve sign-ins in Telegram',
  help:
    'Staff who connected Telegram can approve a sign-in there instead of typing an ' +
    'authenticator code. They tap the number shown on the sign-in screen.',
};

/**
 * The name the bot uses in its messages: the organization's name from Organization Profile,
 * else the bot's own stored name, as the web section shows it (`org.name ?? orgDisplayName`).
 */
export function staffBotOrgName(
  profileName: string | null | undefined,
  storedName: string | null | undefined,
): string {
  return profileName?.trim() || storedName?.trim() || 'no name';
}

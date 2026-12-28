// apps/mobile/src/utils/unsentOnPhone.ts
//
// What a phone still has to send, for the questions asked before its local database is
// cleared (services/LocalDataGuard.ts):
// - changes: PowerSync's upload queue (ps_crud rows): chart edits, notes, list entries, ...
// - queued sends: rows of the shared local table `offline_queue`, where other features keep
//   what they could not send yet. Each feature sends and removes its own rows, so the only
//   thing that removes them all is clearing the database.
//
// The names below are for the person. They follow each feature's own insert:
//
//   operation                      what it is                      written by
//   send_message                   a staff message                 screens/messages/threads/useThreadDetailViewModel.ts
//   send_telegram_message          a message to a patient          components/patient-chart/messaging/hooks/useTelegramMessageSending.ts
//   send_telegram_image            a photo for a patient's chat    …/messaging/hooks/useTelegramMediaHandling.ts
//   send_telegram_audio            a voice message for that chat   the same file
//   update_telegram_translations   a saved translation             …/messaging/hooks/useTelegramTranslation.ts
//   upload_patient_photo           a patient photo                 services/patientPhotoQueue.ts
//   chart_access_open              the record of opening a chart   utils/chartOpenRecord.ts
//   answer_case_call               "I can take it" on a case call  utils/offlineClaims.ts
//   any, on table users or         an account type switch          services/powersync/OfflineAccountSwitcherService.ts
//     user_profile_logs
//
// A row with any other operation is still counted, as an "other queued item".
// A test (__tests__/unsentOnPhone.test.ts) reads those files and fails when one of them no
// longer writes its operation, or another file starts writing to the queue.
// Pure, so it is tested.

import { changesLabel } from './localDataDecision';

/** The local-only table the features share (TABLES.OFFLINE_QUEUE in db/powerSyncSchema.ts). */
export const OFFLINE_QUEUE_TABLE = 'offline_queue';

/** Rows of `offline_queue` with one operation and table. */
export interface QueuedSendCount {
  operation: string;
  tableName: string;
  count: number;
}

export interface UnsentOnPhone {
  /** Unsent changes (ps_crud rows). */
  changes: number;
  queued: QueuedSendCount[];
}

export const NOTHING_UNSENT: UnsentOnPhone = { changes: 0, queued: [] };

/** One and many, in the order they are named to the person. */
const KINDS = {
  message: ['message', 'messages'],
  photo: ['photo', 'photos'],
  voice: ['voice message', 'voice messages'],
  translation: ['translation', 'translations'],
  chartOpen: ['record of an opened chart', 'records of opened charts'],
  callAnswer: ['answer to a case call', 'answers to case calls'],
  account: ['account change', 'account changes'],
  other: ['other queued item', 'other queued items'],
} as const;

type QueuedKind = keyof typeof KINDS;

const KIND_BY_OPERATION: Record<string, QueuedKind> = {
  send_message: 'message',
  send_telegram_message: 'message',
  send_telegram_image: 'photo',
  upload_patient_photo: 'photo',
  send_telegram_audio: 'voice',
  update_telegram_translations: 'translation',
  chart_access_open: 'chartOpen',
  answer_case_call: 'callAnswer',
};

/** The account type switch tells its rows apart by table, not by operation. */
const ACCOUNT_TABLES = ['users', 'user_profile_logs'];

export function queuedKind(row: Pick<QueuedSendCount, 'operation' | 'tableName'>): QueuedKind {
  if (ACCOUNT_TABLES.includes(row.tableName)) return 'account';
  return KIND_BY_OPERATION[row.operation] ?? 'other';
}

function queuedOf(unsent: UnsentOnPhone, kind: QueuedKind): number {
  return unsent.queued.filter((row) => queuedKind(row) === kind).reduce((sum, row) => sum + row.count, 0);
}

/** Everything unsent, as one number: changes plus queued sends. */
export function unsentCount(unsent: UnsentOnPhone): number {
  return unsent.changes + unsent.queued.reduce((sum, row) => sum + row.count, 0);
}

/**
 * What a chat queued (messages, its photos, voice messages, translations) is sent by that
 * chat's screen when it is open and online. Changes go with PowerSync, patient photos and
 * chart opens on a timer while the phone is connected, so "Send now" can wait for those.
 */
const SENT_FROM_ITS_CHAT = [
  'send_message',
  'send_telegram_message',
  'send_telegram_image',
  'send_telegram_audio',
  'update_telegram_translations',
];

function isChatSend(row: QueuedSendCount): boolean {
  return SENT_FROM_ITS_CHAT.includes(row.operation) && !ACCOUNT_TABLES.includes(row.tableName);
}

export function hasQueuedChatSends(unsent: UnsentOnPhone): boolean {
  return unsent.queued.some((row) => row.count > 0 && isChatSend(row));
}

/** True when waiting online can send some of it: anything but chat sends. */
export function canSendSomeNow(unsent: UnsentOnPhone): boolean {
  return unsent.changes > 0 || unsent.queued.some((row) => row.count > 0 && !isChatSend(row));
}

/** "3 changes", "2 messages and 1 photo", "1 change, 2 messages and 1 photo". */
export function unsentLabel(unsent: UnsentOnPhone): string {
  const parts: string[] = [];
  if (unsent.changes > 0) parts.push(changesLabel(unsent.changes));
  for (const kind of Object.keys(KINDS) as QueuedKind[]) {
    const count = queuedOf(unsent, kind);
    if (count > 0) parts.push(`${count} ${KINDS[kind][count === 1 ? 0 : 1]}`);
  }
  if (parts.length === 0) return changesLabel(0);
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

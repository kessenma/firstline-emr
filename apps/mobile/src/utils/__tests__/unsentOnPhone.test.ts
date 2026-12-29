// What the phone still has to send, named for the person (utils/unsentOnPhone.ts).
import fs from 'fs';
import path from 'path';
import {
  NOTHING_UNSENT,
  OFFLINE_QUEUE_TABLE,
  canSendSomeNow,
  hasHeldAnesthesia,
  hasQueuedChatSends,
  queuedKind,
  unsentCount,
  unsentLabel,
  type QueuedSendCount,
} from '../unsentOnPhone';
import { PATIENT_PHOTO_OPERATION } from '../patientPhotoQueue';
import { CHART_OPEN_OPERATION } from '../chartOpenRecord';
import { CALL_ANSWER_OPERATION } from '../offlineClaims';

const SRC = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const row = (operation: string, tableName: string, count = 1): QueuedSendCount => ({ operation, tableName, count });
const staffMessage = (n = 1) => row('send_message', 'internal_message_threads', n);
const patientMessage = (n = 1) => row('send_telegram_message', 'telegram_threads', n);
const chatPhoto = (n = 1) => row('send_telegram_image', 'telegram_threads', n);
const voice = (n = 1) => row('send_telegram_audio', 'telegram_threads', n);
const translation = (n = 1) => row('update_telegram_translations', 'telegram_threads', n);
const patientPhoto = (n = 1) => row(PATIENT_PHOTO_OPERATION, 'patient_media', n);
const chartOpen = (n = 1) => row(CHART_OPEN_OPERATION, 'chart_access_log', n);
const accountSwitch = (n = 1) => row('update', 'users', n);

describe('unsentLabel', () => {
  it('names changes alone as before', () => {
    expect(unsentLabel({ changes: 1, queued: [] })).toBe('1 change');
    expect(unsentLabel({ changes: 3, queued: [] })).toBe('3 changes');
  });

  it('names queued sends by what they are', () => {
    expect(unsentLabel({ changes: 0, queued: [staffMessage()] })).toBe('1 message');
    expect(unsentLabel({ changes: 0, queued: [patientPhoto(2)] })).toBe('2 photos');
    expect(unsentLabel({ changes: 0, queued: [voice()] })).toBe('1 voice message');
    expect(unsentLabel({ changes: 0, queued: [translation(2)] })).toBe('2 translations');
    expect(unsentLabel({ changes: 0, queued: [chartOpen()] })).toBe('1 record of an opened chart');
    expect(unsentLabel({ changes: 0, queued: [chartOpen(4)] })).toBe('4 records of opened charts');
    expect(unsentLabel({ changes: 0, queued: [accountSwitch()] })).toBe('1 account change');
  });

  it('adds up staff and patient messages, and both kinds of photo', () => {
    expect(unsentLabel({ changes: 0, queued: [staffMessage(2), patientMessage()] })).toBe('3 messages');
    expect(unsentLabel({ changes: 0, queued: [patientPhoto(), chatPhoto()] })).toBe('2 photos');
  });

  it('lists changes first, then the queued sends', () => {
    expect(unsentLabel({ changes: 2, queued: [staffMessage()] })).toBe('2 changes and 1 message');
    expect(unsentLabel({ changes: 1, queued: [patientPhoto(), patientMessage(2)] })).toBe(
      '1 change, 2 messages and 1 photo',
    );
  });

  it('still counts a row it has no name for', () => {
    const unknown = { changes: 0, queued: [row('something_new', 'somewhere', 2)] };
    expect(unsentLabel(unknown)).toBe('2 other queued items');
    expect(unsentCount(unknown)).toBe(2);
  });
});

describe('unsentCount, hasQueuedChatSends and canSendSomeNow', () => {
  it('adds changes and queued sends', () => {
    expect(unsentCount(NOTHING_UNSENT)).toBe(0);
    expect(unsentCount({ changes: 2, queued: [staffMessage(3), patientPhoto()] })).toBe(6);
  });

  it('knows when sends of a chat are among them', () => {
    expect(hasQueuedChatSends({ changes: 5, queued: [patientPhoto(), chartOpen()] })).toBe(false);
    for (const send of [staffMessage(), patientMessage(), chatPhoto(), voice(), translation()]) {
      expect(hasQueuedChatSends({ changes: 0, queued: [send] })).toBe(true);
    }
  });

  it('waiting online can send changes, patient photos and chart opens, not what a chat queued', () => {
    expect(canSendSomeNow({ changes: 1, queued: [] })).toBe(true);
    expect(canSendSomeNow({ changes: 0, queued: [patientPhoto()] })).toBe(true);
    expect(canSendSomeNow({ changes: 0, queued: [chartOpen()] })).toBe(true);
    expect(canSendSomeNow({ changes: 0, queued: [accountSwitch()] })).toBe(true);
    expect(canSendSomeNow({ changes: 0, queued: [staffMessage(), chatPhoto()] })).toBe(false);
    expect(canSendSomeNow(NOTHING_UNSENT)).toBe(false);
  });
});

// Anesthesia changes the server refused are kept in a table of their own (anesthesia_unsent,
// utils/anesthesia/unsent.ts) until they are sent again from their case. Clearing the phone
// for another person removed them without a question.
describe('refused anesthesia record changes held on the phone', () => {
  it('are named and counted with the rest', () => {
    expect(unsentLabel({ changes: 0, queued: [], heldAnesthesia: 1 })).toBe('1 refused anesthesia record change');
    expect(unsentLabel({ changes: 2, queued: [staffMessage()], heldAnesthesia: 3 })).toBe(
      '2 changes, 1 message and 3 refused anesthesia record changes',
    );
    expect(unsentCount({ changes: 2, queued: [staffMessage()], heldAnesthesia: 3 })).toBe(6);
  });

  it('waiting online does not send them: they go again from their case', () => {
    expect(canSendSomeNow({ changes: 0, queued: [], heldAnesthesia: 2 })).toBe(false);
    expect(hasHeldAnesthesia({ changes: 0, queued: [], heldAnesthesia: 2 })).toBe(true);
    expect(hasHeldAnesthesia({ changes: 4, queued: [staffMessage()] })).toBe(false);
  });
});

// The names are only right while each feature writes the operation named for it.
describe('the operations are the ones the features write', () => {
  it.each([
    ['screens/messages/threads/useThreadDetailViewModel.ts', "'send_message'", 'message'],
    ['components/patient-chart/messaging/hooks/useTelegramMessageSending.ts', "'send_telegram_message'", 'message'],
    ['components/patient-chart/messaging/hooks/useTelegramTranslation.ts', "'update_telegram_translations'", 'translation'],
  ])('%s writes %s', (file, literal, kind) => {
    expect(read(file)).toContain(literal);
    expect(queuedKind({ operation: literal.slice(1, -1), tableName: 'x' })).toBe(kind);
  });

  it('chat photos and voice messages: send_telegram_<image|audio>', () => {
    const source = read('components/patient-chart/messaging/hooks/useTelegramMediaHandling.ts');
    expect(source).toContain('`send_telegram_${mediaType}`');
    expect(source).toContain("mediaType: 'image' | 'audio'");
    expect(queuedKind({ operation: 'send_telegram_image', tableName: 'telegram_threads' })).toBe('photo');
    expect(queuedKind({ operation: 'send_telegram_audio', tableName: 'telegram_threads' })).toBe('voice');
  });

  it('patient photos and chart opens: their own constants', () => {
    expect(queuedKind({ operation: PATIENT_PHOTO_OPERATION, tableName: 'patient_media' })).toBe('photo');
    expect(queuedKind({ operation: CHART_OPEN_OPERATION, tableName: 'chart_access_log' })).toBe('chartOpen');
    expect(queuedKind({ operation: CALL_ANSWER_OPERATION, tableName: 'case_calls' })).toBe('callAnswer');
  });

  it('the account type switch: its tables', () => {
    const source = read('services/powersync/OfflineAccountSwitcherService.ts');
    expect(source).toContain("const OWN_ROWS = `table_name IN ('${TABLES.USERS}', '${TABLES.USER_PROFILE_LOGS}')`;");
    expect(queuedKind({ operation: 'update', tableName: 'users' })).toBe('account');
    expect(queuedKind({ operation: 'create', tableName: 'user_profile_logs' })).toBe('account');
  });

  it('every insert into the shared queue is one of the files above', () => {
    const writers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
        } else if (/\.tsx?$/.test(entry.name) && /INSERT INTO \$\{(TABLES\.OFFLINE_QUEUE|deps\.table)\}/.test(fs.readFileSync(full, 'utf8'))) {
          writers.push(path.relative(SRC, full));
        }
      }
    };
    walk(SRC);
    expect(writers.sort()).toEqual([
      'components/patient-chart/messaging/hooks/useTelegramMediaHandling.ts',
      'components/patient-chart/messaging/hooks/useTelegramMessageSending.ts',
      'components/patient-chart/messaging/hooks/useTelegramTranslation.ts',
      // buildEnqueueMutationQuery: nothing calls it. Its rows would be "other queued items".
      'db/helpers.ts',
      'screens/messages/threads/useThreadDetailViewModel.ts',
      'services/patientPhotoQueue.ts',
      'services/powersync/OfflineAccountSwitcherService.ts',
      'utils/chartOpenRecord.ts',
      // The shared claim queue (My cases Q28): "I can take it" on a case call.
      'utils/offlineClaims.ts',
    ]);
  });

  it('the table is the schema\'s offline queue', () => {
    expect(read('db/powerSyncSchema.ts')).toContain(`OFFLINE_QUEUE: '${OFFLINE_QUEUE_TABLE}'`);
  });
});

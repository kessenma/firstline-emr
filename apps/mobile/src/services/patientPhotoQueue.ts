// apps/mobile/src/services/patientPhotoQueue.ts
// Patient photos taken offline: keep a copy in the app's folder, queue a row, send it when
// the phone is online (rules and the drain itself: utils/patientPhotoQueue.ts).

import {
  DocumentDirectoryPath,
  copyFile,
  exists,
  mkdir,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { TABLES } from '../db/powerSyncSchema';
import {
  EMPTY_PHOTO_TALLY,
  PATIENT_PHOTO_OPERATION,
  QUEUED_PHOTOS_DIR,
  afterPhotoDrain,
  countWaitingPhotos,
  discardRefusedPatientPhotos,
  drainPatientPhotoQueue,
  fsPath,
  queuedPhotoFile,
  type PhotoQueueDb,
  type PhotoQueueDeps,
  type PhotoUploadTally,
  type QueuedPhotoData,
  type QueuedPhotoOfCase,
} from '../utils/patientPhotoQueue';
import type { QueueDrainSummary } from '../utils/telegramQueueDrain';
import { sendPatientPhoto } from './PatientMediaService';
import { NOT_BACKED_UP } from './backupExclusion';
import { discardPickedFile } from './pickedFiles';
import { photoQueueEvents } from './patientPhotoQueueEvents';
import { sessionEvents } from './sessionEvents';

export { photoQueueEvents };

const queuedDir = () => `${DocumentDirectoryPath}/${QUEUED_PHOTOS_DIR}`;

// The local database (and with it the queue rows) was cleared for another organization or
// person: their photo copies go too.
sessionEvents.onLocalDataCleared(() => {
  unlink(queuedDir()).catch(() => undefined);
  tally = EMPTY_PHOTO_TALLY;
});

// Sent and refused since the queue last ran empty: one summary once the backlog is out.
let tally: PhotoUploadTally = EMPTY_PHOTO_TALLY;

function deps(db: PhotoQueueDb): PhotoQueueDeps {
  return {
    db,
    table: TABLES.OFFLINE_QUEUE,
    documentDir: DocumentDirectoryPath,
    send: async (patientId, uri, fileName, ofCase) => {
      // An ordinary photo goes out with the three arguments it always had.
      const result = ofCase
        ? await sendPatientPhoto(patientId, uri, fileName, ofCase)
        : await sendPatientPhoto(patientId, uri, fileName);
      if (!result.ok) return result;
      photoQueueEvents.uploaded({ patientId, id: result.mediaId, url: result.filePath });
      return { ok: true };
    },
    fileExists: path => exists(path),
    removeFile: path => unlink(path),
  };
}

/**
 * Queue a photo for a patient: copy it into the app's folder (the picker's file is
 * temporary) and add an offline_queue row naming the copy. `ofCase` (optional) is kept on the
 * row and sent with the photo: the case it belongs to and its source.
 */
export async function queuePatientPhoto(
  db: PhotoQueueDb,
  patientId: string,
  localUri: string,
  fileName: string,
  ofCase?: QueuedPhotoOfCase,
): Promise<void> {
  const queueId = `queue-patient-photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const file = queuedPhotoFile(queueId, fileName);
  let data: QueuedPhotoData;
  try {
    // The folder stays out of iCloud and computer backups on iOS (services/backupExclusion.ts).
    await mkdir(queuedDir(), NOT_BACKED_UP);
    await copyFile(fsPath(localUri), `${queuedDir()}/${file}`);
    data = { file, fileName };
    // The queue has its own copy now: the picker's copy goes.
    await discardPickedFile(localUri);
  } catch (err) {
    // No copy: keep the picker's address; the drain says so if it is gone by then.
    console.warn('[PhotoQueue] Could not keep a copy of the photo:', err instanceof Error ? err.message : err);
    data = { localUri, fileName };
  }
  // Only when given: an ordinary photo's row is what it always was.
  if (ofCase?.caseId) data.caseId = ofCase.caseId;
  if (ofCase?.source) data.source = ofCase.source;
  await db.execute(
    `INSERT INTO ${TABLES.OFFLINE_QUEUE} (id, operation, table_name, record_id, data, retry_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [queueId, PATIENT_PHOTO_OPERATION, 'patient_media', patientId, JSON.stringify(data), 0, new Date().toISOString()],
  );
  photoQueueEvents.queued();
}

let draining: Promise<QueueDrainSummary> | null = null;

/** Count one run; once nothing waits, announce the backlog's one summary line. */
async function tallyRun(db: PhotoQueueDb, run: QueueDrainSummary): Promise<void> {
  if (run.sent === 0 && run.refused === 0 && tally === EMPTY_PHOTO_TALLY) return;
  const waiting = await countWaitingPhotos(db, TABLES.OFFLINE_QUEUE).catch(() => 1);
  const next = afterPhotoDrain(tally, run, waiting);
  tally = next.tally;
  if (next.summary) photoQueueEvents.backlogSent(next.summary);
}

/** Send the queued photos now; a second call while one runs waits for that one. */
export function drainQueuedPatientPhotos(db: PhotoQueueDb): Promise<QueueDrainSummary> {
  if (!draining) {
    draining = drainPatientPhotoQueue(deps(db))
      .then(async run => {
        await tallyRun(db, run).catch(() => undefined);
        return run;
      })
      .finally(() => {
        draining = null;
      });
  }
  return draining;
}

export function discardRefusedPhotos(db: PhotoQueueDb, patientId: string): Promise<void> {
  return discardRefusedPatientPhotos(deps(db), patientId);
}

// apps/mobile/src/utils/patientPhotoQueue.ts
// Patient photos taken offline (edge audit ST-9). Before, the chart queued an
// `upload_patient_photo` row with the picker's temporary file address and said "Photo will be
// uploaded when you reconnect", but nothing ever read those rows: the photo was never sent,
// and the temporary file could be gone by then anyway.
//
// Now the photo is copied into the app's own folder (only its file NAME is stored: iOS
// moves the app container on updates), and services/patientPhotoQueue.ts sends the rows once
// the phone is online, with the shared queue rules of telegramQueueDrain.ts (refused items
// stay, marked, until discarded; no answer stops the run and keeps the order).
//
// The queue table is shared with other features: everything here reads and deletes only
// rows whose operation is PATIENT_PHOTO_OPERATION.
//
// Pure: no React Native imports. Tested in __tests__/patientPhotoQueue.test.ts.

import { drainQueue, type QueueDrainSummary, type QueueSendResult } from './telegramQueueDrain';

export const PATIENT_PHOTO_OPERATION = 'upload_patient_photo';
/** Folder under DocumentDirectoryPath that holds the queued photos' copies. */
export const QUEUED_PHOTOS_DIR = 'queued-photos';

/** What a queued row's `data` holds. */
export interface QueuedPhotoData {
  /** File name under QUEUED_PHOTOS_DIR (new rows). */
  file?: string;
  /** The picker's own address, for rows queued before the copy existed (or if it failed). */
  localUri?: string;
  /** Name sent to the server. */
  fileName: string;
  /** The case the photo belongs to, when it names one (a photo of a paper anesthesia record). */
  caseId?: string;
  /** Where the photo comes from, when it says so. Sent with the case. */
  source?: string;
}

/** The two optional fields of a queued photo, as they go to the upload. */
export type QueuedPhotoOfCase = Pick<QueuedPhotoData, 'caseId' | 'source'>;

export interface QueuedPhotoRow {
  id: string;
  record_id: string;
  data: string | null;
  error?: string | null;
  created_at?: string | null;
}

/** The copy's file name: the queue id plus the original extension (jpg when there is none). */
export function queuedPhotoFile(queueId: string, fileName: string): string {
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(fileName)?.[1]?.toLowerCase() ?? 'jpg';
  return `${queueId.replace(/[^A-Za-z0-9_-]/g, '')}.${ext}`;
}

export function parseQueuedPhoto(data: string | null | undefined): QueuedPhotoData | null {
  if (!data) return null;
  try {
    const parsed = JSON.parse(data);
    if (!parsed || typeof parsed !== 'object') return null;
    const fileName = typeof parsed.fileName === 'string' && parsed.fileName ? parsed.fileName : 'photo.jpg';
    const file = typeof parsed.file === 'string' && parsed.file ? parsed.file : undefined;
    const localUri = typeof parsed.localUri === 'string' && parsed.localUri ? parsed.localUri : undefined;
    if (!file && !localUri) return null;
    const caseId = typeof parsed.caseId === 'string' && parsed.caseId ? parsed.caseId : undefined;
    const source = typeof parsed.source === 'string' && parsed.source ? parsed.source : undefined;
    // An ordinary photo's row reads as it always did: the two fields exist only when stored.
    return { file, localUri, fileName, ...(caseId ? { caseId } : {}), ...(source ? { source } : {}) };
  } catch {
    return null;
  }
}

/** Where the photo to send is: the app's copy when there is one, else the old address. */
export function queuedPhotoUri(data: QueuedPhotoData, documentDir: string): string {
  if (data.file) return `file://${documentDir}/${QUEUED_PHOTOS_DIR}/${data.file}`;
  return data.localUri as string;
}

/** A path RNFS accepts (it wants no file:// prefix). */
export function fsPath(uri: string): string {
  return uri.startsWith('file://') ? decodeURI(uri.slice('file://'.length)) : uri;
}

/** The chart's line about this patient's queued photos, or null when there are none. */
export function queuedPhotosLine(rows: readonly Pick<QueuedPhotoRow, 'error'>[]): {
  waiting: string | null;
  refused: string | null;
} {
  const waiting = rows.filter(r => !r.error).length;
  const refused = rows.filter(r => r.error);
  return {
    waiting:
      waiting === 0
        ? null
        : `${waiting === 1 ? '1 photo' : `${waiting} photos`} will upload when the phone is online`,
    refused:
      refused.length === 0
        ? null
        : `${refused.length === 1 ? '1 photo' : `${refused.length} photos`} couldn't be uploaded: ${refused[0].error}`,
  };
}

export interface PhotoQueueDb {
  query: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  execute: (sql: string, params?: unknown[]) => Promise<unknown>;
}

export interface PhotoQueueDeps {
  db: PhotoQueueDb;
  table: string;
  documentDir: string;
  /** `ofCase` is handed over only for a photo that names a case or a source. */
  send: (patientId: string, uri: string, fileName: string, ofCase?: QueuedPhotoOfCase) => Promise<QueueSendResult>;
  fileExists: (path: string) => Promise<boolean>;
  removeFile: (path: string) => Promise<void>;
  now?: () => string;
}

/** The phone's own copy of a queued photo, when the row has one. */
function copyPath(data: QueuedPhotoData | null, documentDir: string): string | null {
  return data?.file ? fsPath(queuedPhotoUri(data, documentDir)) : null;
}

/** Send every queued patient photo (only this feature's rows), oldest first. */
export async function drainPatientPhotoQueue(deps: PhotoQueueDeps): Promise<QueueDrainSummary> {
  const now = deps.now ?? (() => new Date().toISOString());
  const rows = await deps.db.query<QueuedPhotoRow>(
    `SELECT id, record_id, data, error, created_at FROM ${deps.table}
     WHERE operation = ? ORDER BY created_at ASC`,
    [PATIENT_PHOTO_OPERATION],
  );
  const byId = new Map(rows.map(r => [r.id, r]));

  return drainQueue(rows, {
    send: async row => {
      const data = parseQueuedPhoto(row.data);
      if (!data || !row.record_id) {
        return { ok: false, status: 400, message: 'The queued photo is incomplete.' };
      }
      const uri = queuedPhotoUri(data, deps.documentDir);
      // A file:// photo that is gone can never be sent (a content:// one can't be checked).
      if (uri.startsWith('file://') && !(await deps.fileExists(fsPath(uri)))) {
        return { ok: false, status: 410, message: 'The photo is no longer on this phone.' };
      }
      // An ordinary photo is sent with the three arguments it always had.
      const result =
        data.caseId || data.source
          ? await deps.send(row.record_id, uri, data.fileName, {
              ...(data.caseId ? { caseId: data.caseId } : {}),
              ...(data.source ? { source: data.source } : {}),
            })
          : await deps.send(row.record_id, uri, data.fileName);
      // Signed out or the session expired: not a refusal of the photo, try again later.
      return !result.ok && result.status === 401 ? { ...result, status: 0 } : result;
    },
    remove: async id => {
      await deps.db.execute(`DELETE FROM ${deps.table} WHERE id = ? AND operation = ?`, [
        id,
        PATIENT_PHOTO_OPERATION,
      ]);
      const path = copyPath(parseQueuedPhoto(byId.get(id)?.data), deps.documentDir);
      if (path) await deps.removeFile(path).catch(() => {});
    },
    markRefused: async (id, message) => {
      await deps.db.execute(
        `UPDATE ${deps.table} SET error = ?, attempted_at = ? WHERE id = ? AND operation = ?`,
        [message, now(), id, PATIENT_PHOTO_OPERATION],
      );
    },
    countRetry: async id => {
      await deps.db
        .execute(
          `UPDATE ${deps.table} SET retry_count = retry_count + 1, attempted_at = ? WHERE id = ? AND operation = ?`,
          [now(), id, PATIENT_PHOTO_OPERATION],
        )
        .catch(() => {});
    },
  });
}

/** Delete one patient's refused photos (rows and copies); waiting ones stay. */
export async function discardRefusedPatientPhotos(
  deps: Pick<PhotoQueueDeps, 'db' | 'table' | 'documentDir' | 'removeFile'>,
  patientId: string,
): Promise<void> {
  const rows = await deps.db.query<QueuedPhotoRow>(
    `SELECT id, record_id, data, error FROM ${deps.table}
     WHERE operation = ? AND record_id = ? AND error IS NOT NULL`,
    [PATIENT_PHOTO_OPERATION, patientId],
  );
  for (const row of rows) {
    await deps.db.execute(`DELETE FROM ${deps.table} WHERE id = ? AND operation = ?`, [
      row.id,
      PATIENT_PHOTO_OPERATION,
    ]);
    const path = copyPath(parseQueuedPhoto(row.data), deps.documentDir);
    if (path) await deps.removeFile(path).catch(() => {});
  }
}

/** How many of this feature's queued photos still wait to be sent (refused ones don't). */
export async function countWaitingPhotos(db: PhotoQueueDb, table: string): Promise<number> {
  const rows = await db.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM ${table} WHERE operation = ? AND error IS NULL`,
    [PATIENT_PHOTO_OPERATION],
  );
  return Number(rows[0]?.n ?? 0);
}

/**
 * Photos sent and refused since the queue last ran empty. The drain runs every minute while
 * photos wait (and stops at the first one that gets no answer), so a backlog can take
 * several runs: the phone says so once, when nothing waits any more.
 */
export interface PhotoUploadTally {
  sent: number;
  refused: number;
}

export const EMPTY_PHOTO_TALLY: PhotoUploadTally = { sent: 0, refused: 0 };

/** The one line for a finished backlog, or null when nothing was sent or refused. */
export function photoUploadSummary(tally: PhotoUploadTally): string | null {
  const photos = (n: number) => (n === 1 ? '1 photo' : `${n} photos`);
  if (tally.sent === 0 && tally.refused === 0) return null;
  const refusedLine =
    tally.refused === 0
      ? ''
      : `${photos(tally.refused)} couldn't be uploaded: see the patient's chart.`;
  if (tally.sent === 0) return refusedLine;
  const sentLine = `Uploaded ${photos(tally.sent)} taken offline.`;
  return refusedLine ? `${sentLine} ${refusedLine}` : sentLine;
}

/**
 * Add one drain run to the tally. Once no photo waits (and the run wasn't cut short), the
 * summary line is returned and the tally starts again from zero; until then, null.
 */
export function afterPhotoDrain(
  tally: PhotoUploadTally,
  run: Pick<QueueDrainSummary, 'sent' | 'refused' | 'stoppedEarly'>,
  waitingLeft: number,
): { tally: PhotoUploadTally; summary: string | null } {
  const next = { sent: tally.sent + run.sent, refused: tally.refused + run.refused };
  if (run.stoppedEarly || waitingLeft > 0) return { tally: next, summary: null };
  return { tally: EMPTY_PHOTO_TALLY, summary: photoUploadSummary(next) };
}

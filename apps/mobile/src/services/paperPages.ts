// apps/mobile/src/services/paperPages.ts
// Adding a photo of a paper anesthesia record to a case (round 2, D12), and the few things the
// panel needs from the phone itself: the camera or the photo library, where a waiting page's
// copy is, an address to show a stored page from.
//
// A page goes through what the chart's photos go through: the same sender
// (PatientMediaService.sendPatientPhoto) and, without a connection, the same offline queue
// (patientPhotoQueue.ts), with two fields added: the case and the source. The server decides
// who may add one; what it refuses comes back here as its own sentence. Nothing is read out
// of the picture.
//
// The panel loads this file only when it is needed (a `require` at the point of use), so a
// suite that draws the Summary needs no camera, file-system or key-value stand-in.
import { Alert } from 'react-native';
import { DocumentDirectoryPath, unlink } from '@dr.pogodin/react-native-fs';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';
import { TABLES } from '../db/powerSyncSchema';
import { PAPER_PAGE_NOT_ADDED, type PaperPage, type QueuedPaperPage } from '../utils/anesthesia/paperPages';
import { DemoBlockedError } from '../utils/demoBlocked';
import { errorForLog } from '../utils/logSafe';
import { PATIENT_PHOTO_OPERATION, fsPath, queuedPhotoUri, type PhotoQueueDb } from '../utils/patientPhotoQueue';
import { queueFailureKind } from '../utils/telegramQueueDrain';
import { getCachedMedia, getSignedUrl, type DbService } from './MediaService';
import { sendPatientPhoto } from './PatientMediaService';
import { queuePatientPhoto } from './patientPhotoQueue';
import { discardPickedFile } from './pickedFiles';

export interface PickedPhoto {
  uri: string;
  fileName: string;
}

/** The chart's own limit for a photo, and its words (media-gallery/hooks/useMediaUpload.ts). */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Opens the camera or the photo library, as the chart's Photos do, and answers what was picked
 * (nothing when the person backed out). A refusal by the phone is said with an alert.
 */
export async function pickPaperPagePhotos(from: 'camera' | 'library'): Promise<PickedPhoto[]> {
  try {
    const result =
      from === 'camera'
        ? await launchCamera({ mediaType: 'photo', quality: 0.8, cameraType: 'back', saveToPhotos: false })
        : await launchImageLibrary({ mediaType: 'photo', quality: 0.8, selectionLimit: 5 });
    if (result.didCancel) return [];
    if (result.errorCode) {
      Alert.alert('Error', from === 'camera' ? 'Failed to take photo. Please try again.' : 'Failed to pick images. Please try again.');
      return [];
    }
    const assets = (result.assets ?? []).filter((a) => !!a.uri);
    if (assets.some((a) => a.fileSize && a.fileSize > MAX_PHOTO_BYTES)) {
      Alert.alert('File Too Large', from === 'camera' ? 'Please take a photo smaller than 5MB.' : 'Please select images smaller than 5MB each.');
      return [];
    }
    return assets.map((a, i) => ({ uri: a.uri as string, fileName: a.fileName || `paper_page_${Date.now()}_${i + 1}.jpg` }));
  } catch (err) {
    console.error('[PaperPages] Picker error:', errorForLog(err));
    Alert.alert('Error', from === 'camera' ? 'Failed to take photo.' : 'Failed to pick images.');
    return [];
  }
}

export type AddedPaperPage =
  /** On the server: shown at once, until the sync brings the row back. */
  | { kind: 'uploaded'; page: PaperPage; signedUrl: string }
  /** In the offline queue with its case: it uploads when the phone is online. */
  | { kind: 'waiting' }
  /** The server said no. `message` is its sentence. */
  | { kind: 'refused'; message: string };

/**
 * Add one photo to a case as a paper page. With a connection it is sent now; without one, or
 * when the server gives no answer, it waits in the queue. The phone decides no right here.
 */
export async function addPaperPage(input: {
  db: PhotoQueueDb;
  patientId: string;
  caseId: string;
  photo: PickedPhoto;
  online: boolean;
}): Promise<AddedPaperPage> {
  const { db, patientId, caseId, photo } = input;
  const ofCase = { caseId, source: PAPER_PAGE_SOURCE };
  const wait = async (): Promise<AddedPaperPage> => {
    await queuePatientPhoto(db, patientId, photo.uri, photo.fileName, ofCase);
    return { kind: 'waiting' };
  };
  if (!input.online) return wait();

  let result: Awaited<ReturnType<typeof sendPatientPhoto>>;
  try {
    result = await sendPatientPhoto(patientId, photo.uri, photo.fileName, ofCase);
  } catch (err) {
    // A demo server: the file is not sent, and not queued for later either.
    if (err instanceof DemoBlockedError) return { kind: 'refused', message: err.message };
    throw err;
  }
  if (result.ok) {
    void discardPickedFile(photo.uri);
    return {
      kind: 'uploaded',
      signedUrl: result.signedUrl,
      page: {
        id: result.mediaId ?? result.filePath,
        url: result.filePath,
        uploadedAt: new Date().toISOString(),
        contentType: photo.fileName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
        source: PAPER_PAGE_SOURCE,
        caseId,
      },
    };
  }
  // No answer, a timeout, a server error, or a session that ran out: keep the page and try
  // again later (the queue's own rule). Anything else is the server's refusal.
  if (result.status === 401 || queueFailureKind(result.status) === 'retry') return wait();
  return { kind: 'refused', message: result.message || PAPER_PAGE_NOT_ADDED };
}

/** Where the phone's copy of a waiting page is, to show its small picture. */
export function queuedPaperPageUri(page: QueuedPaperPage): string {
  return queuedPhotoUri(page.data, DocumentDirectoryPath);
}

/**
 * Take pages the server refused out of the queue, with their copies. Only the rows named, and
 * only rows of the photo queue: the table is shared with other features.
 */
export async function discardRefusedPaperPages(db: PhotoQueueDb, pages: readonly QueuedPaperPage[]): Promise<void> {
  for (const page of pages) {
    if (!page.error) continue;
    await db.execute(`DELETE FROM ${TABLES.OFFLINE_QUEUE} WHERE id = ? AND operation = ?`, [page.id, PATIENT_PHOTO_OPERATION]);
    if (page.data.file) await unlink(fsPath(queuedPaperPageUri(page))).catch(() => undefined);
  }
}

export interface PaperPageAddresses {
  /** For the full-screen viewer. */
  uri: string;
  /** For the small picture in the list: a reduced copy when the server has one. */
  thumb: string;
}

/**
 * An address a stored page can be shown from: the phone's cached copy when there is one,
 * otherwise a signed address from the server (online only). Null: show the page's line alone.
 *
 * The reduced copy is asked for with `.then`, not with a second `await`, on purpose. The
 * release bundle's minifier turns "answer null early, await, then answer an object" into one
 * condition with the awaited value inside the object, and the phone's JS engine then hands
 * back that object without its fields (seen on the simulator: every stored page drew as an
 * empty box that could not be opened; jest, which runs on Node, passed). So nothing is
 * awaited here after the page's own address. A test in paperPages.test.ts holds this.
 */
export async function paperPageAddresses(page: PaperPage, db: DbService, online: boolean): Promise<PaperPageAddresses | null> {
  const cached = await getCachedMedia(page.url, db);
  if (cached) return { uri: cached, thumb: cached };
  if (!online) return null;
  const uri = await getSignedUrl(page.url);
  if (!uri) return null;
  if (page.contentType === 'application/pdf') return { uri, thumb: uri };
  return getSignedUrl(page.url, { variant: 'thumb' }).then((thumb) => ({ uri, thumb: thumb ?? uri }));
}

/** A fresh address for a page whose signed address ran out while the viewer was open. */
export function freshPaperPageAddress(storedPath: string): Promise<string | null> {
  return getSignedUrl(storedPath);
}

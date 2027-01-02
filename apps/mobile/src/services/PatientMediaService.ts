// apps/mobile/src/services/PatientMediaService.ts
// Patient photo fetching (delegates to MediaService) and upload functionality.

import { getApiUrl } from '../config';
import { getStoredToken } from '../utils/storage';
import { assertUploadAllowed } from './demoUploads';
import { readFailure } from '../utils/apiFailure';
import {
  getSignedUrl as mediaGetSignedUrl,
  fetchMedia,
  type DbService,
} from './MediaService';
import { errorForLog } from '../utils/logSafe';

/**
 * Get a signed URL for a patient photo.
 * Delegates to the centralized MediaService.
 */
export async function getPatientPhotoSignedUrl(
  _patientId: string,
  filePath: string,
): Promise<string | null> {
  return mediaGetSignedUrl(filePath);
}

/**
 * Download a patient photo and cache it for offline access.
 * Delegates to the centralized MediaService.
 */
export async function downloadAndCachePatientPhoto(
  _patientId: string,
  filePath: string,
  service: DbService,
): Promise<string | null> {
  return fetchMedia(filePath, service);
}

/** The answer to one photo upload, with the status a queue needs to decide retry vs refused. */
export type PhotoSendResult =
  | { ok: true; filePath: string; signedUrl: string; mediaId?: string }
  | { ok: false; status: number; message: string };

/**
 * Two optional fields of the upload: the case a photo belongs to and where it comes from (a
 * photo of a paper anesthesia record names both). Left out, the upload is an ordinary chart
 * photo and the request is what it always was.
 */
export interface PhotoOfCase {
  caseId?: string;
  source?: string;
}

/**
 * Send a patient photo (POST /api/patient/{id}/upload-photo). `status` 0 = no answer.
 * On a demo server the file is not sent: throws DemoBlockedError.
 */
export async function sendPatientPhoto(
  patientId: string,
  fileUri: string,
  fileName?: string,
  ofCase?: PhotoOfCase,
): Promise<PhotoSendResult> {
  assertUploadAllowed();
  const token = await getStoredToken();
  if (!token) return { ok: false, status: 401, message: 'Not signed in' };

  const name = fileName || `photo_${Date.now()}.jpg`;
  const mimeType = name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';

  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    type: mimeType,
    name,
  } as any);
  // Only when given: the server decides what the two mean and who may send them.
  if (ofCase?.source) formData.append('source', ofCase.source);
  if (ofCase?.caseId) formData.append('caseId', ofCase.caseId);

  let response: Response;
  try {
    response = await fetch(getApiUrl(`/patient/${patientId}/upload-photo`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } catch {
    return { ok: false, status: 0, message: 'No connection to the server' };
  }

  if (!response.ok) {
    console.error('[PatientMedia] Upload failed:', response.status);
    return { ok: false, status: response.status, message: await readFailure(response, 'Upload failed') };
  }

  const data = await response.json();
  return {
    ok: true,
    filePath: data.filePath,
    signedUrl: data.signedUrl,
    mediaId: typeof data.mediaId === 'string' ? data.mediaId : undefined,
  };
}

/**
 * Upload a patient photo via the API.
 * Returns { filePath, signedUrl } on success.
 * On a demo server the file is not sent: throws DemoBlockedError ("Not available in the demo").
 */
export async function uploadPatientPhoto(
  patientId: string,
  fileUri: string,
  fileName?: string,
): Promise<{ filePath: string; signedUrl: string; mediaId?: string } | null> {
  if (!patientId || !fileUri) return null;
  assertUploadAllowed();

  try {
    const result = await sendPatientPhoto(patientId, fileUri, fileName);
    if (!result.ok) return null;
    return { filePath: result.filePath, signedUrl: result.signedUrl, mediaId: result.mediaId };
  } catch (err) {
    console.error('[PatientMedia] Upload error:', errorForLog(err));
    return null;
  }
}

// apps/mobile/src/utils/admin/dataExchangeApi.ts
//
// The requests of the phone's Data Exchange section (admin parity M6f), to the same routes the
// web section uses (apps/web/app/api/admin/data-exchange/**, shapes in lib/fhir/jobs/api.ts and
// lib/fhir/remote/api.ts). Every call answers a result instead of throwing (adminRequest):
// `{ ok: true, data }` or `{ ok: false, status, message }`, status 0 = no answer.
//
//   GET  /admin/data-exchange/jobs?limit=20            runs, newest first
//   POST /admin/data-exchange/jobs {kind: export_all}  start an export of every chart
//   POST /admin/data-exchange/jobs (multipart)         upload a FHIR file (uploadImportFile)
//   POST /admin/data-exchange/jobs/{id}/step|confirm|cancel|undo|hand-over
//   GET  /admin/data-exchange/jobs/{id}/files/{type}   302 to a signed link (dataExchangeDownload)
//   GET  /admin/data-exchange/practitioners            people named in imported files
//   GET  /admin/data-exchange/connection               the OpenEMR connection (503: not set up)
//   POST /admin/data-exchange/connection/pull          start a pull from OpenEMR
//
// The connection read writes a log row on the server, as the web's does when its section opens:
// the phone reads it once when the section opens and on refresh, never in a loop.

import { TokenStorage } from '../../services/TokenStorage';
import { assertUploadAllowed } from '../../services/demoUploads';
import { getApiUrl } from '../../config';
import { failureMessage, NO_CONNECTION_MESSAGE } from '../apiFailure';
import { adminRequest, type AdminResult } from './userSectionsApi';
import {
  importFileType,
  type ConnectionResponse,
  type JobView,
  type PractitionerView,
} from './dataExchange';

const q = encodeURIComponent;

type JobAnswer = { job?: JobView };

function job(result: AdminResult<JobAnswer>): AdminResult<JobView> {
  if (!result.ok) return result;
  if (!result.data?.job || typeof result.data.job.id !== 'string') {
    return { ok: false, status: 200, message: "The server gave an answer the app doesn't understand." };
  }
  return { ok: true, data: result.data.job };
}

export async function listJobs(limit = 20): Promise<AdminResult<JobView[]>> {
  const result = await adminRequest<{ jobs?: JobView[] }>(`/admin/data-exchange/jobs?limit=${limit}`, {}, "Couldn't load the runs");
  if (!result.ok) return result;
  return { ok: true, data: Array.isArray(result.data?.jobs) ? result.data.jobs : [] };
}

export async function startExportAll(): Promise<AdminResult<JobView>> {
  return job(await adminRequest<JobAnswer>(`/admin/data-exchange/jobs`, { method: 'POST', body: { kind: 'export_all' } }, "Couldn't start the export"));
}

export async function stepJob(id: string): Promise<AdminResult<JobView>> {
  return job(await adminRequest<JobAnswer>(`/admin/data-exchange/jobs/${q(id)}/step`, { method: 'POST' }, 'The last step failed.'));
}

export async function confirmImport(
  id: string,
  decisions: Array<{ incomingKey: string; decision: 'merge' | 'new' }>,
): Promise<AdminResult<JobView>> {
  return job(
    await adminRequest<JobAnswer>(`/admin/data-exchange/jobs/${q(id)}/confirm`, { method: 'POST', body: { decisions } }, "Couldn't start the import"),
  );
}

export async function cancelJob(id: string): Promise<AdminResult<JobView>> {
  return job(await adminRequest<JobAnswer>(`/admin/data-exchange/jobs/${q(id)}/cancel`, { method: 'POST' }, "Couldn't cancel"));
}

export async function undoImport(id: string): Promise<AdminResult<JobView>> {
  return job(await adminRequest<JobAnswer>(`/admin/data-exchange/jobs/${q(id)}/undo`, { method: 'POST' }, "Couldn't undo the import"));
}

/** "Leave for another admin": one notice to the other admins; the run keeps waiting. */
export async function handOver(id: string): Promise<AdminResult<{ job: JobView; notified: boolean }>> {
  const result = await adminRequest<{ job?: JobView; notified?: boolean }>(
    `/admin/data-exchange/jobs/${q(id)}/hand-over`,
    { method: 'POST' },
    "Couldn't leave it for another admin",
  );
  if (!result.ok) return result;
  const j = job({ ok: true, data: { job: result.data?.job } });
  if (!j.ok) return j;
  return { ok: true, data: { job: j.data, notified: result.data?.notified === true } };
}

export async function listPractitioners(): Promise<AdminResult<PractitionerView[]>> {
  const result = await adminRequest<{ practitioners?: PractitionerView[] }>(
    `/admin/data-exchange/practitioners`,
    {},
    "Couldn't load the people from other systems",
  );
  if (!result.ok) return result;
  return { ok: true, data: Array.isArray(result.data?.practitioners) ? result.data.practitioners : [] };
}

/** The OpenEMR connection. A 503 (FHIR_CONNECTION_KEY not set) reads as not set up. */
export async function getConnection(): Promise<AdminResult<ConnectionResponse>> {
  const result = await adminRequest<ConnectionResponse>(`/admin/data-exchange/connection`, {}, "Couldn't load the OpenEMR connection");
  if (!result.ok) {
    if (result.status === 503) return { ok: true, data: { connection: null, configured: false } };
    return result;
  }
  return { ok: true, data: { connection: result.data?.connection ?? null, configured: result.data?.configured !== false } };
}

/** Start a pull from OpenEMR; patients it creates go to `missionId` (null: none). */
export async function startPull(missionId: string | null): Promise<AdminResult<JobView>> {
  return job(
    await adminRequest<JobAnswer>(
      `/admin/data-exchange/connection/pull`,
      { method: 'POST', body: missionId ? { missionId } : {} },
      "Couldn't start the pull",
    ),
  );
}

export interface MissionOption {
  id: string;
  name: string;
  status?: string | null;
}

export async function listMissions(): Promise<AdminResult<MissionOption[]>> {
  const result = await adminRequest<{ missions?: MissionOption[] }>('/admin/GET/missions', {}, "Couldn't load the missions");
  if (!result.ok) return result;
  const list = Array.isArray(result.data?.missions) ? result.data.missions : [];
  return { ok: true, data: list.filter(m => m && typeof m.id === 'string' && typeof m.name === 'string') };
}

// ── Upload with progress ──

/** The parts of XMLHttpRequest the upload uses (a test passes its own). */
export interface UploadXhr {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body: unknown): void;
  abort(): void;
  status: number;
  responseText: string;
  upload: { onprogress: ((e: { loaded: number; total: number; lengthComputable?: boolean }) => void) | null };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
}

export interface PickedImportFile {
  /** A file:// address the picker copied into the app's own folder. */
  uri: string;
  name: string;
  size: number | null;
}

export interface UploadHandle {
  done: Promise<AdminResult<JobView> | { ok: false; status: -1; message: string }>;
  cancel: () => void;
}

/** Said when the person stops an upload. */
export const UPLOAD_CANCELLED = 'Upload cancelled.';

/**
 * POST the file as multipart form data (kind=import_file, file, missionId) with upload progress.
 * XMLHttpRequest instead of fetch: fetch reports no upload progress. The file is read from disk
 * by the system as it goes, not loaded into memory. Refused on a demo before anything is sent.
 */
export function uploadImportFile(
  file: PickedImportFile,
  missionId: string | null,
  onProgress: (sent: number, total: number) => void,
  makeXhr: () => UploadXhr = () => new XMLHttpRequest() as unknown as UploadXhr,
): UploadHandle {
  assertUploadAllowed();
  const xhr = makeXhr();
  const done = new Promise<AdminResult<JobView> | { ok: false; status: -1; message: string }>(resolve => {
    xhr.upload.onprogress = e => {
      if (e.total > 0) onProgress(e.loaded, e.total);
    };
    xhr.onerror = () => resolve({ ok: false, status: 0, message: NO_CONNECTION_MESSAGE });
    xhr.onabort = () => resolve({ ok: false, status: -1, message: UPLOAD_CANCELLED });
    xhr.onload = () => {
      const status = xhr.status;
      if (status < 200 || status >= 300) {
        resolve({ ok: false, status, message: failureMessage(status, xhr.responseText ?? '', "Couldn't upload the file") });
        return;
      }
      try {
        resolve(job({ ok: true, data: JSON.parse(xhr.responseText) as JobAnswer }));
      } catch {
        resolve({ ok: false, status, message: "The server gave an answer the app doesn't understand." });
      }
    };
    const form = new FormData();
    form.append('kind', 'import_file');
    form.append('file', { uri: file.uri, name: file.name, type: importFileType(file.name) } as unknown as Blob);
    if (missionId) form.append('missionId', missionId);
    xhr.open('POST', getApiUrl(`/admin/data-exchange/jobs`));
    const token = TokenStorage.getAuthToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.send(form);
  });
  return { done, cancel: () => xhr.abort() };
}

/** The address of one export file's route (answers a 302 to a signed link). */
export function exportFileRoute(jobId: string, resourceType: string): string {
  return getApiUrl(`/admin/data-exchange/jobs/${q(jobId)}/files/${q(resourceType)}`);
}

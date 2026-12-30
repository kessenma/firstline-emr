// apps/mobile/src/utils/admin/dataExchangeDownload.ts
//
// One file of a finished export, from the phone (admin parity M6f): the files route answers a
// 302 to a signed storage link that works for one hour (as on the web, where the browser follows
// it). The phone asks without following (so the sign-in token never travels to the storage
// host), downloads the signed link into the app's cache, hands the file to the share sheet
// (iPhone) or Downloads (Android, as the other exports do: ./shareCsvFile.ts), then deletes its
// own copy: the file holds patient data.
// The file-system and network modules load on first use, so suites that import this need no
// mocks; tests pass their own `deps`.

import { TokenStorage } from '../../services/TokenStorage';
import { sessionEvents } from '../../services/sessionEvents';
import { failureMessage, NO_CONNECTION_MESSAGE } from '../apiFailure';
import { exportFileRoute } from './dataExchangeApi';
import { exportFileName } from './dataExchange';

export interface FetchAnswer {
  status: number;
  headers: Record<string, string>;
  text: string;
}

export interface DownloadDeps {
  platform: string;
  cacheDir: string;
  /** GET without following redirects. */
  askForLink(url: string, headers: Record<string, string>): Promise<FetchAnswer>;
  /** GET `url` into the file at `path`; the HTTP status. */
  downloadTo(url: string, path: string): Promise<number>;
  removeFile(path: string): Promise<void>;
  shareFile(path: string): Promise<void>;
  saveToDownloads(path: string, name: string): Promise<void>;
}

export type DownloadOutcome =
  | { ok: true; how: 'shared' | 'downloads' }
  | { ok: false; message: string };

/** The signed link from the route's answer, or null when there is none (or it isn't a web address). */
export function signedLinkFrom(answer: Pick<FetchAnswer, 'status' | 'headers'>): string | null {
  if (answer.status < 300 || answer.status >= 400) return null;
  const key = Object.keys(answer.headers ?? {}).find(k => k.toLowerCase() === 'location');
  const link = key ? String(answer.headers[key]).trim() : '';
  return /^https?:\/\/[^\s]+$/i.test(link) ? link : null;
}

export async function downloadExportFile(
  jobId: string,
  resourceType: string,
  given?: DownloadDeps,
): Promise<DownloadOutcome> {
  const deps = given ?? (await defaultDeps());
  const token = TokenStorage.getAuthToken();
  let answer: FetchAnswer;
  try {
    answer = await deps.askForLink(exportFileRoute(jobId, resourceType), token ? { Authorization: `Bearer ${token}` } : {});
  } catch {
    return { ok: false, message: NO_CONNECTION_MESSAGE };
  }
  const link = signedLinkFrom(answer);
  if (!link) {
    if (answer.status === 401) sessionEvents.emitUnauthorized();
    const status = answer.status >= 300 && answer.status < 400 ? 502 : answer.status;
    return { ok: false, message: failureMessage(status, answer.text, "Couldn't get the download link") };
  }
  const name = exportFileName(resourceType);
  const path = `${deps.cacheDir}/${name}`;
  try {
    await deps.removeFile(path).catch(() => undefined);
    let status: number;
    try {
      status = await deps.downloadTo(link, path);
    } catch {
      return { ok: false, message: NO_CONNECTION_MESSAGE };
    }
    if (status < 200 || status >= 300) {
      return { ok: false, message: 'The file could not be downloaded. Try again: each tap makes a new link.' };
    }
    if (deps.platform === 'ios') {
      await deps.shareFile(path);
      return { ok: true, how: 'shared' };
    }
    await deps.saveToDownloads(path, name);
    return { ok: true, how: 'downloads' };
  } catch {
    return { ok: false, message: "The file was downloaded but couldn't be handed on." };
  } finally {
    await deps.removeFile(path).catch(() => undefined);
  }
}

async function defaultDeps(): Promise<DownloadDeps> {
  // Loaded here, not at the top: suites that import this module never touch the native parts.
  const ReactNativeBlobUtil = (await import('react-native-blob-util')).default;
  const { fileLeavesTheApp } = await import('./shareCsvFile');
  const leave = fileLeavesTheApp('application/x-ndjson');
  return {
    platform: leave.platform,
    cacheDir: ReactNativeBlobUtil.fs.dirs.CacheDir,
    askForLink: async (url: string, headers: Record<string, string>) => {
      const res = await ReactNativeBlobUtil.config({ followRedirect: false }).fetch('GET', url, headers);
      const info = res.info();
      let text = '';
      if (info.status < 300 || info.status >= 400) {
        try {
          text = String(res.text() ?? '');
        } catch {
          text = '';
        }
      }
      return { status: info.status, headers: info.headers ?? {}, text };
    },
    downloadTo: async (url: string, path: string) => {
      const res = await ReactNativeBlobUtil.config({ path }).fetch('GET', url);
      return res.info().status;
    },
    removeFile: async (path: string) => {
      if (await ReactNativeBlobUtil.fs.exists(path)) await ReactNativeBlobUtil.fs.unlink(path);
    },
    shareFile: leave.shareFile,
    saveToDownloads: leave.saveToDownloads,
  };
}

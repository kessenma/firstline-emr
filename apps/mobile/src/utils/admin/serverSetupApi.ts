// apps/mobile/src/utils/admin/serverSetupApi.ts
//
// The calls behind the phone's Server Setup admin section (admin parity M6c), the same routes
// as the web's section:
//
//   GET  /api/admin/GET/server-setup        → { features, checks, version }
//   GET  /api/admin/GET/server-report       → { text } (names, states, versions; no values)
//   GET  /api/admin/GET/storage-encryption  → the encryption status (fingerprints, never a key)
//   POST /api/admin/POST/storage-encryption { action: 'pause' | 'resume' | 'run' } → the new status
//   GET  /api/admin/GET/server-links        → { coolify, analytics } (serviceAdminApi)
//
// None of this is synced: each call needs a connection and says so (plan D6).

import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { sessionEvents } from '../../services/sessionEvents';
import { failureMessage, NO_CONNECTION_MESSAGE, parseJsonBody } from '../apiFailure';
import {
  readEncryptionStatus,
  readServerSetup,
  type EncryptionStatus,
  type JobAction,
  type ServerSetupData,
} from './serverSetup';

export type SetupResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

async function call<T>(
  endpoint: string,
  init: { method?: 'GET' | 'POST'; body?: unknown },
  fallback: string,
  read: (body: unknown) => T,
): Promise<SetupResult<T>> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = TokenStorage.getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(getApiUrl(endpoint), {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    return { ok: false, status: 0, message: NO_CONNECTION_MESSAGE };
  }
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    if (response.status === 401) sessionEvents.emitUnauthorized();
    return { ok: false, status: response.status, message: failureMessage(response.status, text, fallback) };
  }
  const body = parseJsonBody(text);
  if (body === null) return { ok: false, status: response.status, message: `${fallback} (unexpected answer)` };
  return { ok: true, data: read(body) };
}

export function loadServerSetup(): Promise<SetupResult<ServerSetupData>> {
  return call('/admin/GET/server-setup', {}, "Couldn't load the server setup", readServerSetup);
}

export function loadServerReport(): Promise<SetupResult<string>> {
  return call('/admin/GET/server-report', {}, "Couldn't build the report", body => {
    const t = (body as { text?: unknown }).text;
    return typeof t === 'string' ? t : '';
  });
}

export function loadEncryptionStatus(): Promise<SetupResult<EncryptionStatus>> {
  return call('/admin/GET/storage-encryption', {}, "Couldn't check stored file encryption", readEncryptionStatus);
}

/** Pause the job, let it carry on, or check every file again. Answers the new status. */
export function sendEncryptionAction(action: JobAction): Promise<SetupResult<EncryptionStatus>> {
  return call(
    '/admin/POST/storage-encryption',
    { method: 'POST', body: { action } },
    'Could not save that',
    readEncryptionStatus,
  );
}

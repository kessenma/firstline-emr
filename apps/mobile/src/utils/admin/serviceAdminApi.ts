// apps/mobile/src/utils/admin/serviceAdminApi.ts
//
// The calls behind the phone's service sections (docs/features/admin-parity M5a): PowerSync's
// sync stats and processed queue, the owner of a stored file, the server's links (analytics
// address), and the two sign-in move checks that run in the app (2FA code, Zitadel). None of
// this is synced to phones: each call needs a connection and says so when it gets no answer
// (D6), instead of looking like an empty list. Same routes as the web's sections.

import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { sessionEvents } from '../../services/sessionEvents';
import { failureMessage, NO_CONNECTION_MESSAGE, parseJsonBody } from '../apiFailure';
import type { AdminAnswer } from './notificationsAdminApi';
import type { StorageOwnerDetails } from '@firstline/shared/admin';
import type { ServerLinksAnswer } from '@firstline/shared/server-config';
import { processedQueuePath, readProcessedPage, type ProcessedFilters, type ProcessedPage, type SyncStats } from './powerSyncAdmin';
import type { OwnerLookup } from './storageOwner';
import type { TotpCheckAnswer, ZitadelCheckAnswer } from './verifyAuth';

export type { AdminAnswer };

async function call<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; fallback: string },
): Promise<AdminAnswer<T>> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = TokenStorage.getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(getApiUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    return { ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 };
  }
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    // 401: AuthContext asks the server whether the session is over (as adminApi does).
    if (response.status === 401) sessionEvents.emitUnauthorized();
    return { ok: false, error: failureMessage(response.status, text, options.fallback), offline: false, status: response.status };
  }
  const parsed = parseJsonBody(text);
  if (parsed === null) {
    return { ok: false, error: `${options.fallback} (unexpected answer)`, offline: false, status: response.status };
  }
  return { ok: true, data: parsed as T };
}

// ── PowerSync ──

export function getSyncStats(): Promise<AdminAnswer<SyncStats>> {
  return call<SyncStats>('/powersync/sync-stats', { fallback: 'Could not load sync stats' });
}

export async function getProcessedPage(filters: ProcessedFilters, offset: number): Promise<AdminAnswer<ProcessedPage>> {
  const answer = await call<unknown>(processedQueuePath(filters, offset), {
    fallback: 'Could not load processed changes',
  });
  return answer.ok ? { ok: true, data: readProcessedPage(answer.data) } : answer;
}

// ── Media storage ──

export function getStorageOwner(lookup: OwnerLookup): Promise<AdminAnswer<StorageOwnerDetails>> {
  const params = [`category=${encodeURIComponent(lookup.categoryId)}`];
  if (lookup.scopeId) params.push(`scopeId=${encodeURIComponent(lookup.scopeId)}`);
  if (lookup.key) params.push(`key=${encodeURIComponent(lookup.key)}`);
  return call<StorageOwnerDetails>(`/admin/GET/image-storage/owner?${params.join('&')}`, {
    fallback: "Couldn't load owner details",
  });
}

// ── Server links (analytics address) ──

export function getServerLinks(): Promise<AdminAnswer<ServerLinksAnswer>> {
  return call<ServerLinksAnswer>('/admin/GET/server-links', { fallback: 'Could not load the server links' });
}

// ── Verify sign-in move ──

/** The read-only health snapshot (counts and which keys are set; never the keys). */
export interface AuthMigrationStatus {
  passkeyCount: number;
  totpCount: number;
  masterkeySet: boolean;
  totpKeySet: boolean;
  webauthnRpId: string;
  zitadelDomain: string;
  zitadelReachable: boolean;
}

export function getAuthMigrationStatus(): Promise<AdminAnswer<AuthMigrationStatus>> {
  return call<AuthMigrationStatus>('/admin/GET/auth-migration/status', { fallback: 'Failed to load status' });
}

export function checkTotp(email: string, code: string): Promise<AdminAnswer<TotpCheckAnswer>> {
  return call<TotpCheckAnswer>('/auth/verify/totp', {
    method: 'POST',
    body: { email: email.trim(), code },
    fallback: '2FA check failed',
  });
}

export function checkZitadel(): Promise<AdminAnswer<ZitadelCheckAnswer>> {
  return call<ZitadelCheckAnswer>('/auth/verify/zitadel', { fallback: 'Could not check Zitadel' });
}

// apps/mobile/src/services/OrgLegalService.ts
//
// Staff legal documents from the server the app points at (GET /api/org/legal/<kind>),
// with the text bundled in @firstline/shared as the fallback when the server is
// unreachable or older; and the "must agree again" records (GET/POST /api/user/agreements).

import { privacyPolicy, termsOfService } from '@firstline/shared/legal-content';
import { getBaseUrl } from '../config';
import { TokenStorage } from './TokenStorage';
import { normalizeServerKey, resolveServerUrl } from '../utils/orgProfile';
import {
  parsePendingAgreements,
  parsePublishedLegalDocument,
  STAFF_DOCUMENT_KINDS,
  type PendingAgreement,
  type ShownStaffDocument,
  type StaffDocumentKind,
} from '../utils/staffAgreements';

const FETCH_TIMEOUT_MS = 10000;
/** Documents fetched for signup are reused for a while so the drawer and the request agree. */
const DOCUMENTS_TTL_MS = 10 * 60 * 1000;

const BUNDLED: Record<StaffDocumentKind, ShownStaffDocument> = {
  staff_terms: {
    kind: 'staff_terms',
    versionId: null,
    version: null,
    content: termsOfService,
    source: 'bundled',
  },
  staff_privacy: {
    kind: 'staff_privacy',
    versionId: null,
    version: null,
    content: privacyPolicy,
    source: 'bundled',
  },
};

/** Fetch with a timeout. Hermes has no AbortSignal.timeout(). */
async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** One staff document from the server; null on any failure (including 404 from older servers). */
export async function fetchStaffDocument(
  kind: StaffDocumentKind,
): Promise<ShownStaffDocument | null> {
  try {
    const res = await fetchWithTimeout(resolveServerUrl(getBaseUrl(), `/api/org/legal/${kind}`), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const parsed = parsePublishedLegalDocument(await res.json(), kind);
    return parsed ? { kind, ...parsed, source: 'server' } : null;
  } catch {
    return null;
  }
}

let cached: { serverKey: string; at: number; promise: Promise<ShownStaffDocument[]> } | null =
  null;

/**
 * Terms then privacy policy, each from the server or else the bundled text.
 * Shared between the terms drawer and the signup request for the same server.
 */
export function loadStaffDocuments(options: { force?: boolean } = {}): Promise<ShownStaffDocument[]> {
  const serverKey = normalizeServerKey(getBaseUrl());
  if (
    !options.force &&
    cached &&
    cached.serverKey === serverKey &&
    Date.now() - cached.at < DOCUMENTS_TTL_MS
  ) {
    return cached.promise;
  }
  const promise = Promise.all(
    STAFF_DOCUMENT_KINDS.map(async (kind) => (await fetchStaffDocument(kind)) ?? BUNDLED[kind]),
  );
  const entry = { serverKey, at: Date.now(), promise };
  cached = entry;
  // Don't hold on to a fallback: ask the server again next time.
  promise.then((docs) => {
    if (cached === entry && docs.some((d) => d.source === 'bundled')) cached = null;
  });
  return promise;
}

/** The bundled documents, for showing something before the server answers. */
export function bundledStaffDocuments(): ShownStaffDocument[] {
  return STAFF_DOCUMENT_KINDS.map((kind) => BUNDLED[kind]);
}

// Version ids this device recorded agreement to in this app session (signup or the
// prompt). The server records signup agreements in the background, so a check right
// after signup could otherwise ask again for what was just agreed to.
const recentlyAgreed = new Set<string>();

export function rememberAgreed(versionIds: readonly (string | null | undefined)[]): void {
  for (const id of versionIds) if (id) recentlyAgreed.add(id);
}

export function recentlyAgreedVersionIds(): ReadonlySet<string> {
  return recentlyAgreed;
}

export type PendingCheck = { ok: true; pending: PendingAgreement[] } | { ok: false };

/** Documents the signed-in user must agree to again. `ok: false` = couldn't ask (offline etc.). */
export async function fetchPendingAgreements(): Promise<PendingCheck> {
  const token = TokenStorage.getAuthToken();
  if (!token) return { ok: false };
  try {
    const res = await fetchWithTimeout(resolveServerUrl(getBaseUrl(), '/api/user/agreements'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    // 404: an older server without agreements. Nothing to agree to.
    if (res.status === 404) return { ok: true, pending: [] };
    if (!res.ok) return { ok: false };
    return { ok: true, pending: parsePendingAgreements(await res.json()) };
  } catch {
    return { ok: false };
  }
}

export type RecordResult = 'saved' | 'offline' | 'failed';

/** Record agreement. 'offline' = the request never reached the server. */
export async function recordAgreements(body: Record<string, string>): Promise<RecordResult> {
  const token = TokenStorage.getAuthToken();
  if (!token) return 'failed';
  try {
    const res = await fetchWithTimeout(resolveServerUrl(getBaseUrl(), '/api/user/agreements'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return 'failed';
    rememberAgreed([body.staff_terms, body.staff_privacy]);
    return 'saved';
  } catch {
    return 'offline';
  }
}

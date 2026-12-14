// apps/mobile/src/utils/icd10Codes.ts
// ICD-10-CM search for the phone's problem list (Q42, Q93). Two sources, same ranking:
//
// - offline: a list bundled with the app, searched with the server's rules (`searchCodeIndex`
//   from @firstline/shared/clinical). Two lists ship: the common codes (src/data/icd10cmCommon.ts,
//   the default) and the larger list, which adds src/data/icd10cmExtra.ts. The organization's
//   setting (`phoneCodeList` in /api/org/profile, cached per server) picks one;
// - online: the server's full list through GET /api/icd10/search, when the phone reaches it.
//
// The screen shows the offline results at once and swaps in the server's when they arrive for
// the same query; any failure leaves the offline results (no error shown). Pure apart from the
// lazily built indexes; tested in __tests__/icd10Codes.test.ts.
import {
  CODE_SEARCH_MIN_LENGTH,
  buildCodeIndex,
  parseCodeLines,
  searchCodeIndex,
  type CodeEntry,
  type CodeIndex,
} from '@firstline/shared/clinical';
import type { PhoneCodeList } from '@firstline/shared/org';
import { ICD10CM_COMMON } from '../data/icd10cmCommon';
import { ICD10CM_EXTRA } from '../data/icd10cmExtra';

export type { CodeEntry };

/** Codes in the default list. */
export const OFFLINE_CODE_COUNT = ICD10CM_COMMON.length;

/** Codes in each bundled list. */
export function offlineCodeCount(list: PhoneCodeList = 'common'): number {
  return list === 'extended' ? ICD10CM_COMMON.length + ICD10CM_EXTRA.length : ICD10CM_COMMON.length;
}

const offlineIndexes: Partial<Record<PhoneCodeList, CodeIndex>> = {};

/** A bundled list, parsed once on first use (about 4,000 or 6,000 entries). */
export function getOfflineCodeIndex(list: PhoneCodeList = 'common'): CodeIndex {
  let index = offlineIndexes[list];
  if (!index) {
    const lines = list === 'extended' ? [...ICD10CM_COMMON, ...ICD10CM_EXTRA] : ICD10CM_COMMON;
    index = buildCodeIndex(parseCodeLines(lines.join('\n')));
    offlineIndexes[list] = index;
  }
  return index;
}

export function searchOfflineCodes(query: string, limit?: number, list: PhoneCodeList = 'common'): CodeEntry[] {
  return searchCodeIndex(getOfflineCodeIndex(list), query, limit);
}

/** True when the query is long enough to search (same minimum as the server). */
export function isSearchableQuery(query: string): boolean {
  return query.trim().length >= CODE_SEARCH_MIN_LENGTH;
}

/** `<apiBase>/icd10/search?q=…`; apiBase is getApiUrl() (it already ends in /api). */
export function codeSearchUrl(apiBase: string, query: string): string {
  return `${apiBase.replace(/\/+$/, '')}/icd10/search?q=${encodeURIComponent(query.trim())}`;
}

/** The route's `{ results: [{ code, description }] }` → entries; anything else → null. */
export function parseServerCodeResults(body: unknown): CodeEntry[] | null {
  if (!body || typeof body !== 'object') return null;
  const results = (body as { results?: unknown }).results;
  if (!Array.isArray(results)) return null;
  const out: CodeEntry[] = [];
  for (const r of results) {
    if (!r || typeof r !== 'object') continue;
    const { code, description } = r as { code?: unknown; description?: unknown };
    if (typeof code === 'string' && code && typeof description === 'string') {
      out.push({ code, display: description });
    }
  }
  return out;
}

export type CodeResultSource = 'phone' | 'server';

export interface ServerAnswer {
  query: string;
  results: CodeEntry[];
}

/**
 * What the picker shows for `query`: the server's answer when it is for this exact query,
 * otherwise the phone's own results.
 */
export function chooseCodeResults(
  query: string,
  offline: CodeEntry[],
  server: ServerAnswer | null,
): { results: CodeEntry[]; source: CodeResultSource } {
  if (server && server.query.trim() === query.trim()) {
    return { results: server.results, source: 'server' };
  }
  return { results: offline, source: 'phone' };
}

export interface FetchLike {
  (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }): Promise<{
    ok: boolean;
    json: () => Promise<unknown>;
  }>;
}

/**
 * Asks the server. Resolves null on any failure (offline, timeout, signed out, server error),
 * so the caller keeps the offline results. Hermes has no AbortSignal.timeout: a timer aborts.
 */
export async function fetchServerCodes(
  query: string,
  opts: { apiBase: string; token: string | null; fetchImpl?: FetchLike; timeoutMs?: number },
): Promise<CodeEntry[] | null> {
  if (!isSearchableQuery(query) || !opts.token) return null;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), opts.timeoutMs ?? 5000);
  try {
    const res = await doFetch(codeSearchUrl(opts.apiBase, query), {
      headers: { Authorization: `Bearer ${opts.token}`, Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    return parseServerCodeResults(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The line under the search box: where the results come from. */
export function codeSourceLine(search: {
  source: CodeResultSource;
  checking: boolean;
  offlineCount: number;
  results: readonly CodeEntry[];
  /** The larger list (Q93) isn't only "common" codes. */
  codeList?: PhoneCodeList;
}): string {
  // Not toLocaleString: Intl support differs between Hermes builds.
  const n = String(search.offlineCount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const count = search.codeList === 'extended' ? n : `${n} common`;
  if (search.source === 'server') {
    return search.results.length === 0 ? 'No ICD-10 code matches.' : 'From the full code list on the server.';
  }
  if (search.results.length === 0) {
    return search.checking
      ? `Not in the ${count} codes on this phone. Checking the full list…`
      : `Not in the ${count} codes on this phone. Try other words, search again when online, or save without a code.`;
  }
  return search.checking
    ? `From the ${count} codes on this phone. Checking the full list…`
    : `From the ${count} codes on this phone.`;
}

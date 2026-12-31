// apps/mobile/src/services/medgemma.ts
//
// What the phone asks the server about MedGemma, an optional local model
// (docs/features/medgemma). Triage and admins only; the server checks it, and each chart too.
//
//   GET  /api/medgemma/triage-specialty?patientIds=a,b   { suggestions: TriageSpecialtySuggestionView[] }
//   POST /api/medgemma/triage-specialty { patientId }    Suggest now: { suggestion } or { error }
//   GET  /api/medgemma/look-first                        { patientIds }: flagged and not triaged
//
// Every call has a timeout through AbortController (Hermes has no AbortSignal.timeout()). What
// the server says MedGemma can do comes with /api/server-info (hooks/useMedGemma.ts).

import type { TriageSpecialtySuggestionView } from '@firstline/shared/medgemma';
import { getApiUrl } from '../config';
import { storageUtils } from '../utils/storage';
import { idChunks, readSuggestion, readSuggestions } from '../utils/medgemma/triageSuggestion';

const READ_TIMEOUT_MS = 15_000;
/** Suggest now waits for the model: the server gives it 90 s (a sleeping model wakes in ~30 s). */
const SUGGEST_NOW_TIMEOUT_MS = 100_000;

export const SUGGEST_NOW_PROBLEM = 'MedGemma did not answer';

async function call(method: 'GET' | 'POST', endpoint: string, body: unknown, timeoutMs: number): Promise<Response> {
  const token = storageUtils.getToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(getApiUrl(endpoint), {
      method,
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The suggestions for these patients (100 a request). Throws when the server can't be read. */
export async function fetchTriageSuggestions(ids: readonly string[]): Promise<Map<string, TriageSpecialtySuggestionView>> {
  const out = new Map<string, TriageSpecialtySuggestionView>();
  for (const chunk of idChunks(ids)) {
    const res = await call('GET', `/medgemma/triage-specialty?patientIds=${chunk.join(',')}`, undefined, READ_TIMEOUT_MS);
    const body = res.ok ? await res.json().catch(() => null) : { suggestions: [] };
    for (const [id, view] of readSuggestions(body, chunk)) out.set(id, view);
  }
  return out;
}

/** The patients MedGemma flagged "look first" that are still not triaged. Throws when unread. */
export async function fetchLookFirst(): Promise<string[]> {
  const res = await call('GET', '/medgemma/look-first', undefined, READ_TIMEOUT_MS);
  if (!res.ok) return [];
  const body = (await res.json().catch(() => null)) as { patientIds?: unknown } | null;
  return Array.isArray(body?.patientIds) ? body.patientIds.filter((x): x is string => typeof x === 'string') : [];
}

/** Suggest now for one patient: the new view, or the server's sentence. Never throws. */
export async function suggestNow(
  patientId: string,
): Promise<{ ok: true; view: TriageSpecialtySuggestionView } | { ok: false; error: string; view: TriageSpecialtySuggestionView }> {
  try {
    const res = await call('POST', '/medgemma/triage-specialty', { patientId }, SUGGEST_NOW_TIMEOUT_MS);
    const body = (await res.json().catch(() => ({}))) as { suggestion?: unknown; error?: unknown };
    const view = readSuggestion(body.suggestion, patientId);
    if (res.ok) return { ok: true, view };
    const error = typeof body.error === 'string' && body.error.length <= 200 ? body.error : SUGGEST_NOW_PROBLEM;
    return { ok: false, error, view };
  } catch {
    return { ok: false, error: SUGGEST_NOW_PROBLEM, view: { patientId, state: 'none' } };
  }
}

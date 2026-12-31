// apps/mobile/src/services/demoSampleIntake.ts
//
// The demo's "Send sample Arabic intake" (Gxza Health demo, ORG24; docs/features/demo-per-visitor.md):
// a demo visitor's own account asks the server for five made-up patients who write in Gaza
// Arabic, in their own space, and MedGemma reads them at once. POST SAMPLE_INTAKE_ROUTE with the
// Bearer token and an empty body; the answer is SampleIntakeAnswer. The new patients reach the
// phone by sync. The web's half is apps/web/components/demo/SampleIntakeStrip.tsx.

import { SAMPLE_INTAKE_ROUTE, SAMPLE_INTAKE_TEXT, type SampleIntakeAnswer } from '@firstline/shared/demo';

const SEND_TIMEOUT_MS = 30_000;

/** The web strip's sentence when the server gave none of its own. */
export const SAMPLE_INTAKE_PROBLEM = 'The sample intake could not be sent';

export type SampleIntakeResult = { ok: true; answer: SampleIntakeAnswer; text: string } | { ok: false; text: string };

export interface SampleIntakeDeps {
  baseUrl: () => string;
  token: () => string | null;
  fetch: typeof fetch;
}

function defaultDeps(): SampleIntakeDeps {
  // Loaded when used: the dashboard is drawn by suites that mock little.
  const { getBaseUrl } = require('../config') as typeof import('../config');
  const { TokenStorage } = require('./TokenStorage') as typeof import('./TokenStorage');
  return { baseUrl: getBaseUrl, token: () => TokenStorage.getAuthToken(), fetch: (...args) => fetch(...args) };
}

/** The 200 answer read with care; null for anything else. */
export function readSampleIntakeAnswer(body: unknown): SampleIntakeAnswer | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  if (o.ok !== true || !Array.isArray(o.patientIds)) return null;
  return {
    ok: true,
    patientIds: o.patientIds.filter((x): x is string => typeof x === 'string'),
    medgemmaAsked: o.medgemmaAsked === true,
    message: typeof o.message === 'string' && o.message.length <= 300 ? o.message : '',
  };
}

/** Send it. Never throws: the line to show, the server's own when it has one. */
export async function sendSampleIntake(deps: SampleIntakeDeps = defaultDeps()): Promise<SampleIntakeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  let res: Response;
  try {
    const token = deps.token();
    res = await deps.fetch(`${deps.baseUrl().trim().replace(/\/+$/, '')}${SAMPLE_INTAKE_ROUTE}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: '{}',
      signal: controller.signal,
    });
  } catch {
    return { ok: false, text: SAMPLE_INTAKE_PROBLEM };
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  if (!res.ok) {
    const error = typeof body?.error === 'string' && body.error.length <= 300 ? body.error : SAMPLE_INTAKE_PROBLEM;
    return { ok: false, text: error };
  }
  const answer = readSampleIntakeAnswer(body);
  if (!answer) return { ok: false, text: SAMPLE_INTAKE_PROBLEM };
  return { ok: true, answer, text: answer.message || SAMPLE_INTAKE_TEXT.sent(answer.patientIds.length, answer.medgemmaAsked) };
}

/** After a send the list and MedGemma's marks are read again this often, for this long (web: same). */
export const SAMPLE_FOLLOW_MS = 15_000;
export const SAMPLE_FOLLOW_FOR_MS = 4 * 60_000;

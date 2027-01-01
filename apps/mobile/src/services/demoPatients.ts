// apps/mobile/src/services/demoPatients.ts
//
// The demo's "Add demo patients" on the phone (Kyle's DP1-DP5; docs/features/demo-mode-contract.md,
// section 9; the web's half is apps/web/components/demo/AddDemoPatients.tsx): a demo visitor's own
// account reads what a tap would do (GET ADD_DEMO_PATIENTS_ROUTE: the kind, the remembered language,
// how many are left) and adds 5 made-up patients from the pool (POST { language, count }); MedGemma
// then reads them. The new patients reach the phone by sync. Answers are read with the shared
// readers, so the two clients can't read them differently.

import {
  ADD_DEMO_PATIENTS_COUNT,
  ADD_DEMO_PATIENTS_ROUTE,
  ADD_DEMO_PATIENTS_TEXT,
  readAddDemoPatientsAnswer,
  readDemoPatientsState,
  type AddDemoPatientsAnswer,
  type DemoPatientsState,
} from '@firstline/shared/demo';

const TIMEOUT_MS = 30_000;

export type AddDemoPatientsResult =
  | { ok: true; answer: AddDemoPatientsAnswer; text: string }
  | { ok: false; text: string; status: number; body: unknown };

export interface DemoPatientsDeps {
  baseUrl: () => string;
  token: () => string | null;
  fetch: typeof fetch;
}

function defaultDeps(): DemoPatientsDeps {
  // Loaded when used: the dashboard is drawn by suites that mock little.
  const { getBaseUrl } = require('../config') as typeof import('../config');
  const { TokenStorage } = require('./TokenStorage') as typeof import('./TokenStorage');
  return { baseUrl: getBaseUrl, token: () => TokenStorage.getAuthToken(), fetch: (...args) => fetch(...args) };
}

async function call(deps: DemoPatientsDeps, init: { method: 'GET' } | { method: 'POST'; body: string }): Promise<{ status: number; body: unknown } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const token = deps.token();
    const res = await deps.fetch(`${deps.baseUrl().trim().replace(/\/+$/, '')}${ADD_DEMO_PATIENTS_ROUTE}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: controller.signal,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** What a tap would do now; null when it can't be read (the button still works). */
export async function readDemoPatients(deps: DemoPatientsDeps = defaultDeps()): Promise<DemoPatientsState | null> {
  const res = await call(deps, { method: 'GET' });
  return res && res.status === 200 ? readDemoPatientsState(res.body) : null;
}

/** Add them. Never throws: the line to show, the server's own when it has one. */
export async function addDemoPatients(language: string | null, deps: DemoPatientsDeps = defaultDeps()): Promise<AddDemoPatientsResult> {
  const res = await call(deps, {
    method: 'POST',
    body: JSON.stringify({ ...(language ? { language } : {}), count: ADD_DEMO_PATIENTS_COUNT }),
  });
  if (!res) return { ok: false, text: ADD_DEMO_PATIENTS_TEXT.problem, status: 0, body: null };
  const answer = res.status === 200 ? readAddDemoPatientsAnswer(res.body) : null;
  if (!answer) {
    const error = (res.body as { error?: unknown } | null)?.error;
    const text = typeof error === 'string' && error.length <= 300 ? error : ADD_DEMO_PATIENTS_TEXT.problem;
    return { ok: false, text, status: res.status, body: res.body };
  }
  return { ok: true, answer, text: answer.message || ADD_DEMO_PATIENTS_TEXT.added(answer.patientIds.length, answer.medgemmaAsked, answer.kind) };
}

/** After an add the list and MedGemma's marks are read again this often, for this long (web: same). */
export const DEMO_PATIENTS_FOLLOW_MS = 15_000;
export const DEMO_PATIENTS_FOLLOW_FOR_MS = 4 * 60_000;

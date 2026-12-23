// apps/mobile/src/services/demoWizardCalls.ts
//
// What the demo's entry wizard and the Profile box ask a demo server, beside the entry itself
// (AuthService.demoSession) and "Leave the demo" (services/demoVisitor.ts):
//
//   POST /api/demo/visitor  { visitor }      does the server know this phone's visitor id?
//   POST /api/demo/me       { adminRights }  give or take the signed-in visitor's admin rights
//
// and where the phone keeps "Same as last time". Each request sends one closed field and
// nothing else (docs/features/specialties-and-demo-entry, "What the server offers"). The
// web's half is apps/web/components/demo/demoCalls.ts; a test keeps the sentences the same.

import type { DemoVisitorAnswer } from '@firstline/shared/demo';
import { storage } from '../utils/storage';
import {
  ACCOUNT_BOX_PROBLEMS,
  REMEMBERED_CHOICE_KEY,
  readVisitorAnswer,
  type ChoiceStore,
} from '../utils/demoWizard';
import { demoVisitorId } from './demoVisitor';
import { sessionEvents } from './sessionEvents';
import { TokenStorage } from './TokenStorage';

const VISITOR_TIMEOUT_MS = 6_000;
const RIGHTS_TIMEOUT_MS = 10_000;

const trimmed = (baseUrl: string) => baseUrl.trim().replace(/\/+$/, '');

async function postJson(url: string, body: unknown, timeoutMs: number, token?: string | null): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

/** What the wizard learns about this phone's own demo account before it draws anything. */
export type DemoVisitorCheck =
  /** The server knows the id this phone keeps: "Welcome back". */
  | { known: true; visitor: Extract<DemoVisitorAnswer, { known: true }> }
  /**
   * It does not, or this phone keeps no id (then nothing was asked), or the question could
   * not be asked (`reached` false: no connection, or an answer that is not one). The wizard
   * asks its questions in every such case, which always works.
   */
  | { known: false; reached: boolean };

/**
 * Does the server know this phone (POST /api/demo/visitor)? Only the id the phone keeps for
 * this server is sent. Never throws, and waits a few seconds at most.
 */
export async function askDemoVisitor(baseUrl: string): Promise<DemoVisitorCheck> {
  const visitor = demoVisitorId(baseUrl);
  if (!visitor) return { known: false, reached: true };
  try {
    const response = await postJson(`${trimmed(baseUrl)}/api/demo/visitor`, { visitor }, VISITOR_TIMEOUT_MS);
    if (!response.ok) return { known: false, reached: false };
    const answer = readVisitorAnswer(await response.json());
    return answer ? { known: true, visitor: answer } : { known: false, reached: true };
  } catch (error) {
    console.warn('[Demo] Could not ask about this visitor:', error instanceof Error ? error.name : 'unknown error');
    return { known: false, reached: false };
  }
}

export type OwnRightsResult = { ok: true; adminRights: boolean } | { ok: false; error: string };

/**
 * Give or take the admin rights of the signed-in visitor's own demo account
 * (POST /api/demo/me). The account is the session's: nothing in the request names one. The
 * caller then reads its rights from the server again (useAuth().refreshRights): what the phone
 * stored at sign-in is stale after this. Never throws.
 */
export async function setOwnDemoAdminRights(baseUrl: string, adminRights: boolean): Promise<OwnRightsResult> {
  let response: Response;
  try {
    response = await postJson(
      `${trimmed(baseUrl)}/api/demo/me`,
      { adminRights },
      RIGHTS_TIMEOUT_MS,
      TokenStorage.getAuthToken(),
    );
  } catch {
    return { ok: false, error: ACCOUNT_BOX_PROBLEMS.noConnection };
  }
  let body: { ok?: unknown; adminRights?: unknown; error?: unknown } | null = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (response.ok && body?.ok === true && typeof body.adminRights === 'boolean') {
    return { ok: true, adminRights: body.adminRights };
  }
  // Refused as not signed in: AuthContext asks the server about the session, as for any request.
  if (response.status === 401) sessionEvents.emitUnauthorized();
  return {
    ok: false,
    error: typeof body?.error === 'string' && body.error ? body.error : ACCOUNT_BOX_PROBLEMS.refused,
  };
}

/**
 * Where this phone keeps the choices it entered a demo with last: the app's plain store, one
 * entry per demo server. Three plain choices and nothing that finds an account
 * (utils/demoWizard.ts, REMEMBERED_CHOICE_KEY). "Leave the demo" and "Start fresh" keep them:
 * they are offered as "Same as last time" exactly when the server no longer knows this phone.
 */
export function demoChoiceStore(baseUrl: string): ChoiceStore {
  const key = (name: string) => `${name}:${trimmed(baseUrl).toLowerCase()}`;
  return {
    getItem: (name) => {
      try {
        return storage.getString(key(name)) ?? null;
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      if (name !== REMEMBERED_CHOICE_KEY) return;
      storage.set(key(name), value);
    },
  };
}

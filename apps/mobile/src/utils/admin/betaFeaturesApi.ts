// apps/mobile/src/utils/admin/betaFeaturesApi.ts
// The admin calls behind the phone's Beta features section (anesthesia plan D21, D22): the list
// of beta features with their switches, switching one, and choosing the table of local
// anesthetic limits. Pure: the fetch, the address and the token come in, so this is tested
// without the app.
//
//   GET  /api/admin/GET/beta-features                 → BetaFeaturesResponse
//   POST /api/admin/POST/beta-features  {key, enabled} → BetaFeaturesResponse
//   POST /api/anesthesia/limit-table    {id, tableId, ownRows} → LimitTableResponse
//
// The server decides who may do this (admins) and answers in a sentence when it refuses.
import type { BetaFeatureState, BetaFeaturesResponse, SetBetaFeatureRequest } from '@firstline/shared/beta-features';
import {
  LIMIT_TABLE_IDS,
  formatClock,
  formatDay,
  readOwnRows,
  type LimitSettings,
  type LimitTableChoiceInput,
  type LimitTableResponse,
} from '@firstline/shared/anesthesia';

export interface AdminCallDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Turns "/admin/GET/beta-features" into the server's full address. */
  apiUrl: (endpoint: string) => string;
  /** The signed-in account's token, or null. */
  token: string | null;
}

/** The sentence a refusal carries: `message` on admin routes, `error` on the anesthesia ones. */
export function refusalText(status: number, bodyText: string): string {
  try {
    const body = JSON.parse(bodyText) as { message?: unknown; error?: unknown } | null;
    const sentence = body && (typeof body.message === 'string' ? body.message : typeof body.error === 'string' ? body.error : '');
    if (sentence) return sentence;
  } catch {
    // Not JSON: fall through to the plain line.
  }
  if (status === 401) return 'Sign in again to change this.';
  if (status === 403) return 'Only an admin can change this.';
  return `The server did not accept it (${status}).`;
}

async function call<T>(deps: AdminCallDeps, endpoint: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (deps.token) headers.Authorization = `Bearer ${deps.token}`;
  const response = await deps.fetch(deps.apiUrl(endpoint), {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(refusalText(response.status, await response.text()));
  return (await response.json()) as T;
}

function featuresOf(response: BetaFeaturesResponse | null | undefined): BetaFeatureState[] {
  return Array.isArray(response?.features) ? response.features : [];
}

export async function loadBetaFeatures(deps: AdminCallDeps): Promise<BetaFeatureState[]> {
  return featuresOf(await call<BetaFeaturesResponse>(deps, '/admin/GET/beta-features'));
}

export async function setBetaFeature(deps: AdminCallDeps, request: SetBetaFeatureRequest): Promise<BetaFeatureState[]> {
  return featuresOf(await call<BetaFeaturesResponse>(deps, '/admin/POST/beta-features', request));
}

/**
 * What goes to the server for a choice of limit table. The organization's own rows travel only
 * with the "own" choice, as typed; a published table or "off" sends none.
 */
export function limitChoiceInput(settings: LimitSettings, id: string): LimitTableChoiceInput {
  const tableId = LIMIT_TABLE_IDS.find((t) => t === settings.tableId) ?? null;
  return { id, tableId, ownRows: tableId === 'own' ? settings.ownRows : [] };
}

/** Why a choice can't be saved yet, or null. Only the "own" table can be incomplete. */
export function limitChoiceProblem(settings: LimitSettings): string | null {
  if (settings.tableId !== 'own') return null;
  const own = readOwnRows(settings.ownRows);
  if (own.errors.length > 0) return own.errors[0];
  if (own.rows.length === 0) return 'Your own table needs at least one complete row.';
  return null;
}

export async function saveLimitChoice(deps: AdminCallDeps, settings: LimitSettings, id: string): Promise<LimitTableResponse> {
  return call<LimitTableResponse>(deps, '/anesthesia/limit-table', limitChoiceInput(settings, id));
}

/** "Switched on by Amira Haddad on 19 Dec 2026, 14:05", or "Never switched on." */
export function lastChangeLine(feature: Pick<BetaFeatureState, 'enabled' | 'changedAt' | 'changedByName'>): string {
  if (!feature.changedAt || Number.isNaN(new Date(feature.changedAt).getTime())) return 'Never switched on.';
  const who = feature.changedByName ? ` by ${feature.changedByName}` : '';
  return `Switched ${feature.enabled ? 'on' : 'off'}${who} on ${formatDay(feature.changedAt)}, ${formatClock(feature.changedAt)}`;
}

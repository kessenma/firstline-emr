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
import {
  ALWAYS_ON_IN_DEMO_NOTE,
  isAlwaysOnInDemo,
  type BetaFeatureState,
  type BetaFeaturesResponse,
  type SetBetaFeatureRequest,
} from '@firstline/shared/beta-features';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import {
  LIMIT_TABLE_IDS,
  formatClock,
  formatDay,
  surgeryClearanceOr,
  type ClearanceSettingResponse,
  type LimitSettings,
  type LimitTableChoiceInput,
  type LimitTableResponse,
  type ListChangesResponse,
  type SurgeryClearanceRule,
} from '@firstline/shared/anesthesia';
import { serverAnswerError } from '../logSafe';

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
  if (!response.ok) throw serverAnswerError(refusalText(response.status, await response.text()), response.status);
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
 * with the "own" choice, as typed; a published table or "off" sends none. Whether a choice may
 * be saved at all is `limitChoiceProblem` in @firstline/shared/anesthesia (limitChoiceSave.ts).
 */
export function limitChoiceInput(settings: LimitSettings, id: string): LimitTableChoiceInput {
  const tableId = LIMIT_TABLE_IDS.find((t) => t === settings.tableId) ?? null;
  return { id, tableId, ownRows: tableId === 'own' ? settings.ownRows : [] };
}

export async function saveLimitChoice(deps: AdminCallDeps, settings: LimitSettings, id: string): Promise<LimitTableResponse> {
  return call<LimitTableResponse>(deps, '/anesthesia/limit-table', limitChoiceInput(settings, id));
}

// ── The anesthesia record's two settings (admin parity M5b), as the web's section ──
//
//   GET  /api/anesthesia/clearance-setting            → ClearanceSettingResponse
//   POST /api/anesthesia/clearance-setting  {rule}    → ClearanceSettingResponse
//   GET  /api/anesthesia/list-changes?list=drug_list  → ListChangesResponse; `about.leadsMayChange`
//        is the leads' switch as the server says it stands (the web reads it there too)
//   POST /api/admin/POST/org-profile  {anesthesiaLeadsEditLists} → saves the switch
//
// Both are refused on a demo by the server; the screen locks them there as the web does.

export async function loadClearanceSetting(deps: AdminCallDeps): Promise<ClearanceSettingResponse> {
  const answer = await call<ClearanceSettingResponse>(deps, '/anesthesia/clearance-setting');
  return { rule: surgeryClearanceOr(answer?.rule), applied: answer?.applied === true };
}

export async function saveClearanceSetting(deps: AdminCallDeps, rule: SurgeryClearanceRule): Promise<ClearanceSettingResponse> {
  const answer = await call<ClearanceSettingResponse>(deps, '/anesthesia/clearance-setting', { rule });
  return { rule: surgeryClearanceOr(answer?.rule), applied: answer?.applied === true };
}

/** The leads' switch as the server says it stands; null when that can't be read. */
export async function loadLeadsSwitch(deps: AdminCallDeps): Promise<boolean | null> {
  try {
    const answer = await call<ListChangesResponse>(deps, '/anesthesia/list-changes?list=drug_list');
    const on = answer?.about?.leadsMayChange;
    return typeof on === 'boolean' ? on : null;
  } catch {
    return null;
  }
}

/** Saves the switch, then reads it back from the server (never kept on the phone). */
export async function saveLeadsSwitch(deps: AdminCallDeps, on: boolean): Promise<boolean | null> {
  await call(deps, '/admin/POST/org-profile', { anesthesiaLeadsEditLists: on });
  return loadLeadsSwitch(deps);
}

/** The line after the clearance setting is saved (the web's toast). */
export const CLEARANCE_SAVED =
  'The clearances needed before surgery are changed for everyone. It can take a minute to reach other screens.';

const INTRO_WHAT = 'Built, and still being tried.';
const INTRO_SWITCHING =
  'Each one is off until an admin switches it on, for the whole organization. Switching one off hides it; nothing recorded is removed.';

/**
 * The lines above the list. On a demo the switches are locked, so the sentences about switching
 * are left out (the web's section does the same).
 */
export function betaFeaturesIntro(demo: boolean): string {
  return demo ? INTRO_WHAT : `${INTRO_WHAT} ${INTRO_SWITCHING}`;
}

/**
 * The line under a feature on a demo, in place of who switched it last: why its switch cannot
 * be moved. The same two sentences as the web's section.
 */
export function demoSwitchLine(feature: Pick<BetaFeatureState, 'key' | 'enabled'>): string {
  return feature.enabled && isAlwaysOnInDemo(feature.key) ? ALWAYS_ON_IN_DEMO_NOTE : DEMO_BLOCKED_MESSAGE;
}

/** "Switched on by Amira Haddad on 19 Dec 2026, 14:05", or "Never switched on." */
export function lastChangeLine(feature: Pick<BetaFeatureState, 'enabled' | 'changedAt' | 'changedByName'>): string {
  if (!feature.changedAt || Number.isNaN(new Date(feature.changedAt).getTime())) return 'Never switched on.';
  const who = feature.changedByName ? ` by ${feature.changedByName}` : '';
  return `Switched ${feature.enabled ? 'on' : 'off'}${who} on ${formatDay(feature.changedAt)}, ${formatClock(feature.changedAt)}`;
}

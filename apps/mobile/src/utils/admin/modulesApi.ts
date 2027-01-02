// apps/mobile/src/utils/admin/modulesApi.ts
// The admin calls behind the phone's Modules section (docs/features/org-modules/README.md,
// Phase 1), the same routes as the web's section, and its few lines of wording. Pure: the fetch,
// the address and the token come in, so this is tested without the app.
//
//   GET  /api/admin/GET/modules                    → ModulesAdminResponse
//   POST /api/admin/POST/modules  {key, enabled}    → ModulesAdminResponse   (one switch)
//   POST /api/admin/POST/modules  {preset}          → ModulesAdminResponse   (a preset)
//
// The server decides who may do this (admins), refuses both on a demo, and answers in a sentence
// when it refuses. What a preset changes is worded in @firstline/shared/modules (presetEffects).
import {
  moduleChangeLine,
  type ModulePresetKey,
  type ModuleSwitchState,
  type ModulesAdminResponse,
} from '@firstline/shared/modules';
import { formatClock, formatDay } from '@firstline/shared/anesthesia';
import { serverAnswerError } from '../logSafe';
import { refusalText, type AdminCallDeps } from './betaFeaturesApi';

async function call(deps: AdminCallDeps, endpoint: string, body?: unknown): Promise<ModulesAdminResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (deps.token) headers.Authorization = `Bearer ${deps.token}`;
  const response = await deps.fetch(deps.apiUrl(endpoint), {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw serverAnswerError(refusalText(response.status, await response.text()), response.status);
  return modulesAnswer(await response.json());
}

/** The server's answer with every list present, so a screen never meets a missing one. */
export function modulesAnswer(raw: unknown): ModulesAdminResponse {
  const r = (raw ?? {}) as Partial<ModulesAdminResponse>;
  return {
    modules: Array.isArray(r.modules) ? r.modules : [],
    preset: r.preset ?? null,
    workStyle: r.workStyle ?? 'missions',
    missionWord: r.missionWord ?? 'mission',
    specialtyFields: Array.isArray(r.specialtyFields) ? r.specialtyFields : [],
  };
}

export function loadModules(deps: AdminCallDeps): Promise<ModulesAdminResponse> {
  return call(deps, '/admin/GET/modules');
}

export function setModule(deps: AdminCallDeps, key: string, enabled: boolean): Promise<ModulesAdminResponse> {
  return call(deps, '/admin/POST/modules', { key, enabled });
}

export function applyPreset(deps: AdminCallDeps, preset: ModulePresetKey): Promise<ModulesAdminResponse> {
  return call(deps, '/admin/POST/modules', { preset });
}

const INTRO_WHAT = 'Parts of Firstline your organization switches on or off as a whole.';
const INTRO_SWITCHING =
  "A switch changes it for everyone, on the web and in the app. Switching a module off hides its screens, menus, notices and reminders; nothing recorded is removed, and switching it back on brings everything back.";

/** The line above the switches. On a demo the sentences about switching are left out (as on the web). */
export function modulesIntro(demo: boolean): string {
  return demo ? INTRO_WHAT : `${INTRO_WHAT} ${INTRO_SWITCHING}`;
}

/** "Switched off by Amira Haddad on 3 Jan 2027, 14:05", or "Never switched. On by default." */
export function moduleLastChange(m: Pick<ModuleSwitchState, 'enabled' | 'changedAt' | 'changedByName' | 'defaultOn'>): string {
  return moduleChangeLine(m, (iso) => `${formatDay(iso)}, ${formatClock(iso)}`);
}

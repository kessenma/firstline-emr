// packages/shared/src/modules/admin.ts
// Admin → Modules (docs/features/org-modules/README.md, Phase 1, D2, D3, D18): what the admin
// section shows and sends, on the web and on the phone. Pure, so both clients and the server
// word a preset's changes the same way.
//
//   GET  /api/admin/GET/modules                          → ModulesAdminResponse   (admins)
//   POST /api/admin/POST/modules  body {key, enabled}    → ModulesAdminResponse   (admins; switch)
//   POST /api/admin/POST/modules  body {preset}          → ModulesAdminResponse   (admins; preset)
//
// Both POST forms are refused on a demo. A preset only fills things in: module switches,
// specialty fields in use (fields this server doesn't have are skipped), the work style and the
// suggested word for "mission". It never deletes, never touches what people and patients
// already hold, and leaves Beta modules (the anesthesia record) to Beta features.
//
// index.ts re-exports this file and this file imports index.ts: read its values only inside
// functions, never at the top level.

import type { MissionWordKey, WorkStyle } from '../org/workStyle';
import { MISSION_WORDS } from '../org/workStyle';
import {
  MODULES,
  MODULE_PRESETS,
  isModuleKey,
  isModulePresetKey,
  modulePreset,
  orgModule,
  presetSwitches,
  type ModuleKey,
  type ModulePresetKey,
  type OrgModule,
} from './index';

/** One module as the admin section shows it. */
export interface ModuleSwitchState {
  key: ModuleKey;
  title: string;
  description: string;
  beta: boolean;
  requires: readonly string[];
  defaultOn: boolean;
  /**
   * Its own switch: the stored module switch (no row: the default), or for a Beta module its
   * Beta switch.
   */
  enabled: boolean;
  /** Counts as on: its switch is on and every module it needs is on. */
  on: boolean;
  /** Who last switched it, and when (ISO). Null while nobody has (it reads as its default). */
  changedAt: string | null;
  changedById: string | null;
  changedByName: string | null;
}

/** A specialty field as the preset sees it (`specialty_fields`). */
export interface ModulesSpecialtyField {
  key: string;
  name: string;
  inUse: boolean;
  /** Carries the Beta mark (Anesthesia, Mental health). Absent from older servers. */
  beta?: boolean;
  /** Its specialties that are not retired, in order. Absent from older servers. */
  specialties?: string[];
}

export interface ModulesAdminResponse {
  modules: ModuleSwitchState[];
  /** The preset last applied; null = never chosen (the organization works as Surgical missions). */
  preset: ModulePresetKey | null;
  workStyle: WorkStyle;
  missionWord: MissionWordKey;
  /** The specialty fields this server has (not `unsorted`), in their order. */
  specialtyFields: ModulesSpecialtyField[];
}

export type ModulesPostRequest =
  | { key: string; enabled: boolean }
  | { preset: string }
  | { field: string; inUse: boolean };

export type ModulesPost =
  | { kind: 'switch'; key: ModuleKey; enabled: boolean }
  | { kind: 'preset'; preset: ModulePresetKey }
  | { kind: 'field'; field: string; inUse: boolean };

/**
 * Reads a POST body: a switch of a module with its own switch, a preset, or a specialty field
 * marked in use or not (the "Specialty fields in use" card; the server checks the field exists).
 */
export function validateModulesPost(body: unknown): { ok: true; value: ModulesPost } | { ok: false; error: string } {
  const b = body as { key?: unknown; enabled?: unknown; preset?: unknown; field?: unknown; inUse?: unknown } | null;
  if (!b || typeof b !== 'object') return { ok: false, error: 'Send a module and on or off, or a preset.' };
  if ('preset' in b) {
    if (!isModulePresetKey(b.preset)) return { ok: false, error: 'This server does not know that preset.' };
    return { ok: true, value: { kind: 'preset', preset: b.preset } };
  }
  if ('field' in b) {
    if (typeof b.field !== 'string' || b.field.trim() === '' || b.field.length > 64) {
      return { ok: false, error: 'This server does not know that specialty field.' };
    }
    if (typeof b.inUse !== 'boolean') return { ok: false, error: 'Say whether the field is in use.' };
    return { ok: true, value: { kind: 'field', field: b.field, inUse: b.inUse } };
  }
  if (!isModuleKey(b.key)) return { ok: false, error: 'This server does not know that module.' };
  if (orgModule(b.key)?.beta) {
    return { ok: false, error: `${orgModule(b.key)!.title} is switched in Beta features.` };
  }
  if (typeof b.enabled !== 'boolean') return { ok: false, error: 'Say whether the module is on or off.' };
  return { ok: true, value: { kind: 'switch', key: b.key, enabled: b.enabled } };
}

// ── Words ────────────────────────────────────────────────────────────────────────────────────

/** How each work style reads on the admin screen (programs plan D5). */
export const WORK_STYLE_LABELS: Readonly<Record<WorkStyle, string>> = {
  missions: 'Missions (trips with dates)',
  programs: 'Ongoing programs',
  both: 'Missions and programs',
};

/** "This organization: Telehealth", or the line while no preset was ever chosen. */
export function presetLine(preset: ModulePresetKey | null): string {
  const p = preset ? modulePreset(preset) : undefined;
  return p
    ? `This organization: ${p.title}`
    : 'No preset chosen yet. The organization works as Surgical missions, as Firstline always has.';
}

/**
 * The word a preset suggests for "mission", given the word in use. A word one of the presets
 * suggests (Mission, Program) follows the preset; a word an admin picked by hand from the
 * longer list (Project, Deployment, Service) stays.
 */
export function presetMissionWord(preset: ModulePresetKey, current: MissionWordKey): MissionWordKey {
  const suggested = MODULE_PRESETS.map((p) => p.missionWord as MissionWordKey);
  return suggested.includes(current) ? (modulePreset(preset)!.missionWord as MissionWordKey) : current;
}

/** What a preset fills in, as the server will write it (fields the server lacks are left out). */
export interface PresetPlan {
  switches: { key: ModuleKey; enabled: boolean }[];
  /** Field keys to mark in use / not in use, only fields the server has. */
  fieldsInUse: string[];
  fieldsNotInUse: string[];
  workStyle: WorkStyle;
  missionWord: MissionWordKey;
}

export function presetPlan(
  preset: ModulePresetKey,
  current: { specialtyFields: readonly ModulesSpecialtyField[]; missionWord: MissionWordKey },
): PresetPlan {
  const p = modulePreset(preset)!;
  const has = (key: string) => current.specialtyFields.some((f) => f.key === key);
  return {
    switches: presetSwitches(preset),
    fieldsInUse: p.specialtyFields.inUse.filter(has),
    fieldsNotInUse: p.specialtyFields.notInUse.filter(has),
    workStyle: p.workStyle as WorkStyle,
    missionWord: presetMissionWord(preset, current.missionWord),
  };
}

/** One line of what a preset sets, for the list beside each choice. */
export interface PresetEffect {
  /** "Surgery and theatre", "Specialty fields in use", "Work style", "Word for a mission". */
  what: string;
  /** What the preset sets it to. */
  to: string;
  /** What it is now, when that differs (null: no change). */
  from: string | null;
}

const fieldNames = (keys: readonly string[], fields: readonly ModulesSpecialtyField[]): string =>
  keys.length === 0 ? 'None' : keys.map((k) => fields.find((f) => f.key === k)?.name ?? k).join(', ');

/**
 * What a preset sets, line by line, each with what it is now when that would change. Shown
 * beside each choice and again before the admin confirms.
 */
export function presetEffects(preset: ModulePresetKey, current: ModulesAdminResponse): PresetEffect[] {
  const plan = presetPlan(preset, current);
  const effects: PresetEffect[] = [];
  for (const s of plan.switches) {
    const m = current.modules.find((x) => x.key === s.key);
    const title = orgModule(s.key)!.title;
    const now = m ? m.enabled : orgModule(s.key)!.defaultOn;
    effects.push({ what: title, to: s.enabled ? 'On' : 'Off', from: now === s.enabled ? null : now ? 'On' : 'Off' });
  }
  const inUseNow = current.specialtyFields.filter((f) => f.inUse).map((f) => f.key);
  const inUseAfter = current.specialtyFields
    .filter((f) => (plan.fieldsInUse.includes(f.key) ? true : plan.fieldsNotInUse.includes(f.key) ? false : f.inUse))
    .map((f) => f.key);
  const same = inUseNow.length === inUseAfter.length && inUseNow.every((k) => inUseAfter.includes(k));
  effects.push({
    what: 'Specialty fields in use',
    to: fieldNames(inUseAfter, current.specialtyFields),
    from: same ? null : fieldNames(inUseNow, current.specialtyFields),
  });
  effects.push({
    what: 'Work style',
    to: WORK_STYLE_LABELS[plan.workStyle],
    from: plan.workStyle === current.workStyle ? null : WORK_STYLE_LABELS[current.workStyle],
  });
  effects.push({
    what: 'Word for a mission',
    to: MISSION_WORDS[plan.missionWord].one,
    from: plan.missionWord === current.missionWord ? null : MISSION_WORDS[current.missionWord].one,
  });
  return effects;
}

/** "Surgery and theatre: On → Off" or "Work style: Ongoing programs". */
export function presetEffectLine(effect: PresetEffect): string {
  return effect.from === null ? `${effect.what}: ${effect.to}` : `${effect.what}: ${effect.from} → ${effect.to}`;
}

/** The lines under every preset choice: what a preset never does. */
export const PRESET_NEVER_LINES = [
  'Nothing is deleted. Switched-off parts keep their data and come back when switched on.',
  'Specialties people and patients already hold stay.',
  'The anesthesia record stays as it is in Beta features.',
] as const;

/** The line under a Beta module: where it is switched. */
export function betaModuleLine(m: Pick<OrgModule, 'requires'>): string {
  const needs = m.requires.map((r) => orgModule(r)?.title).filter(Boolean);
  return needs.length
    ? `Switch it in Beta features. It needs ${needs.join(' and ')} on.`
    : 'Switch it in Beta features.';
}

/** "Switched off by Amira Haddad on 3 Jan 2027, 14:05", or the line while it was never switched. */
export function moduleChangeLine(
  m: Pick<ModuleSwitchState, 'enabled' | 'changedAt' | 'changedByName' | 'defaultOn'>,
  format: (iso: string) => string,
): string {
  if (!m.changedAt || Number.isNaN(new Date(m.changedAt).getTime())) {
    return m.defaultOn ? 'Never switched. On by default.' : 'Never switched. Off by default.';
  }
  const who = m.changedByName ? ` by ${m.changedByName}` : '';
  return `Switched ${m.enabled ? 'on' : 'off'}${who} on ${format(m.changedAt)}`;
}

/**
 * The modules with their own switch, in list order. A function, not a constant: index.ts
 * re-exports this file, so its values are read only when called.
 */
export function switchedModules(): ModuleKey[] {
  return (MODULES as readonly OrgModule[]).filter((m) => !m.beta).map((m) => m.key as ModuleKey);
}

// ── Specialty fields in use (Phase 4, until the specialties plan's admin section, T2) ────────

/** The card under the modules: which specialty fields the pickers offer. */
export const SPECIALTY_FIELDS_CARD = {
  title: 'Specialty fields in use',
  description:
    'The pickers offer the specialties of the fields in use. Switching a field off keeps the specialties people and patients already hold.',
} as const;

/** "Family medicine, Internal medicine, …", or the line for a field without names. */
export function specialtyFieldNamesLine(field: Pick<ModulesSpecialtyField, 'specialties'>): string {
  const names = field.specialties ?? [];
  return names.length > 0 ? names.join(', ') : 'No specialties yet.';
}

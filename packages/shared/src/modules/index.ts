// packages/shared/src/modules/index.ts
// Organisation modules (docs/features/org-modules/README.md, D1, D2, D10, D17, D18): parts of
// the app an organization switches on or off as a whole. Off hides the module's screens, menus,
// notices and reminders; its data stays, and everything comes back when it is switched on.
//
// One list for the server, the web app and the phone, beside the Beta list
// (`@firstline/shared/beta-features`). The defaults are the opposite of Beta features: a module
// nobody has switched reads as its default, and the defaults are today's app (surgery on). The
// server tells clients which modules are on in `modules` of GET /api/org/profile; a profile
// without `modules` means the defaults.
//
// Patient messaging channels (Telegram today) are core, not modules (D17): no channel key here.

import { ANESTHESIA_RECORD_FEATURE, FEATURE_OFF_CODE } from '../beta-features';
import type { MissionWordKey, WorkStyle } from '../org/workStyle';

// Admin → Modules (Phase 1): the admin section's answer, the POST forms and a preset's effects.
export * from './admin';

export interface OrgModule {
  /** Stored as the module's switch key and sent in the organization profile. Never renamed. */
  key: string;
  title: string;
  /** One line for the admin screen: what the module shows to staff. */
  description: string;
  /** On when nobody has switched it (no stored switch). */
  defaultOn: boolean;
  /** Modules that must be on for this one to count as on. */
  requires: readonly string[];
  /**
   * Carries the Beta mark. Its switch stays in Beta features (`org_feature_flags`, key = the
   * module key), not in the module switches: on = its Beta switch on and every required module on.
   */
  beta: boolean;
}

export const SURGERY_MODULE = 'surgery';
export const ANESTHESIA_RECORD_MODULE = ANESTHESIA_RECORD_FEATURE;

/**
 * Add a module in the phase that ships its first screen, so no switch does nothing.
 * Order is the order on screen.
 */
export const MODULES = [
  {
    key: SURGERY_MODULE,
    title: 'Surgery and theatre',
    description:
      'My cases, the Theatre list, case planning, surgical statuses and the clearing step, with their notices and reminders.',
    defaultOn: true,
    requires: [],
    beta: false,
  },
  {
    key: ANESTHESIA_RECORD_MODULE,
    title: 'Anesthesia record',
    description:
      'Keep the anesthesia record of an operation: who is on the case, readings, doses, fluids and steps, then sign it.',
    defaultOn: false,
    requires: [SURGERY_MODULE],
    beta: true,
  },
] as const satisfies readonly OrgModule[];

export type ModuleKey = (typeof MODULES)[number]['key'];

/** The keys of the modules that are on when nobody has switched anything (today's app). */
export const DEFAULT_MODULES: readonly ModuleKey[] = MODULES.filter((m) => m.defaultOn).map(
  (m) => m.key,
);

export function isModuleKey(value: unknown): value is ModuleKey {
  return typeof value === 'string' && MODULES.some((m) => m.key === value);
}

export function orgModule(key: string): OrgModule | undefined {
  return MODULES.find((m) => m.key === key);
}

/** What `modulesOn` and `isModuleOn` read: the organization profile, or the parts they need. */
export interface ModulesSource {
  /** The keys the server says are on. Missing or null: the defaults. */
  modules?: readonly string[] | null;
  /** The Beta switches that are on; Beta modules follow them. */
  betaFeatures?: readonly string[] | null;
}

/**
 * The modules that are on, in list order. Pass the organization profile.
 *
 * - No `modules` (missing or null, or no profile at all): the defaults, today's app.
 * - A module with its own switch: on when `modules` lists it.
 * - A Beta module (the anesthesia record): on when its key is in `betaFeatures`.
 * - Any module whose required modules are not all on is off.
 * - Keys this build doesn't know are ignored.
 */
export function modulesOn(profile: ModulesSource | null | undefined): ModuleKey[] {
  const listed = Array.isArray(profile?.modules) ? (profile!.modules as readonly string[]) : null;
  const beta = Array.isArray(profile?.betaFeatures) ? (profile!.betaFeatures as readonly string[]) : [];
  const switchedOn = (m: OrgModule): boolean => {
    if (m.beta) return beta.includes(m.key);
    return listed ? listed.includes(m.key) : m.defaultOn;
  };
  // A required module comes before the modules that need it in the list (a test checks), so
  // one pass in list order is enough.
  const on: ModuleKey[] = [];
  for (const m of MODULES as readonly OrgModule[]) {
    if (switchedOn(m) && m.requires.every((r) => on.includes(r as ModuleKey))) on.push(m.key as ModuleKey);
  }
  return on;
}

/** Is one module on, going by the organization profile? Same rules as `modulesOn`. */
export function isModuleOn(profile: ModulesSource | null | undefined, key: ModuleKey): boolean {
  return modulesOn(profile).includes(key);
}

/**
 * The modules that are on, worked out from stored switches (one row per module an admin has
 * switched) and the Beta switches that are on. No row: the module's default. Rows for Beta
 * modules and unknown keys are ignored (a Beta module's switch is in Beta features).
 */
export function modulesFromSwitches(
  rows: readonly { key: string; enabled: boolean }[],
  betaFeatures: readonly string[] = [],
): ModuleKey[] {
  const listed = (MODULES as readonly OrgModule[])
    .filter((m) => !m.beta)
    .filter((m) => {
      const row = rows.find((r) => r.key === m.key);
      return row ? row.enabled === true : m.defaultOn;
    })
    .map((m) => m.key);
  return modulesOn({ modules: listed, betaFeatures });
}

// ── Switched off (D10) ───────────────────────────────────────────────────────────────────────

/** What a route answers (HTTP 403) and where an admin switches modules, when a module is off. */
export const MODULE_OFF = {
  /** The code clients already handle for a switched-off Beta feature. */
  code: FEATURE_OFF_CODE,
  /** The admin section where modules are switched. */
  place: 'Modules',
  /** The admin section where a Beta module is switched. */
  betaPlace: 'Beta features',
} as const;

/**
 * The "switched off" sentence for a page or a refused write. Pass the profile to name the module
 * an admin has to switch on first (the anesthesia record needs surgery).
 */
export function moduleOffMessage(key: ModuleKey, profile?: ModulesSource | null): string {
  let m: OrgModule = orgModule(key)!;
  if (profile !== undefined) {
    const on = modulesOn(profile);
    const missing = m.requires.find((r) => !on.includes(r as ModuleKey));
    if (missing) m = orgModule(missing)!;
  }
  const place = m.beta ? MODULE_OFF.betaPlace : MODULE_OFF.place;
  return `${m.title} is switched off for this organization. An admin can switch it on under ${place}.`;
}

// ── Presets (D3, D18) ────────────────────────────────────────────────────────────────────────

/** Stored in `organization_profile.module_preset`. Never renamed. Null there = never chosen. */
export type ModulePresetKey = 'surgical' | 'telehealth' | 'both';

/** The setup checklist question that picks a preset. */
export const MODULE_PRESET_QUESTION = 'What kind of organization is this?';

export interface ModulePreset {
  key: ModulePresetKey;
  title: string;
  /** One line under the title. */
  description: string;
  /**
   * The module switches the preset turns on; every other module with its own switch is turned
   * off. Beta modules are left to Beta features.
   */
  modules: readonly ModuleKey[];
  /**
   * Specialty fields (`specialty_fields.key`) the preset marks in use, and those it marks not in
   * use. Fields named in neither, and fields a server doesn't have yet, are left as they are.
   * Names people and patients already hold stay.
   */
  specialtyFields: { inUse: readonly string[]; notInUse: readonly string[] };
  workStyle: WorkStyle;
  /** The word for "mission" suggested at setup (the admin can pick another). */
  missionWord: MissionWordKey;
}

export const MODULE_PRESETS = [
  {
    key: 'surgical',
    title: 'Surgical missions',
    description: 'Surgical trips and theatre lists. This is how Firstline works today.',
    modules: [SURGERY_MODULE],
    specialtyFields: { inUse: ['orthopedics'], notInUse: [] },
    workStyle: 'missions',
    missionWord: 'mission',
  },
  {
    key: 'telehealth',
    title: 'Telehealth',
    description: 'Care at a distance, with Medicine and mental health specialties and no surgery.',
    modules: [],
    specialtyFields: { inUse: ['medicine', 'mental_health'], notInUse: ['orthopedics'] },
    workStyle: 'programs',
    missionWord: 'program',
  },
  {
    key: 'both',
    title: 'Both',
    description: 'Surgical missions and telehealth programs side by side.',
    modules: [SURGERY_MODULE],
    specialtyFields: { inUse: ['orthopedics', 'medicine', 'mental_health'], notInUse: [] },
    workStyle: 'both',
    missionWord: 'mission',
  },
] as const satisfies readonly ModulePreset[];

/** The preset an organization that never chose one works as (every server today). */
export const DEFAULT_MODULE_PRESET: ModulePresetKey = 'surgical';

export function isModulePresetKey(value: unknown): value is ModulePresetKey {
  return typeof value === 'string' && MODULE_PRESETS.some((p) => p.key === value);
}

export function modulePreset(key: string): ModulePreset | undefined {
  return MODULE_PRESETS.find((p) => p.key === key);
}

/**
 * The module switches a preset sets: every module with its own switch, on or off. Beta modules
 * are not in it (their switch stays in Beta features).
 */
export function presetSwitches(key: ModulePresetKey): { key: ModuleKey; enabled: boolean }[] {
  const preset = modulePreset(key)!;
  return (MODULES as readonly OrgModule[])
    .filter((m) => !m.beta)
    .map((m) => ({ key: m.key as ModuleKey, enabled: preset.modules.includes(m.key as ModuleKey) }));
}

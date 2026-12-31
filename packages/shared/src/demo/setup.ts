// packages/shared/src/demo/setup.ts
//
// "Surgical missions or telehealth?" on the demo (org-modules D14, decided ORG24/ORG25 for the
// Gxza Health demo): the demo server stays "Both", and a visitor's answer narrows only what that
// visitor's web pages and phone show. Telehealth narrows like an organization that picked the
// Telehealth preset (modules/index.ts, MODULE_PRESETS): no surgery (nor what needs it), Medicine
// and mental health specialties in use, orthopedics not, the telehealth statuses. Surgical
// missions changes nothing: today's demo. Pure: the server applies it to the profile it sends and
// to its own checks for that visitor; clients only read the profile.

import { MODULES, modulePreset, type ModuleKey, type OrgModule } from '../modules';
import type { ProfileSpecialtyField } from '../org/specialtyFields';
import type { MissionWordKey } from '../org/workStyle';
import type { PatientStatus } from '../patient/enums';

/** The answers a visitor can give. Stored on the visitor's row (demo_visitors.setup). */
export const DEMO_SETUPS = ['surgical', 'telehealth'] as const;
export type DemoSetup = (typeof DEMO_SETUPS)[number];

export function isDemoSetup(value: unknown): value is DemoSetup {
  return typeof value === 'string' && (DEMO_SETUPS as readonly string[]).includes(value);
}

/** The words of the question, on the entry and in the banner's switch (web and phone). */
export const DEMO_SETUP_TEXT = {
  title: 'Surgical missions or telehealth?',
  surgical: 'Surgical missions',
  surgicalNote: 'Operations, theatre lists and the surgical statuses.',
  telehealth: 'Telehealth',
  telehealthNote: 'Consultations at a distance: no surgery, Medicine and mental health specialties.',
  later: 'Only your own demo changes. You can switch in the demo banner.',
  /** The banner's line: what this visitor sees now, and the switch. */
  showing: (setup: DemoSetup) => `Showing ${setup === 'telehealth' ? 'telehealth' : 'surgical missions'}.`,
  switchTo: (setup: DemoSetup) => (setup === 'telehealth' ? 'Switch to surgical missions' : 'Switch to telehealth'),
} as const;

/** The other answer. */
export const otherSetup = (setup: DemoSetup): DemoSetup => (setup === 'telehealth' ? 'surgical' : 'telehealth');

/** The preset a narrowing answer follows; null for an answer that changes nothing. */
function narrowingPreset(setup: DemoSetup | null | undefined) {
  return setup === 'telehealth' ? modulePreset('telehealth') ?? null : null;
}

/** True when the answer narrows anything (telehealth); surgical and no answer don't. */
export const setupNarrows = (setup: DemoSetup | null | undefined): boolean => narrowingPreset(setup) !== null;

/**
 * The word for "mission" this visitor reads (programs D2): the preset's (Program for
 * telehealth) when the answer narrows, else the organisation's own.
 */
export function narrowMissionWord(word: MissionWordKey, setup: DemoSetup | null | undefined): MissionWordKey {
  const preset = narrowingPreset(setup);
  return preset ? (preset.missionWord as MissionWordKey) : word;
}

/**
 * The modules this visitor sees: the server's, minus every switchable module the preset leaves
 * off and every module that needs one of those (the anesthesia record needs surgery). Never
 * adds a module the server has off.
 */
export function narrowModules(modules: readonly ModuleKey[], setup: DemoSetup | null | undefined): ModuleKey[] {
  const preset = narrowingPreset(setup);
  if (!preset) return [...modules];
  const list = MODULES as readonly OrgModule[];
  const off = new Set<string>(list.filter((m) => !m.beta && !(preset.modules as readonly string[]).includes(m.key)).map((m) => m.key));
  const keeps = (key: string): boolean => {
    if (off.has(key)) return false;
    const m = list.find((x) => x.key === key);
    return !m || m.requires.every((r) => keeps(r));
  };
  return modules.filter((key) => keeps(key));
}

/**
 * Which specialty fields count as in use for this visitor: the server's, minus those the preset
 * marks not in use, plus those it marks in use. Null for an answer that changes nothing.
 */
export function narrowedFieldKeys(
  setup: DemoSetup | null | undefined,
): { add: readonly string[]; remove: readonly string[] } | null {
  const preset = narrowingPreset(setup);
  return preset ? { add: preset.specialtyFields.inUse, remove: preset.specialtyFields.notInUse } : null;
}

/** The same rule on a list of fields: keeps the catalogue's order. */
export function narrowSpecialtyFields(
  inUse: readonly ProfileSpecialtyField[],
  catalogue: readonly ProfileSpecialtyField[],
  setup: DemoSetup | null | undefined,
): ProfileSpecialtyField[] {
  const keys = narrowedFieldKeys(setup);
  if (!keys) return [...inUse];
  const wanted = new Set(inUse.map((f) => f.key).filter((k) => !keys.remove.includes(k)));
  for (const k of keys.add) wanted.add(k);
  return catalogue.filter((f) => wanted.has(f.key));
}

/**
 * The status a patient of the visitor's own space is moved to when the visitor switches
 * (demo only: their own made-up copies, so the list reads in the chosen set); a status not
 * listed stays. Peri-Op has no telehealth twin and becomes In care; back to surgical, In care
 * becomes Pre-Op / Cleared.
 */
export const SETUP_STATUS_MOVES: Record<DemoSetup, Readonly<Partial<Record<PatientStatus, PatientStatus>>>> = {
  telehealth: {
    'Pre-Op / Not Cleared': 'New',
    'Pre-Op / Cleared': 'In care',
    'Peri-Op / In Surgery': 'In care',
    'Post-Op / In-Patient': 'Follow-up',
    'Post-Op / Discharged': 'Closed',
  },
  surgical: {
    New: 'Pre-Op / Not Cleared',
    'In care': 'Pre-Op / Cleared',
    'Follow-up': 'Post-Op / In-Patient',
    Closed: 'Post-Op / Discharged',
  },
};

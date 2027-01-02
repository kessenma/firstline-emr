// The module list (index.ts): the registry, what is on (defaults, the anesthesia rule, unknown
// keys), stored switches, the "switched off" sentence and the presets.
import { describe, expect, test } from 'bun:test';
import { BETA_FEATURES } from '../beta-features';
import { isMissionWordKey, isWorkStyle } from '../org/workStyle';
import type { PublicOrgProfile } from '../org/types';
import {
  ANESTHESIA_RECORD_MODULE,
  DEFAULT_MODULES,
  DEFAULT_MODULE_PRESET,
  MODULES,
  MODULE_OFF,
  MODULE_PRESETS,
  MODULE_PRESET_QUESTION,
  SURGERY_MODULE,
  isModuleKey,
  isModuleOn,
  isModulePresetKey,
  moduleOffMessage,
  modulePreset,
  modulesFromSwitches,
  modulesOn,
  orgModule,
  presetSwitches,
} from './index';

const BETA_ON = ['anesthesia_record'];

describe('the registry', () => {
  test('surgery, then the anesthesia record; keys never renamed', () => {
    expect(MODULES.map((m) => m.key)).toEqual(['surgery', 'anesthesia_record']);
    expect(SURGERY_MODULE).toBe('surgery');
    expect(ANESTHESIA_RECORD_MODULE).toBe('anesthesia_record');
  });

  test('every module has a key that fits a varchar(64) column, a title and one line', () => {
    const keys = MODULES.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const m of MODULES) {
      expect(m.key).toMatch(/^[a-z][a-z0-9_]{1,63}$/);
      expect(m.title.trim()).not.toBe('');
      expect(m.description.trim()).not.toBe('');
      expect(m.description).not.toContain('\n');
    }
  });

  test('surgery is on by default; the anesthesia record is Beta and needs surgery', () => {
    expect(orgModule('surgery')).toMatchObject({ title: 'Surgery and theatre', defaultOn: true, beta: false });
    expect(orgModule('anesthesia_record')).toMatchObject({
      title: 'Anesthesia record',
      defaultOn: false,
      beta: true,
      requires: ['surgery'],
    });
    expect(DEFAULT_MODULES).toEqual(['surgery']);
  });

  test('a Beta module is also on the Beta list, under the same key and title', () => {
    for (const m of MODULES.filter((x) => x.beta)) {
      expect(BETA_FEATURES.find((f) => f.key === m.key)?.title).toBe(m.title);
    }
  });

  test('a required module is a known module and comes earlier in the list', () => {
    MODULES.forEach((m, i) => {
      for (const r of m.requires) {
        const at = MODULES.findIndex((x) => x.key === r);
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(i);
      }
    });
  });

  test('no patient channel is a module (D17)', () => {
    for (const m of MODULES) expect(m.key).not.toMatch(/telegram|whatsapp|channel|sms/);
  });

  test('knows its keys', () => {
    expect(isModuleKey('surgery')).toBe(true);
    expect(isModuleKey('anesthesia_record')).toBe(true);
    expect(isModuleKey('telegram')).toBe(false);
    expect(isModuleKey('consult_queue')).toBe(false);
    expect(isModuleKey('toString')).toBe(false);
    expect(isModuleKey(undefined)).toBe(false);
    expect(orgModule('nope')).toBeUndefined();
  });
});

describe('what is on', () => {
  test('no modules in the profile: the defaults, today\'s app', () => {
    for (const p of [null, undefined, {}, { modules: null }, { betaFeatures: [] }, { betaFeatures: null }]) {
      expect(modulesOn(p)).toEqual(['surgery']);
      expect(isModuleOn(p, 'surgery')).toBe(true);
      expect(isModuleOn(p, 'anesthesia_record')).toBe(false);
    }
  });

  test('no modules in the profile and the Beta switch on: anesthesia on, as today', () => {
    expect(modulesOn({ betaFeatures: BETA_ON })).toEqual(['surgery', 'anesthesia_record']);
    expect(isModuleOn({ betaFeatures: BETA_ON }, 'anesthesia_record')).toBe(true);
  });

  test('the server lists surgery: surgery on', () => {
    expect(modulesOn({ modules: ['surgery'], betaFeatures: [] })).toEqual(['surgery']);
  });

  test('an empty list from the server: everything off', () => {
    expect(modulesOn({ modules: [], betaFeatures: [] })).toEqual([]);
    expect(isModuleOn({ modules: [] }, 'surgery')).toBe(false);
  });

  test('anesthesia: on only with surgery on and its Beta key on', () => {
    // surgery on, Beta on
    expect(isModuleOn({ modules: ['surgery', 'anesthesia_record'], betaFeatures: BETA_ON }, 'anesthesia_record')).toBe(true);
    expect(isModuleOn({ modules: ['surgery'], betaFeatures: BETA_ON }, 'anesthesia_record')).toBe(true);
    // surgery on, Beta off
    expect(isModuleOn({ modules: ['surgery', 'anesthesia_record'], betaFeatures: [] }, 'anesthesia_record')).toBe(false);
    expect(isModuleOn({ modules: ['surgery', 'anesthesia_record'] }, 'anesthesia_record')).toBe(false);
    // surgery off, Beta on: the Beta switch keeps its state but anesthesia counts as off
    expect(isModuleOn({ modules: [], betaFeatures: BETA_ON }, 'anesthesia_record')).toBe(false);
    expect(isModuleOn({ modules: ['anesthesia_record'], betaFeatures: BETA_ON }, 'anesthesia_record')).toBe(false);
    expect(modulesOn({ modules: ['anesthesia_record'], betaFeatures: BETA_ON })).toEqual([]);
    // surgery off, Beta off
    expect(isModuleOn({ modules: [], betaFeatures: [] }, 'anesthesia_record')).toBe(false);
  });

  test('unknown keys are ignored, in either list', () => {
    expect(modulesOn({ modules: ['telegram', 'consult_queue', 'surgery', 'SURGERY', ''] })).toEqual(['surgery']);
    expect(modulesOn({ modules: ['whatsapp'] })).toEqual([]);
    expect(modulesOn({ betaFeatures: ['some_later_beta', 'anesthesia_record'] })).toEqual(['surgery', 'anesthesia_record']);
  });

  test('answers in list order, without repeats', () => {
    expect(
      modulesOn({ modules: ['anesthesia_record', 'surgery', 'surgery'], betaFeatures: ['anesthesia_record', 'anesthesia_record'] }),
    ).toEqual(['surgery', 'anesthesia_record']);
  });

  test('reads a whole organization profile', () => {
    const profile: Pick<PublicOrgProfile, 'modules' | 'betaFeatures'> = { modules: ['surgery'], betaFeatures: BETA_ON };
    expect(modulesOn(profile)).toEqual(['surgery', 'anesthesia_record']);
    const older: Pick<PublicOrgProfile, 'betaFeatures'> = { betaFeatures: [] };
    expect(modulesOn(older)).toEqual(['surgery']);
  });
});

describe('stored switches', () => {
  test('no rows: the defaults', () => {
    expect(modulesFromSwitches([])).toEqual(['surgery']);
    expect(modulesFromSwitches([], BETA_ON)).toEqual(['surgery', 'anesthesia_record']);
  });

  test('a row wins over the default', () => {
    expect(modulesFromSwitches([{ key: 'surgery', enabled: false }], BETA_ON)).toEqual([]);
    expect(modulesFromSwitches([{ key: 'surgery', enabled: true }])).toEqual(['surgery']);
  });

  test('a row for a Beta module or an unknown key changes nothing', () => {
    expect(modulesFromSwitches([{ key: 'anesthesia_record', enabled: true }])).toEqual(['surgery']);
    expect(modulesFromSwitches([{ key: 'anesthesia_record', enabled: false }], BETA_ON)).toEqual([
      'surgery',
      'anesthesia_record',
    ]);
    expect(modulesFromSwitches([{ key: 'telegram', enabled: true }])).toEqual(['surgery']);
  });

  test('what the server sends reads back the same on a client', () => {
    const cases: [{ key: string; enabled: boolean }[], string[]][] = [
      [[], []],
      [[], BETA_ON],
      [[{ key: 'surgery', enabled: false }], BETA_ON],
      [[{ key: 'surgery', enabled: true }], []],
    ];
    for (const [rows, beta] of cases) {
      const sent = modulesFromSwitches(rows, beta);
      expect(modulesOn({ modules: sent, betaFeatures: beta })).toEqual(sent);
    }
  });
});

describe('switched off (D10)', () => {
  test('refusals reuse the code clients already handle', () => {
    expect(MODULE_OFF.code).toBe('feature_off');
  });

  test('the sentence names the module and where an admin switches it', () => {
    expect(moduleOffMessage('surgery')).toBe(
      'Surgery and theatre is switched off for this organization. An admin can switch it on under Modules.',
    );
    expect(moduleOffMessage('anesthesia_record')).toBe(
      'Anesthesia record is switched off for this organization. An admin can switch it on under Beta features.',
    );
  });

  test('with the profile, it names the required module that is off first', () => {
    expect(moduleOffMessage('anesthesia_record', { modules: [], betaFeatures: BETA_ON })).toBe(
      moduleOffMessage('surgery'),
    );
    expect(moduleOffMessage('anesthesia_record', { modules: ['surgery'], betaFeatures: [] })).toBe(
      moduleOffMessage('anesthesia_record'),
    );
    expect(moduleOffMessage('anesthesia_record', null)).toBe(moduleOffMessage('anesthesia_record'));
  });
});

describe('presets (D3, D18)', () => {
  test('Surgical missions, Telehealth, Both, with keys that fit module_preset', () => {
    expect(MODULE_PRESETS.map((p) => [p.key, p.title])).toEqual([
      ['surgical', 'Surgical missions'],
      ['telehealth', 'Telehealth'],
      ['both', 'Both'],
    ]);
    for (const p of MODULE_PRESETS) {
      expect(p.key.length).toBeLessThanOrEqual(16);
      expect(p.description.trim()).not.toBe('');
      expect(p.description).not.toContain('\n');
      expect(isWorkStyle(p.workStyle)).toBe(true);
      expect(isMissionWordKey(p.missionWord)).toBe(true);
      for (const k of p.modules) expect(isModuleKey(k)).toBe(true);
      // A preset never switches a Beta module: that stays in Beta features.
      for (const k of p.modules) expect(orgModule(k)?.beta).toBe(false);
      const both = p.specialtyFields.inUse.filter((f) => (p.specialtyFields.notInUse as readonly string[]).includes(f));
      expect(both).toEqual([]);
    }
    expect(MODULE_PRESET_QUESTION).toBe('What kind of organization is this?');
  });

  test('Surgical missions: surgery on, orthopedics in use, missions, Mission', () => {
    expect(modulePreset('surgical')).toMatchObject({
      modules: ['surgery'],
      specialtyFields: { inUse: ['orthopedics'], notInUse: [] },
      workStyle: 'missions',
      missionWord: 'mission',
    });
    expect(presetSwitches('surgical')).toEqual([{ key: 'surgery', enabled: true }]);
  });

  test('Telehealth: surgery off, Medicine and mental health in use, orthopedics off, programs, Program', () => {
    expect(modulePreset('telehealth')).toMatchObject({
      modules: [],
      specialtyFields: { inUse: ['medicine', 'mental_health'], notInUse: ['orthopedics'] },
      workStyle: 'programs',
      missionWord: 'program',
    });
    expect(presetSwitches('telehealth')).toEqual([{ key: 'surgery', enabled: false }]);
  });

  test('Both: surgery on, all three fields in use, both', () => {
    expect(modulePreset('both')).toMatchObject({
      modules: ['surgery'],
      specialtyFields: { inUse: ['orthopedics', 'medicine', 'mental_health'], notInUse: [] },
      workStyle: 'both',
    });
    expect(presetSwitches('both')).toEqual([{ key: 'surgery', enabled: true }]);
  });

  test('a preset\'s switches give its modules; anesthesia still follows its Beta switch', () => {
    expect(modulesFromSwitches(presetSwitches('telehealth'), BETA_ON)).toEqual([]);
    expect(modulesFromSwitches(presetSwitches('surgical'), BETA_ON)).toEqual(['surgery', 'anesthesia_record']);
    expect(modulesFromSwitches(presetSwitches('both'), [])).toEqual(['surgery']);
  });

  test('never chosen = Surgical missions = the defaults', () => {
    expect(DEFAULT_MODULE_PRESET).toBe('surgical');
    expect(modulesFromSwitches(presetSwitches(DEFAULT_MODULE_PRESET))).toEqual([...DEFAULT_MODULES]);
  });

  test('knows its keys', () => {
    expect(isModulePresetKey('surgical')).toBe(true);
    expect(isModulePresetKey('Telehealth')).toBe(false);
    expect(isModulePresetKey(null)).toBe(false);
    expect(modulePreset('nope')).toBeUndefined();
  });
});

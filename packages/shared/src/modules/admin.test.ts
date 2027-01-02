// Admin → Modules (admin.ts): the POST forms, what each preset fills in and how its effects read.
import { describe, expect, test } from 'bun:test';
import {
  PRESET_NEVER_LINES,
  WORK_STYLE_LABELS,
  betaModuleLine,
  moduleChangeLine,
  presetEffectLine,
  presetEffects,
  presetLine,
  presetMissionWord,
  presetPlan,
  specialtyFieldNamesLine,
  SPECIALTY_FIELDS_CARD,
  switchedModules,
  validateModulesPost,
  type ModulesAdminResponse,
} from './index';

/** A server without the `medicine` field (before migration 0112): the preset skips it. */
function fresh(over: Partial<ModulesAdminResponse> = {}): ModulesAdminResponse {
  return {
    modules: [
      {
        key: 'surgery',
        title: 'Surgery and theatre',
        description: '',
        beta: false,
        requires: [],
        defaultOn: true,
        enabled: true,
        on: true,
        changedAt: null,
        changedById: null,
        changedByName: null,
      },
    ],
    preset: null,
    workStyle: 'missions',
    missionWord: 'mission',
    specialtyFields: [
      { key: 'orthopedics', name: 'Orthopedics', inUse: true },
      { key: 'anesthesia', name: 'Anesthesia', inUse: false },
      { key: 'mental_health', name: 'Mental health', inUse: false },
    ],
    ...over,
  };
}

describe('the POST body', () => {
  test('a switch of a module with its own switch', () => {
    expect(validateModulesPost({ key: 'surgery', enabled: false })).toEqual({
      ok: true,
      value: { kind: 'switch', key: 'surgery', enabled: false },
    });
  });

  test('a preset', () => {
    expect(validateModulesPost({ preset: 'telehealth' })).toEqual({
      ok: true,
      value: { kind: 'preset', preset: 'telehealth' },
    });
  });

  test('a specialty field marked in use or not (the server checks the field exists)', () => {
    expect(validateModulesPost({ field: 'medicine', inUse: true })).toEqual({
      ok: true,
      value: { kind: 'field', field: 'medicine', inUse: true },
    });
    expect(validateModulesPost({ field: '', inUse: true })).toMatchObject({ ok: false });
    expect(validateModulesPost({ field: 'x'.repeat(65), inUse: true })).toMatchObject({ ok: false });
    expect(validateModulesPost({ field: 'medicine', inUse: 'yes' })).toEqual({
      ok: false,
      error: 'Say whether the field is in use.',
    });
  });

  test('refused: unknown keys and presets, Beta modules, a missing on or off, no body', () => {
    expect(validateModulesPost({ key: 'pharmacy', enabled: true })).toEqual({
      ok: false,
      error: 'This server does not know that module.',
    });
    expect(validateModulesPost({ preset: 'hospital' })).toEqual({
      ok: false,
      error: 'This server does not know that preset.',
    });
    expect(validateModulesPost({ key: 'anesthesia_record', enabled: true })).toEqual({
      ok: false,
      error: 'Anesthesia record is switched in Beta features.',
    });
    expect(validateModulesPost({ key: 'surgery', enabled: 'no' })).toMatchObject({ ok: false });
    expect(validateModulesPost(null)).toMatchObject({ ok: false });
  });
});

describe('what a preset fills in', () => {
  test('Telehealth: surgery off, fields the server has, programs, the word Program', () => {
    expect(presetPlan('telehealth', fresh())).toEqual({
      switches: [{ key: 'surgery', enabled: false }],
      // A field this server doesn't have (here `medicine`) is skipped, never made.
      fieldsInUse: ['mental_health'],
      fieldsNotInUse: ['orthopedics'],
      workStyle: 'programs',
      missionWord: 'program',
    });
  });

  test('a server that has the Medicine field gets it marked in use', () => {
    const withMedicine = fresh({
      specialtyFields: [...fresh().specialtyFields, { key: 'medicine', name: 'Medicine', inUse: false }],
    });
    expect(presetPlan('telehealth', withMedicine).fieldsInUse).toEqual(['medicine', 'mental_health']);
    expect(presetPlan('both', withMedicine).fieldsInUse).toEqual(['orthopedics', 'medicine', 'mental_health']);
  });

  test('Surgical and Both: surgery on; the word follows a preset word only', () => {
    expect(presetPlan('surgical', fresh()).switches).toEqual([{ key: 'surgery', enabled: true }]);
    expect(presetPlan('both', fresh()).workStyle).toBe('both');
    expect(presetMissionWord('surgical', 'program')).toBe('mission');
    expect(presetMissionWord('telehealth', 'mission')).toBe('program');
    // A word picked by hand from the longer list stays.
    expect(presetMissionWord('telehealth', 'project')).toBe('project');
  });

  test('presets never switch a Beta module', () => {
    for (const p of ['surgical', 'telehealth', 'both'] as const) {
      expect(presetPlan(p, fresh()).switches.map((s) => s.key)).toEqual(switchedModules());
    }
    expect(switchedModules()).not.toContain('anesthesia_record');
  });
});

describe('how the effects read', () => {
  test('Telehealth on a fresh server: every line that changes says from and to', () => {
    expect(presetEffects('telehealth', fresh()).map(presetEffectLine)).toEqual([
      'Surgery and theatre: On → Off',
      'Specialty fields in use: Orthopedics → Mental health',
      'Work style: Missions (trips with dates) → Ongoing programs',
      'Word for a mission: Mission → Program',
    ]);
  });

  test('Surgical on a fresh server changes nothing', () => {
    const effects = presetEffects('surgical', fresh());
    expect(effects.every((e) => e.from === null)).toBe(true);
    expect(effects.map(presetEffectLine)).toEqual([
      'Surgery and theatre: On',
      'Specialty fields in use: Orthopedics',
      'Work style: Missions (trips with dates)',
      'Word for a mission: Mission',
    ]);
  });

  test('the preset line, the Beta line, the change line and the never lines', () => {
    expect(presetLine('telehealth')).toBe('This organization: Telehealth');
    expect(presetLine(null)).toContain('No preset chosen yet');
    expect(betaModuleLine({ requires: ['surgery'] })).toBe(
      'Switch it in Beta features. It needs Surgery and theatre on.',
    );
    const fmt = () => '3 Jan 2027, 14:05';
    expect(
      moduleChangeLine({ enabled: false, changedAt: '2027-01-03T14:05:00Z', changedByName: 'Amira Haddad', defaultOn: true }, fmt),
    ).toBe('Switched off by Amira Haddad on 3 Jan 2027, 14:05');
    expect(moduleChangeLine({ enabled: true, changedAt: null, changedByName: null, defaultOn: true }, fmt)).toBe(
      'Never switched. On by default.',
    );
    expect(PRESET_NEVER_LINES.length).toBe(3);
    expect(Object.keys(WORK_STYLE_LABELS)).toEqual(['missions', 'programs', 'both']);
  });
});

describe('the Specialty fields in use card', () => {
  test('its words, and the names line of a field', () => {
    expect(SPECIALTY_FIELDS_CARD.title).toBe('Specialty fields in use');
    expect(specialtyFieldNamesLine({ specialties: ['Psychiatry', 'Psychotherapy'] })).toBe('Psychiatry, Psychotherapy');
    expect(specialtyFieldNamesLine({})).toBe('No specialties yet.');
  });
});

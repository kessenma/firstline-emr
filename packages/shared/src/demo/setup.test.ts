// packages/shared/src/demo/setup.test.ts
import { describe, expect, test } from 'bun:test';
import { MODULES, type ModuleKey } from '../modules';
import { ALL_PATIENT_STATUSES, SURGICAL_STATUSES, TELEHEALTH_STATUSES } from '../patient/enums';
import {
  DEMO_SETUPS,
  isDemoSetup,
  narrowedFieldKeys,
  narrowMissionWord,
  narrowModules,
  narrowSpecialtyFields,
  otherSetup,
  setupNarrows,
  SETUP_STATUS_MOVES,
} from './setup';

const ALL = MODULES.map((m) => m.key) as ModuleKey[];
const field = (key: string) => ({ key, label: key, specialties: [{ name: `${key} name` }] }) as never;

describe('the answers', () => {
  test('two answers, read strictly', () => {
    expect([...DEMO_SETUPS]).toEqual(['surgical', 'telehealth']);
    for (const s of DEMO_SETUPS) expect(isDemoSetup(s)).toBe(true);
    for (const v of ['Telehealth', '', null, undefined, 1, 'both']) expect(isDemoSetup(v)).toBe(false);
    expect(otherSetup('surgical')).toBe('telehealth');
    expect(otherSetup('telehealth')).toBe('surgical');
  });
});

describe('surgical missions and no answer change nothing', () => {
  for (const setup of ['surgical', null, undefined] as const) {
    test(String(setup), () => {
      expect(setupNarrows(setup)).toBe(false);
      expect(narrowModules(ALL, setup)).toEqual(ALL);
      expect(narrowedFieldKeys(setup)).toBeNull();
      const inUse = [field('orthopedics')];
      expect(narrowSpecialtyFields(inUse, [field('orthopedics'), field('medicine')], setup)).toEqual(inUse);
      expect(narrowMissionWord('mission', setup)).toBe('mission');
      expect(narrowMissionWord('project', setup)).toBe('project');
    });
  }
});

describe('telehealth reads the Telehealth preset\'s word', () => {
  test('Program, whatever the organisation picked', () => {
    expect(narrowMissionWord('mission', 'telehealth')).toBe('program');
    expect(narrowMissionWord('project', 'telehealth')).toBe('program');
  });
});

describe('telehealth narrows like the Telehealth preset', () => {
  test('no surgery, and nothing that needs it', () => {
    const left = narrowModules(ALL, 'telehealth');
    expect(left).not.toContain('surgery' as ModuleKey);
    for (const m of MODULES) {
      if ((m.requires as readonly string[]).includes('surgery')) expect(left).not.toContain(m.key);
    }
    // Every module it keeps was on already: it never adds one.
    expect(narrowModules([], 'telehealth')).toEqual([]);
    for (const k of left) expect(ALL).toContain(k);
  });
  test('medicine and mental health in use, orthopedics not, in the catalogue order', () => {
    const keys = narrowedFieldKeys('telehealth')!;
    expect(keys.add).toEqual(expect.arrayContaining(['medicine', 'mental_health']));
    expect(keys.remove).toContain('orthopedics');
    const catalogue = [field('orthopedics'), field('medicine'), field('mental_health')];
    const got = narrowSpecialtyFields([field('orthopedics')], catalogue, 'telehealth').map((f) => f.key);
    expect(got).toEqual(['medicine', 'mental_health']);
  });
});

describe('a switch moves the visitor\'s own patients into the chosen set', () => {
  test('every move lands in the chosen set, from the other one', () => {
    for (const [from, to] of Object.entries(SETUP_STATUS_MOVES.telehealth)) {
      expect(SURGICAL_STATUSES as readonly string[]).toContain(from);
      expect(TELEHEALTH_STATUSES as readonly string[]).toContain(to!);
    }
    for (const [from, to] of Object.entries(SETUP_STATUS_MOVES.surgical)) {
      expect(TELEHEALTH_STATUSES as readonly string[]).toContain(from);
      expect(SURGICAL_STATUSES as readonly string[]).toContain(to!);
    }
  });
  test('every status of the other set has a move, so none is left behind', () => {
    for (const s of SURGICAL_STATUSES) expect(SETUP_STATUS_MOVES.telehealth[s]).toBeDefined();
    for (const s of TELEHEALTH_STATUSES) expect(SETUP_STATUS_MOVES.surgical[s]).toBeDefined();
    for (const s of [...SURGICAL_STATUSES, ...TELEHEALTH_STATUSES]) expect(ALL_PATIENT_STATUSES as readonly string[]).toContain(s);
  });
});

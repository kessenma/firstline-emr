// packages/shared/src/demo/addPatients.test.ts
//
// The words and answer readers of "Add demo patients", shared by the web and the phone: what the
// line under the button says in each state, when the button works, and that odd answers read as
// nothing rather than as a wrong number.
import { describe, expect, test } from 'bun:test';
import {
  ADD_DEMO_PATIENTS_COUNT,
  ADD_DEMO_PATIENTS_TEXT as T,
  canAddDemoPatients,
  DEMO_PATIENTS_CHOICES,
  demoPatientsLine,
  isDemoPatientsChoice,
  readAddDemoPatientsAnswer,
  readDemoPatientsState,
  stateAfterAnswer,
  type DemoPatientsState,
} from './addPatients';

const fresh: DemoPatientsState = { kind: 'telehealth', language: 'ar', remaining: 100, total: 100 };

describe('add demo patients: words', () => {
  test('the line: what it does, how many are left, adding, the answer, used up', () => {
    expect(demoPatientsLine({ kind: 'idle' }, null)).toBe('Adds 5 made-up patients at random. They are not real people.');
    expect(demoPatientsLine({ kind: 'idle' }, fresh)).toBe('Adds 5 made-up patients at random from 100. They are not real people.');
    expect(demoPatientsLine({ kind: 'idle' }, { ...fresh, remaining: 95 })).toBe(
      'Adds 5 made-up patients at random from 100. They are not real people. 95 of 100 left.',
    );
    expect(demoPatientsLine({ kind: 'adding' }, fresh)).toBe('Adding 5 patients…');
    expect(demoPatientsLine({ kind: 'done', text: 'x' }, { ...fresh, remaining: 95 })).toBe('x 95 of 100 left.');
    expect(demoPatientsLine({ kind: 'done', text: 'x' }, { ...fresh, remaining: 0 })).toBe(
      'x You have added all 100 demo patients. Leave the demo to start again.',
    );
    expect(demoPatientsLine({ kind: 'done', text: 'x' }, null)).toBe('x');
    expect(demoPatientsLine({ kind: 'error', text: 'e' }, fresh)).toBe('e');
    expect(demoPatientsLine({ kind: 'idle' }, { ...fresh, remaining: 0 })).toBe(
      'You have added all 100 demo patients. Leave the demo to start again.',
    );
  });

  test('after a tap: MedGemma reads them, and says what to set first for each kind', () => {
    expect(T.added(5, true, 'telehealth')).toContain('MedGemma is reading them');
    expect(T.added(5, true, 'telehealth')).toContain('once you set a priority.');
    expect(T.added(5, true, 'surgical')).toContain('once you set a status and a priority.');
    expect(T.added(5, false, 'surgical')).toBe('5 patients added.');
    expect(ADD_DEMO_PATIENTS_COUNT).toBe(5);
  });

  test('the button works while nothing is being added and cases are left', () => {
    expect(canAddDemoPatients({ kind: 'idle' }, null)).toBe(true);
    expect(canAddDemoPatients({ kind: 'idle' }, fresh)).toBe(true);
    expect(canAddDemoPatients({ kind: 'adding' }, fresh)).toBe(false);
    expect(canAddDemoPatients({ kind: 'done', text: '' }, { ...fresh, remaining: 0 })).toBe(false);
  });

  test('the choices: Arabic, English, Mix', () => {
    expect(DEMO_PATIENTS_CHOICES.map((c) => c.label)).toEqual(['Arabic', 'English', 'Mix']);
    expect(isDemoPatientsChoice('mix')).toBe(true);
    expect(isDemoPatientsChoice('fr')).toBe(false);
    expect(isDemoPatientsChoice(1)).toBe(false);
  });
});

describe('add demo patients: answers', () => {
  test('the state reads only whole, non-negative numbers and a known kind', () => {
    expect(readDemoPatientsState(fresh)).toEqual(fresh);
    expect(readDemoPatientsState({ ...fresh, language: 'zz' })).toEqual(fresh);
    expect(readDemoPatientsState({ kind: 'surgical', remaining: 3, total: 100 })).toEqual({ kind: 'surgical', language: 'en', remaining: 3, total: 100 });
    for (const bad of [null, 'x', { ...fresh, kind: 'x' }, { ...fresh, remaining: -1 }, { ...fresh, total: 1.5 }, { ...fresh, remaining: '5' }]) {
      expect(readDemoPatientsState(bad)).toBeNull();
    }
  });

  test('the POST answer keeps only ids that are text and a short message', () => {
    const body = { ...fresh, ok: true, patientIds: ['a', 3, 'b'], medgemmaAsked: 'yes', message: 'm', remaining: 95 };
    expect(readAddDemoPatientsAnswer(body)).toEqual({ ...fresh, ok: true, patientIds: ['a', 'b'], medgemmaAsked: false, message: 'm', remaining: 95 });
    expect(readAddDemoPatientsAnswer({ ...body, message: 'x'.repeat(301) })?.message).toBe('');
    expect(readAddDemoPatientsAnswer({ ...body, ok: false })).toBeNull();
    expect(readAddDemoPatientsAnswer({ ok: true, patientIds: [] })).toBeNull();
  });

  test('a 409 with no cases left marks the pool used up; anything else keeps what was known', () => {
    expect(stateAfterAnswer(fresh, 409, { error: 'e', kind: 'telehealth', remaining: 0, total: 100 })).toEqual({ ...fresh, remaining: 0 });
    expect(stateAfterAnswer(fresh, 409, { error: 'e', remaining: 0 })).toEqual({ ...fresh, remaining: 0 });
    expect(stateAfterAnswer(fresh, 500, { error: 'e' })).toEqual(fresh);
    expect(stateAfterAnswer(null, 500, null)).toBeNull();
    expect(stateAfterAnswer(fresh, 200, { ...fresh, remaining: 90, ok: true, patientIds: [] })).toEqual({ ...fresh, remaining: 90 });
  });
});

// packages/shared/src/demo/entrySetup.test.ts
import { describe, expect, test } from 'bun:test';
import { kindForSetup, kindNamesForAnySetup, kindOfferedAfter } from './entrySetup';

const doctor = {
  role: 'doctor',
  label: 'Clinician',
  field: 'Orthopedics',
  specialties: ['Spine', 'Foot & Ankle'],
  forSetup: { telehealth: { field: 'Medicine', specialties: ['Family medicine', 'Cardiology'] } },
};

describe('a demo entry kind after "Surgical missions or telehealth?"', () => {
  test('telehealth: the kind offers its telehealth field and names', () => {
    expect(kindForSetup(doctor, 'telehealth')).toMatchObject({ role: 'doctor', field: 'Medicine', specialties: ['Family medicine', 'Cardiology'] });
  });

  test('surgical, no answer, or an answer the kind lists nothing for: the kind as it is', () => {
    for (const setup of ['surgical', null, undefined, 'pilot'] as const) expect(kindForSetup(doctor, setup as never)).toBe(doctor);
    const triage = { role: 'triage', label: 'Triage' };
    expect(kindForSetup(triage, 'telehealth')).toBe(triage);
  });

  test('an empty list keeps the own names; a blank field keeps the own field', () => {
    expect(kindForSetup({ ...doctor, forSetup: { telehealth: { field: ' ', specialties: [] } } }, 'telehealth')).toMatchObject({
      field: 'Orthopedics',
      specialties: ['Spine', 'Foot & Ankle'],
    });
  });

  test('every name a kind offers for any answer, its own first, once each', () => {
    expect(kindNamesForAnySetup(doctor)).toEqual(['Spine', 'Foot & Ankle', 'Family medicine', 'Cardiology']);
    expect(kindNamesForAnySetup({})).toEqual([]);
  });

  test('a kind is not offered after an answer it lists in notFor (anesthesia after telehealth)', () => {
    const anesthesia = { role: 'anesthesia', label: 'Clinician', field: 'Anesthesia', notFor: ['telehealth' as const] };
    expect(kindOfferedAfter(anesthesia, 'telehealth')).toBe(false);
    for (const setup of ['surgical', null, undefined, 'pilot'] as const) expect(kindOfferedAfter(anesthesia, setup as never)).toBe(true);
    // Every other kind is offered after every answer.
    for (const setup of ['surgical', 'telehealth'] as const) expect(kindOfferedAfter(doctor, setup)).toBe(true);
    expect(kindOfferedAfter({ notFor: 'telehealth' } as never, 'telehealth')).toBe(true);
  });
});

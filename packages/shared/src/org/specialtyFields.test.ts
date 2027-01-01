// The specialties an organization offers, as the profile carries them (specialtyFields.ts).
import { describe, expect, test } from 'bun:test';
import { DoctorSpecialties } from '../constants/doctor-specialties';
import {
  offeredSpecialtyFields,
  offeredSpecialtyNames,
  specialtyChoices,
  specialtyNameKey,
  type ProfileSpecialtyField,
} from './index';

const s = (name: string, onPatients = true) => ({ id: `id-${name}`, key: `k-${name}`, name, onPatients });

const telehealth: ProfileSpecialtyField[] = [
  { key: 'mental_health', name: 'Mental health', beta: true, specialties: [s('Mental health'), s('Psychiatry'), s('Psychotherapy')] },
  {
    key: 'medicine',
    name: 'Medicine',
    beta: false,
    specialties: [s('Family medicine'), s('Internal medicine'), s('Staff only', false)],
  },
];

describe('offeredSpecialtyNames', () => {
  test('a profile without specialtyFields offers the eight orthopedic names, as before', () => {
    expect(offeredSpecialtyNames(undefined)).toEqual([...DoctorSpecialties]);
    expect(offeredSpecialtyNames(null, 'people')).toEqual([...DoctorSpecialties]);
    expect(offeredSpecialtyNames({})).toEqual([...DoctorSpecialties]);
    expect(offeredSpecialtyNames({ specialtyFields: null })).toEqual([...DoctorSpecialties]);
  });

  test('the fields in use, in the order sent, and nothing orthopedic in a telehealth organization', () => {
    const names = offeredSpecialtyNames({ specialtyFields: telehealth }, 'people');
    expect(names).toEqual(['Mental health', 'Psychiatry', 'Psychotherapy', 'Family medicine', 'Internal medicine', 'Staff only']);
    for (const ortho of DoctorSpecialties) expect(names).not.toContain(ortho);
  });

  test('patients get only names that go on patients (the default)', () => {
    expect(offeredSpecialtyNames({ specialtyFields: telehealth })).not.toContain('Staff only');
    expect(offeredSpecialtyNames({ specialtyFields: telehealth }, 'patients')).not.toContain('Staff only');
  });

  test('an empty list offers nothing (no field in use), and fields with no names are left out', () => {
    expect(offeredSpecialtyNames({ specialtyFields: [] })).toEqual([]);
    const fields = offeredSpecialtyFields({
      specialtyFields: [{ key: 'x', name: 'X', beta: false, specialties: [s('Only staff', false)] }, ...telehealth],
    });
    expect(fields.map((f) => f.key)).toEqual(['mental_health', 'medicine']);
  });

  test('a name twice (case and outer spaces ignored) is offered once; blank names never', () => {
    const names = offeredSpecialtyNames({
      specialtyFields: [{ key: 'x', name: 'X', beta: false, specialties: [s('Cardiology'), s(' cardiology '), s('  ')] }],
    });
    expect(names).toEqual(['Cardiology']);
  });
});

describe('specialtyChoices', () => {
  test('held names that are not offered stay, after the offered ones', () => {
    const offered = ['Family medicine', 'Psychotherapy'];
    expect(specialtyChoices(offered, ['Spine', 'family medicine', '', null])).toEqual(['Family medicine', 'Psychotherapy', 'Spine']);
    expect(specialtyChoices(offered)).toEqual(offered);
  });

  test('names compare as the database compares them', () => {
    expect(specialtyNameKey('  Psychotherapy \t\r\n')).toBe('psychotherapy');
  });
});

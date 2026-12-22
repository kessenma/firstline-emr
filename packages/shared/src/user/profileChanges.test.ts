import { describe, expect, test } from 'bun:test';
import {
  ADMIN_GATED_PROFILE_FIELDS,
  STORED_ACCOUNT_TYPES,
  checkGatedValue,
  describeGatedValue,
  isAdminGatedField,
  pendingRequestFor,
  profileLogChangeNote,
  profileLogFieldLabel,
  sameGatedValue,
} from './profileChanges';
import { ACCOUNT_TYPE_VALUES } from '../patient/enums';
import { CLINICIAN } from './accountTypes';

describe('account type and specialty checks', () => {
  test('only the two stored account types pass; the wider shared list does not', () => {
    expect(STORED_ACCOUNT_TYPES).toEqual([CLINICIAN, 'Triage']);
    for (const t of STORED_ACCOUNT_TYPES) expect(checkGatedValue('accountType', t)).toEqual({ ok: true, value: t });
    const wider = ACCOUNT_TYPE_VALUES.filter((t) => !(STORED_ACCOUNT_TYPES as readonly string[]).includes(t));
    expect(wider.length).toBeGreaterThan(0);
    for (const t of [...wider, 'Evac', '', null, 3]) {
      expect(checkGatedValue('accountType', t).ok).toBe(false);
    }
  });

  test('the caller can pass the database list', () => {
    expect(checkGatedValue('accountType', 'Nurse', [CLINICIAN, 'Nurse']).ok).toBe(true);
  });

  test('specialties: known names, no duplicates, at most two, empty allowed', () => {
    expect(checkGatedValue('doctorSpecialty', ['Spine', 'Spine', 'Foot & Ankle'])).toEqual({
      ok: true,
      value: ['Spine', 'Foot & Ankle'],
    });
    expect(checkGatedValue('doctorSpecialty', [])).toEqual({ ok: true, value: [] });
    expect(checkGatedValue('doctorSpecialty', 'Spine')).toEqual({ ok: true, value: ['Spine'] });
    const bad = checkGatedValue('doctorSpecialty', ['Spine', 'Cardiology']);
    expect(bad).toEqual({ ok: false, message: 'Unknown specialty: Cardiology' });
    expect(checkGatedValue('doctorSpecialty', ['Spine', 'Foot & Ankle', 'Orthopedic Trauma']).ok).toBe(false);
    expect(checkGatedValue('doctorSpecialty', { a: 1 }).ok).toBe(false);
    expect(checkGatedValue('doctorSpecialty', [7]).ok).toBe(false);
  });

  test('specialties compare as a set; account types as values', () => {
    expect(sameGatedValue('doctorSpecialty', ['Spine', 'Foot & Ankle'], ['Foot & Ankle', 'Spine'])).toBe(true);
    expect(sameGatedValue('doctorSpecialty', null, [])).toBe(true);
    expect(sameGatedValue('doctorSpecialty', ['Spine'], [])).toBe(false);
    expect(sameGatedValue('accountType', CLINICIAN, CLINICIAN)).toBe(true);
    expect(sameGatedValue('accountType', CLINICIAN, 'Triage')).toBe(false);
  });

  test('gated fields', () => {
    expect([...ADMIN_GATED_PROFILE_FIELDS]).toEqual(['accountType', 'doctorSpecialty']);
    expect(isAdminGatedField('accountType')).toBe(true);
    expect(isAdminGatedField('firstName')).toBe(false);
  });
});

describe('pending requests', () => {
  const rows = [
    { id: 'a', fieldName: 'accountType', requestedValue: 'Triage', status: 'denied', requestedAt: '2026-12-01' },
    { id: 'b', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending', requestedAt: '2026-12-02' },
    { id: 'c', fieldName: 'accountType', requestedValue: CLINICIAN, status: 'pending', requestedAt: '2026-12-03' },
    { id: 'd', fieldName: 'doctorSpecialty', requestedValue: ['Spine'], status: 'approved', requestedAt: '2026-12-04' },
  ];
  test('the newest open request for the field', () => {
    expect(pendingRequestFor(rows, 'accountType')?.id).toBe('c');
    expect(pendingRequestFor(rows, 'doctorSpecialty')).toBeNull();
    expect(pendingRequestFor(null, 'accountType')).toBeNull();
  });
});

describe('profile log lines', () => {
  test('labels and notes', () => {
    expect(profileLogFieldLabel('accountType')).toBe('Account type');
    expect(profileLogFieldLabel('doctorSpecialty')).toBe('Specialties');
    expect(profileLogFieldLabel('firstName')).toBe('First name');
    expect(profileLogChangeNote({ field: 'firstName', oldValue: 'A', newValue: 'B' })).toBeNull();
    expect(
      profileLogChangeNote({ field: 'accountType', oldValue: CLINICIAN, newValue: 'Triage', decision: 'approved' }),
    ).toBe('Request approved');
    expect(
      profileLogChangeNote({
        field: 'doctorSpecialty',
        oldValue: [],
        newValue: [],
        decision: 'denied',
        requestedValue: ['Spine'],
        reviewNotes: 'Send your licence first',
      }),
    ).toBe('Request declined (asked for: Spine). Send your licence first');
    expect(describeGatedValue([])).toBe('None');
    expect(describeGatedValue(null)).toBe('None');
  });
});

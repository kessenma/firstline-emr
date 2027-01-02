// The stored account words (accountTypes.ts). This file and the helper are the two places in
// packages/shared/src that spell the words as values: here to hold the helpers to them.
import { describe, expect, test } from 'bun:test';
import {
  CLINICIAN,
  CLINICIAN_WORDS,
  STORED_ACCOUNT_TYPES,
  TRIAGE,
  UNKNOWN_ACCOUNT_TYPE,
  isClinician,
  isKnownAccountType,
  isStoredAccountType,
  isTriage,
  sessionAccountType,
} from './accountTypes';

const NOT_WORDS = ['doctor', 'DOCTOR', 'clinician', ' Doctor', 'Doctor ', 'Doctors', 'triage', 'Evac',
  'Nurse', 'Admin', 'Coordinator', 'Unknown', '', null, undefined, 0, 1, true, {}, [], ['Doctor']];

describe('the stored account words', () => {
  test('since the cutover the word written for a clinician is Clinician, and for triage Triage', () => {
    expect(CLINICIAN).toBe('Clinician');
    expect(TRIAGE).toBe('Triage');
    expect([...STORED_ACCOUNT_TYPES]).toEqual(['Clinician', 'Triage']);
  });

  test('a clinician is read under the word of today and under the word from before the rename', () => {
    expect(isClinician('Doctor')).toBe(true);
    expect(isClinician('Clinician')).toBe(true);
    expect([...CLINICIAN_WORDS].sort()).toEqual(['Clinician', 'Doctor']);
    // Whichever of the two the constant holds, readers accept it.
    expect(CLINICIAN_WORDS).toContain(CLINICIAN);
    expect(isClinician(CLINICIAN)).toBe(true);
  });

  test('triage is Triage and nothing else', () => {
    expect(isTriage('Triage')).toBe(true);
    expect(isTriage(TRIAGE)).toBe(true);
    expect(isTriage('Doctor')).toBe(false);
    expect(isTriage('Clinician')).toBe(false);
    expect(isClinician('Triage')).toBe(false);
  });

  test('any other value is neither: no other spelling, no other word, no other type', () => {
    for (const value of NOT_WORDS) {
      expect(`${JSON.stringify(value)} clinician ${isClinician(value)}`).toBe(`${JSON.stringify(value)} clinician false`);
      expect(`${JSON.stringify(value)} triage ${isTriage(value)}`).toBe(`${JSON.stringify(value)} triage false`);
      expect(isKnownAccountType(value)).toBe(false);
      expect(isStoredAccountType(value)).toBe(false);
    }
  });

  test('known means a clinician or triage; storable means the two words written today', () => {
    expect(['Doctor', 'Clinician', 'Triage'].map(isKnownAccountType)).toEqual([true, true, true]);
    expect(isStoredAccountType('Clinician')).toBe(true);
    expect(isStoredAccountType('Triage')).toBe(true);
    // Nothing writes the old word after the cutover: the database's enum no longer has it.
    expect(isStoredAccountType('Doctor')).toBe(false);
  });

  test('a session shows a clinician as the word stored today, and an unknown word as unknown', () => {
    expect(sessionAccountType('Doctor')).toBe(CLINICIAN);
    expect(sessionAccountType('Clinician')).toBe(CLINICIAN);
    expect(sessionAccountType('Triage')).toBe(TRIAGE);
    // Evac was never a stored type; an old session or token that still says it has no rights.
    for (const value of ['Evac', 'Nurse', 'Admin', 'doctor', '', null, undefined]) {
      expect(sessionAccountType(value)).toBe(UNKNOWN_ACCOUNT_TYPE);
    }
    // What "unknown" is shown as opens nothing.
    expect(isKnownAccountType(UNKNOWN_ACCOUNT_TYPE)).toBe(false);
    expect(isKnownAccountType('Evac')).toBe(false);
  });
});

import { describe, expect, test } from 'bun:test';
import {
  canChangePatientSpecialties,
  evaluateChartAccess,
  specialtiesDiffer,
} from './index';
import { canEditSpecialty, getSpecialtyTooltipMessage } from '../patient-dashboard';

const outsidePatient = { specialties: ['Cardiology'], careTeam: [] };

describe('evaluateChartAccess', () => {
  test('a doctor outside the specialty and team is refused', () => {
    const r = evaluateChartAccess({
      accountType: 'Doctor',
      userId: 'u1',
      doctorSpecialties: ['Orthopedics'],
      patient: outsidePatient,
    });
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('specialty-mismatch');
  });

  test('admins open every chart, whatever their account type', () => {
    const r = evaluateChartAccess({
      accountType: 'Doctor',
      isAdmin: true,
      userId: 'u1',
      doctorSpecialties: ['Orthopedics'],
      patient: outsidePatient,
    });
    expect(r).toEqual({ allowed: true, reason: 'allowed-admin', message: null });
  });
});

describe('canChangePatientSpecialties', () => {
  test('triage, coordinators and admins only', () => {
    expect(canChangePatientSpecialties({ accountType: 'Triage' })).toBe(true);
    expect(canChangePatientSpecialties({ accountType: 'Coordinator' })).toBe(true);
    expect(canChangePatientSpecialties({ accountType: 'Admin' })).toBe(true);
    expect(canChangePatientSpecialties({ accountType: 'Doctor', isAdmin: true })).toBe(true);
    expect(canChangePatientSpecialties({ accountType: 'Doctor' })).toBe(false);
    expect(canChangePatientSpecialties({ accountType: 'Nurse' })).toBe(false);
    expect(canChangePatientSpecialties(null)).toBe(false);
  });

  test('the dashboard control follows the same rule', () => {
    const ready = ['Pre-Op / Cleared', 'High'] as const;
    expect(canEditSpecialty({ user: { accountType: 'Doctor', isAdmin: true } }, ...ready)).toBe(true);
    expect(canEditSpecialty({ user: { accountType: 'Doctor' } }, ...ready)).toBe(false);
    expect(getSpecialtyTooltipMessage({ user: { accountType: 'Doctor' } }, ...ready)).toContain(
      'Only triage, coordinators and admins',
    );
  });

  test('specialtiesDiffer ignores order and blanks', () => {
    expect(specialtiesDiffer(['A', 'B'], ['B', 'A'])).toBe(false);
    expect(specialtiesDiffer(['A'], ['A', 'B'])).toBe(true);
    expect(specialtiesDiffer(null, [' '])).toBe(false);
  });
});

// apps/mobile/src/utils/__tests__/patientStatusRules.test.ts
//
// The dashboard's status rules on the phone by status set (org-modules D5, D6, Phase 5). The
// surgical set must behave exactly as the phone did before Phase 5 (its own list and stricter
// order), checked against the old formulas over every combination.

import { SURGICAL_STATUSES, TELEHEALTH_STATUSES } from '@firstline/shared/patient';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import {
  dashboardActionRules,
  dashboardActiveCount,
  specialtyPickFields,
  PRIORITY_NEEDS_STATUS_MESSAGE,
  SPECIALTY_NEEDS_PRIORITY_MESSAGE,
  SPECIALTY_NEEDS_STATUS_AND_PRIORITY_MESSAGE,
} from '../patientStatusRules';

// The phone's code before Phase 5 (PatientMobileActions.tsx), kept here as the reference.
const OLD_STATUS_OPTIONS = [
  'Pre-Op / Not Cleared',
  'Pre-Op / Cleared',
  'Peri-Op / In Surgery',
  'Post-Op / In-Patient',
  'Post-Op / Discharged',
];
function oldRules(accountType: string, status: string | undefined, priority: string | undefined, canChange: boolean) {
  const isTriage = accountType === TRIAGE;
  const isDoctor = accountType === CLINICIAN;
  return {
    statusOptions: isDoctor ? OLD_STATUS_OPTIONS.filter((s) => s !== 'Pre-Op / Not Cleared') : OLD_STATUS_OPTIONS,
    priorityLocked: isTriage && status === 'Pre-Op / Not Cleared',
    specialtyLocked:
      !canChange || !status || status === 'Pre-Op / Not Cleared' || !priority || priority === 'Not Selected',
  };
}

const ACCOUNTS = [CLINICIAN, TRIAGE, 'Coordinator', 'Admin', 'Nurse'];
const PRIORITIES = [undefined, 'Not Selected', 'Routine', 'Emergency'];

describe('dashboardActionRules, surgical set', () => {
  it('is what the phone did before Phase 5, for every account, status and priority', () => {
    for (const accountType of ACCOUNTS) {
      for (const status of [undefined, ...SURGICAL_STATUSES]) {
        for (const priority of PRIORITIES) {
          for (const canChangeSpecialty of [true, false]) {
            const got = dashboardActionRules({ set: SURGICAL_STATUSES, accountType, status, priority, canChangeSpecialty });
            const want = oldRules(accountType, status, priority, canChangeSpecialty);
            expect([accountType, status, priority, canChangeSpecialty, {
              statusOptions: [...got.statusOptions],
              priorityLocked: got.priorityLocked,
              specialtyLocked: got.specialtyLocked,
            }]).toEqual([accountType, status, priority, canChangeSpecialty, want]);
          }
        }
      }
    }
  });

  it('keeps the old sentences', () => {
    const r = dashboardActionRules({
      set: SURGICAL_STATUSES, accountType: TRIAGE, status: 'Pre-Op / Not Cleared', priority: 'Routine', canChangeSpecialty: true,
    });
    expect(r.specialtyGateMessage).toBe(SPECIALTY_NEEDS_STATUS_AND_PRIORITY_MESSAGE);
    expect(PRIORITY_NEEDS_STATUS_MESSAGE).toBe(
      "Please select a status other than 'Pre-Op / Not Cleared' before changing priority.",
    );
  });
});

describe('dashboardActionRules, telehealth set (priority first)', () => {
  const rules = (accountType: string, status: string | undefined, priority: string | undefined) =>
    dashboardActionRules({ set: TELEHEALTH_STATUSES, accountType, status, priority, canChangeSpecialty: true });

  it('offers the telehealth statuses; clinicians cannot set a patient back to New', () => {
    expect(rules(TRIAGE, 'New', 'Routine').statusOptions).toEqual(['New', 'In care', 'Follow-up', 'Closed']);
    expect(rules(CLINICIAN, 'In care', 'Routine').statusOptions).toEqual(['In care', 'Follow-up', 'Closed']);
    expect(rules(TRIAGE, 'New', 'Routine').statusOptions.join(' ')).not.toMatch(/Op|Surgery/);
  });

  it('never locks the priority for triage', () => {
    expect(rules(TRIAGE, 'New', 'Not Selected').priorityLocked).toBe(false);
    expect(rules(TRIAGE, undefined, undefined).priorityLocked).toBe(false);
  });

  it('opens the specialty once there is a priority, whatever the status', () => {
    expect(rules(TRIAGE, 'New', 'Not Selected')).toMatchObject({
      specialtyLocked: true,
      specialtyGateMessage: SPECIALTY_NEEDS_PRIORITY_MESSAGE,
    });
    expect(rules(TRIAGE, 'New', 'Routine')).toMatchObject({ specialtyLocked: false, specialtyGateMessage: '' });
    expect(rules(TRIAGE, undefined, 'Urgent').specialtyLocked).toBe(false);
  });

  it('still needs the right to change specialties', () => {
    expect(
      dashboardActionRules({ set: TELEHEALTH_STATUSES, accountType: CLINICIAN, status: 'New', priority: 'Routine', canChangeSpecialty: false })
        .specialtyLocked,
    ).toBe(true);
  });

  it('offers a stored surgical value as it is, after the set', () => {
    expect(rules(TRIAGE, 'Pre-Op / Cleared', 'Routine').statusOptions).toEqual([
      'New', 'In care', 'Follow-up', 'Closed', 'Pre-Op / Cleared',
    ]);
  });
});

describe('specialtyPickFields (written on the phone when offline)', () => {
  it('moves a New patient to In care in a telehealth organization', () => {
    expect(specialtyPickFields(TELEHEALTH_STATUSES, 'New', ['Psychiatry'])).toEqual({
      specialties_pick: '["Psychiatry"]',
      status: 'In care',
    });
  });

  it('leaves every other status as it is', () => {
    expect(specialtyPickFields(TELEHEALTH_STATUSES, 'Follow-up', ['Psychiatry'])).toEqual({ specialties_pick: '["Psychiatry"]' });
    expect(specialtyPickFields(TELEHEALTH_STATUSES, 'New', [])).toEqual({ specialties_pick: '[]' });
    expect(specialtyPickFields(SURGICAL_STATUSES, 'Pre-Op / Cleared', ['Spine'])).toEqual({ specialties_pick: '["Spine"]' });
    expect(specialtyPickFields(SURGICAL_STATUSES, 'Pre-Op / Not Cleared', ['Spine'])).toEqual({ specialties_pick: '["Spine"]' });
  });
});

describe('dashboardActiveCount', () => {
  it('counts patients in surgery with surgery on, in care with it off', () => {
    expect(dashboardActiveCount(SURGICAL_STATUSES)).toEqual({ status: 'Peri-Op / In Surgery', label: 'In Surgery' });
    expect(dashboardActiveCount(TELEHEALTH_STATUSES)).toEqual({ status: 'In care', label: 'In care' });
  });
});

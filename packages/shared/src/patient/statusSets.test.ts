// Telehealth statuses (docs/features/org-modules/README.md, D5, D6): two fixed sets in one
// column, the set chosen by the surgery module, the create default, what the server accepts and
// the telehealth triage gate. The surgical answers are today's, unchanged.
import { describe, expect, test } from 'bun:test';
import {
  ALL_PATIENT_STATUSES,
  CLOSED_STATUSES,
  DEFAULT_PATIENT_STATUS,
  PATIENT_STATUS_COLORS,
  PATIENT_STATUS_LABELS,
  PATIENT_STATUS_VALUES,
  SURGICAL_STATUSES,
  TELEHEALTH_STATUSES,
  closedStatusFor,
  defaultStatusFor,
  isClosedStatus,
  isTelehealthSet,
  isUntriagedStatus,
  isValidPatientStatus,
  statusAfterSpecialtyPick,
  statusChangeProblem,
  statusOnCreate,
  statusOptionsFor,
  statusSetFor,
} from './enums';
import {
  SPECIALTY_NEEDS_PRIORITY,
  SPECIALTY_NEEDS_STATUS_AND_PRIORITY,
  applyDashboardFilters,
  canEditSpecialty,
  getFilteredStatusOptions,
  getSpecialtyTooltipMessage,
  hasStatusAndPriority,
  isPriorityLockedForTriage,
  maySetStartStatus,
} from '../patient-dashboard';
import { DEFAULT_DASHBOARD_FILTERS } from '../patient-dashboard/constants';
import { CLINICIAN, TRIAGE } from '../user/accountTypes';

const triage = { user: { accountType: TRIAGE } };
const clinician = { user: { accountType: CLINICIAN } };

describe('the two status sets', () => {
  test('the surgical set is today\'s five, in order; the old name still points at it', () => {
    expect([...SURGICAL_STATUSES]).toEqual([
      'Pre-Op / Not Cleared',
      'Pre-Op / Cleared',
      'Peri-Op / In Surgery',
      'Post-Op / In-Patient',
      'Post-Op / Discharged',
    ]);
    expect(PATIENT_STATUS_VALUES).toBe(SURGICAL_STATUSES);
  });

  test('the telehealth set is New, In care, Follow-up, Closed', () => {
    expect([...TELEHEALTH_STATUSES]).toEqual(['New', 'In care', 'Follow-up', 'Closed']);
  });

  test('every value has a label and a colour, and is valid', () => {
    expect(ALL_PATIENT_STATUSES).toHaveLength(9);
    for (const s of ALL_PATIENT_STATUSES) {
      expect(PATIENT_STATUS_LABELS[s]).toBe(s);
      expect(PATIENT_STATUS_COLORS[s]).toMatch(/^#[0-9A-F]{6}$/);
      expect(isValidPatientStatus(s)).toBe(true);
    }
    expect(isValidPatientStatus('Discharged')).toBe(false);
  });

  test('statusSetFor follows the surgery module', () => {
    expect(statusSetFor(true)).toBe(SURGICAL_STATUSES);
    expect(statusSetFor(false)).toBe(TELEHEALTH_STATUSES);
    expect(isTelehealthSet(statusSetFor(false))).toBe(true);
    expect(isTelehealthSet(statusSetFor(true))).toBe(false);
  });

  test('the default is the set\'s first value; the closing value its last', () => {
    expect(defaultStatusFor(SURGICAL_STATUSES)).toBe(DEFAULT_PATIENT_STATUS);
    expect(defaultStatusFor(TELEHEALTH_STATUSES)).toBe('New');
    expect(closedStatusFor(SURGICAL_STATUSES)).toBe('Post-Op / Discharged');
    expect(closedStatusFor(TELEHEALTH_STATUSES)).toBe('Closed');
    expect([...CLOSED_STATUSES]).toEqual(['Post-Op / Discharged', 'Closed']);
    expect(isClosedStatus('Closed')).toBe(true);
    expect(isClosedStatus('Follow-up')).toBe(false);
    expect(isUntriagedStatus('New')).toBe(true);
    expect(isUntriagedStatus(null)).toBe(true);
    expect(isUntriagedStatus('In care')).toBe(false);
  });
});

describe('on create', () => {
  test('a missing status or the surgical default becomes the set\'s first value', () => {
    for (const sent of [undefined, null, '', DEFAULT_PATIENT_STATUS]) {
      expect(statusOnCreate(TELEHEALTH_STATUSES, sent)).toBe('New');
      expect(statusOnCreate(SURGICAL_STATUSES, sent)).toBe(DEFAULT_PATIENT_STATUS);
    }
  });

  test('any other value is kept, for the check to answer', () => {
    expect(statusOnCreate(TELEHEALTH_STATUSES, 'Pre-Op / Cleared')).toBe('Pre-Op / Cleared');
    expect(statusChangeProblem(TELEHEALTH_STATUSES, 'Pre-Op / Cleared')).toBe(
      'status must be one of: New, In care, Follow-up, Closed',
    );
    expect(statusOnCreate(SURGICAL_STATUSES, 'Pre-Op / Cleared')).toBe('Pre-Op / Cleared');
  });
});

describe('what the server accepts', () => {
  test('a value of the patient\'s set', () => {
    for (const s of TELEHEALTH_STATUSES) expect(statusChangeProblem(TELEHEALTH_STATUSES, s)).toBeNull();
    for (const s of SURGICAL_STATUSES) expect(statusChangeProblem(SURGICAL_STATUSES, s)).toBeNull();
  });

  test('the value the patient already has, from the other set', () => {
    expect(statusChangeProblem(TELEHEALTH_STATUSES, 'Post-Op / In-Patient', 'Post-Op / In-Patient')).toBeNull();
    expect(statusChangeProblem(SURGICAL_STATUSES, 'Follow-up', 'Follow-up')).toBeNull();
  });

  test('another value of the other set is refused', () => {
    expect(statusChangeProblem(TELEHEALTH_STATUSES, 'Post-Op / Discharged', 'New')).not.toBeNull();
    expect(statusChangeProblem(SURGICAL_STATUSES, 'Closed', 'Pre-Op / Cleared')).toBe(
      `status must be one of: ${SURGICAL_STATUSES.join(', ')}`,
    );
  });

  test('a picker offers the set plus a stored value from the other set', () => {
    expect(statusOptionsFor(TELEHEALTH_STATUSES, 'New')).toBe(TELEHEALTH_STATUSES);
    expect(statusOptionsFor(TELEHEALTH_STATUSES, 'Pre-Op / Cleared')).toEqual([
      ...TELEHEALTH_STATUSES,
      'Pre-Op / Cleared',
    ]);
    expect(statusOptionsFor(SURGICAL_STATUSES, null)).toBe(SURGICAL_STATUSES);
  });
});

describe('the triage gate (D6)', () => {
  test('surgical: status past Not Cleared and a priority, as today', () => {
    expect(hasStatusAndPriority('Pre-Op / Not Cleared', 'Urgent')).toBe(false);
    expect(hasStatusAndPriority('Pre-Op / Cleared', 'Not Selected')).toBe(false);
    expect(hasStatusAndPriority('Pre-Op / Cleared', 'Urgent')).toBe(true);
    expect(hasStatusAndPriority('Pre-Op / Cleared', 'Urgent', SURGICAL_STATUSES)).toBe(true);
    expect(getSpecialtyTooltipMessage(triage, 'Pre-Op / Not Cleared', 'Urgent')).toBe(
      SPECIALTY_NEEDS_STATUS_AND_PRIORITY,
    );
    expect(isPriorityLockedForTriage('Pre-Op / Not Cleared')).toBe(true);
  });

  test('telehealth: a priority is enough, New included', () => {
    expect(hasStatusAndPriority('New', 'Not Selected', TELEHEALTH_STATUSES)).toBe(false);
    expect(hasStatusAndPriority('New', 'Urgent', TELEHEALTH_STATUSES)).toBe(true);
    expect(canEditSpecialty(triage, 'New', 'Routine', TELEHEALTH_STATUSES)).toBe(true);
    expect(canEditSpecialty(clinician, 'New', 'Routine', TELEHEALTH_STATUSES)).toBe(false);
    expect(getSpecialtyTooltipMessage(triage, 'New', 'Not Selected', TELEHEALTH_STATUSES)).toBe(
      SPECIALTY_NEEDS_PRIORITY,
    );
    expect(getSpecialtyTooltipMessage(triage, 'New', 'Urgent', TELEHEALTH_STATUSES)).toBeNull();
    expect(isPriorityLockedForTriage('New', TELEHEALTH_STATUSES)).toBe(false);
  });

  test('picking a specialty moves New to In care, and nothing else', () => {
    expect(statusAfterSpecialtyPick(TELEHEALTH_STATUSES, 'New', ['Spine'])).toBe('In care');
    expect(statusAfterSpecialtyPick(TELEHEALTH_STATUSES, 'New', [])).toBeNull();
    expect(statusAfterSpecialtyPick(TELEHEALTH_STATUSES, 'Follow-up', ['Spine'])).toBeNull();
    expect(statusAfterSpecialtyPick(TELEHEALTH_STATUSES, 'Pre-Op / Not Cleared', ['Spine'])).toBeNull();
    expect(statusAfterSpecialtyPick(SURGICAL_STATUSES, 'New', ['Spine'])).toBeNull();
  });

  test('clinicians are not offered, and may not set, the start value', () => {
    expect(getFilteredStatusOptions(clinician, TELEHEALTH_STATUSES)).toEqual(['In care', 'Follow-up', 'Closed']);
    expect(getFilteredStatusOptions(triage, TELEHEALTH_STATUSES)).toEqual([...TELEHEALTH_STATUSES]);
    expect(getFilteredStatusOptions(clinician)).toEqual(SURGICAL_STATUSES.slice(1));
    expect(getFilteredStatusOptions(triage, TELEHEALTH_STATUSES, 'Pre-Op / Cleared')).toEqual([
      ...TELEHEALTH_STATUSES,
      'Pre-Op / Cleared',
    ]);
    expect(maySetStartStatus(CLINICIAN, 'New')).toBe(false);
    expect(maySetStartStatus(CLINICIAN, 'Pre-Op / Not Cleared')).toBe(false);
    expect(maySetStartStatus(CLINICIAN, 'Follow-up')).toBe(true);
    expect(maySetStartStatus(TRIAGE, 'New')).toBe(true);
  });
});

describe('the archive view holds both closing values', () => {
  const rows = ['New', 'Closed', 'Post-Op / Discharged', 'In care'].map((status, i) => ({ id: String(i), status }));
  test('active hides them, discharged shows them', () => {
    const active = applyDashboardFilters(rows, { ...DEFAULT_DASHBOARD_FILTERS, viewMode: 'active' });
    expect(active.map((r) => r.status)).toEqual(['New', 'In care']);
    const archived = applyDashboardFilters(rows, { ...DEFAULT_DASHBOARD_FILTERS, viewMode: 'discharged' });
    expect(archived.map((r) => r.status)).toEqual(['Closed', 'Post-Op / Discharged']);
  });
});

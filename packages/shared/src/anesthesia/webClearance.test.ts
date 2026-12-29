// packages/shared/src/anesthesia/webClearance.test.ts
// The two clearances and the organization's setting (plan D16).
import { describe, expect, test } from 'bun:test';
import {
  CLEARANCE_MARK_TEXT,
  CLEARANCE_MISSING_CODE,
  CLEARED_STATUS,
  DEFAULT_SURGERY_CLEARANCE,
  NOT_CLEARED_STATUS,
  SURGERY_CLEARANCE_OPTIONS,
  SURGERY_CLEARANCE_RULES,
  canGiveTriageMark,
  checkMoveToCleared,
  clearanceMissingMessage,
  clearanceRefusal,
  clearanceRefusalOf,
  isMoveToCleared,
  isSurgeryClearanceRule,
  neededMarks,
  statusIsCleared,
  surgeryClearanceLabel,
  surgeryClearanceOf,
  surgeryClearanceOr,
  triageIsCleared,
  validateSetClearanceSetting,
} from './webClearance';
import { CLINICIAN } from '../user/accountTypes';

describe('the setting', () => {
  test('has three values and triage only is the default', () => {
    expect([...SURGERY_CLEARANCE_RULES]).toEqual(['triage', 'anesthesia', 'both']);
    expect(DEFAULT_SURGERY_CLEARANCE).toBe('triage');
    expect(SURGERY_CLEARANCE_OPTIONS.map((o) => o.key)).toEqual(['triage', 'anesthesia', 'both']);
    for (const o of SURGERY_CLEARANCE_OPTIONS) {
      expect(o.label.length).toBeGreaterThan(0);
      expect(o.help.length).toBeGreaterThan(0);
      expect(surgeryClearanceLabel(o.key)).toBe(o.label);
    }
  });

  test('anything unreadable means the default', () => {
    expect(isSurgeryClearanceRule('both')).toBe(true);
    expect(isSurgeryClearanceRule('BOTH')).toBe(false);
    for (const bad of [undefined, null, '', 'all', 3, {}]) expect(surgeryClearanceOr(bad)).toBe('triage');
    expect(surgeryClearanceOr('anesthesia')).toBe('anesthesia');
  });

  test('a profile without the field (an older server, or the feature off) means the default', () => {
    expect(surgeryClearanceOf(null)).toBe('triage');
    expect(surgeryClearanceOf({})).toBe('triage');
    expect(surgeryClearanceOf({ betaFeatures: [] })).toBe('triage');
    expect(surgeryClearanceOf({ surgeryClearance: 'both' })).toBe('both');
    expect(surgeryClearanceOf({ surgeryClearance: 'nonsense' })).toBe('triage');
  });

  test('a save takes one of the three values and nothing else', () => {
    expect(validateSetClearanceSetting({ rule: 'both' })).toEqual({ ok: true, value: { rule: 'both' } });
    for (const bad of [null, {}, { rule: '' }, { rule: 'none' }, 'both']) {
      const read = validateSetClearanceSetting(bad);
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error).toContain('triage, anesthesia, both');
    }
  });
});

describe('the status', () => {
  test('cleared means "Pre-Op / Cleared" or further along', () => {
    expect(statusIsCleared(NOT_CLEARED_STATUS)).toBe(false);
    expect(statusIsCleared(null)).toBe(false);
    expect(statusIsCleared('')).toBe(false);
    expect(statusIsCleared('  ')).toBe(false);
    expect(statusIsCleared(CLEARED_STATUS)).toBe(true);
    expect(statusIsCleared('Peri-Op / In Surgery')).toBe(true);
    expect(statusIsCleared('Post-Op / Discharged')).toBe(true);
  });

  test('only a not-cleared patient being set to cleared is asked about', () => {
    expect(isMoveToCleared(NOT_CLEARED_STATUS, CLEARED_STATUS)).toBe(true);
    expect(isMoveToCleared(null, CLEARED_STATUS)).toBe(true);
    expect(isMoveToCleared(undefined, CLEARED_STATUS)).toBe(true);
    // Already cleared, or moved back from a later status: they were cleared before.
    expect(isMoveToCleared(CLEARED_STATUS, CLEARED_STATUS)).toBe(false);
    expect(isMoveToCleared('Peri-Op / In Surgery', CLEARED_STATUS)).toBe(false);
    // Any other status is never asked about.
    expect(isMoveToCleared(NOT_CLEARED_STATUS, 'Peri-Op / In Surgery')).toBe(false);
    expect(isMoveToCleared(NOT_CLEARED_STATUS, NOT_CLEARED_STATUS)).toBe(false);
    expect(isMoveToCleared(NOT_CLEARED_STATUS, undefined)).toBe(false);
    expect(isMoveToCleared(NOT_CLEARED_STATUS, 7)).toBe(false);
  });
});

describe('the marks', () => {
  test('the words on screen', () => {
    expect(CLEARANCE_MARK_TEXT.triage.yes).toBe('Triage: cleared');
    expect(CLEARANCE_MARK_TEXT.anesthesia.yes).toBe('Anesthesia: ready');
  });

  test('which marks each setting asks for', () => {
    expect(neededMarks('triage')).toEqual(['triage']);
    expect(neededMarks('anesthesia')).toEqual(['anesthesia']);
    expect(neededMarks('both')).toEqual(['triage', 'anesthesia']);
  });

  test('"Triage: cleared" keeps its meaning: the status says so', () => {
    for (const rule of SURGERY_CLEARANCE_RULES) {
      expect(triageIsCleared({ rule, status: CLEARED_STATUS, triageMark: null })).toBe(true);
      expect(triageIsCleared({ rule, status: NOT_CLEARED_STATUS, triageMark: null })).toBe(false);
    }
  });

  test('a mark given by hand counts only when both clearances are asked for', () => {
    expect(triageIsCleared({ rule: 'both', status: NOT_CLEARED_STATUS, triageMark: true })).toBe(true);
    expect(triageIsCleared({ rule: 'both', status: NOT_CLEARED_STATUS, triageMark: false })).toBe(false);
    expect(triageIsCleared({ rule: 'triage', status: NOT_CLEARED_STATUS, triageMark: true })).toBe(false);
    expect(triageIsCleared({ rule: 'anesthesia', status: NOT_CLEARED_STATUS, triageMark: true })).toBe(false);
  });

  test('who gives the triage mark', () => {
    expect(canGiveTriageMark('Triage', false)).toBe(true);
    expect(canGiveTriageMark('Coordinator', false)).toBe(true);
    // Evac was never a stored type: an old session that says it gives no mark.
    expect(canGiveTriageMark('Evac', false)).toBe(false);
    expect(canGiveTriageMark(CLINICIAN, false)).toBe(false);
    expect(canGiveTriageMark(CLINICIAN, true)).toBe(true);
    expect(canGiveTriageMark(null, null)).toBe(false);
  });
});

describe('moving a patient to cleared', () => {
  test('the default setting always allows it, whatever the marks', () => {
    for (const triageMark of [null, true, false]) {
      for (const anesthesiaReady of [true, false]) {
        expect(checkMoveToCleared({ rule: 'triage', triageMark, anesthesiaReady })).toEqual({ allowed: true, missing: [] });
      }
    }
  });

  test('anesthesia only: needs the assessment to say Ready, and no triage mark', () => {
    expect(checkMoveToCleared({ rule: 'anesthesia', triageMark: null, anesthesiaReady: true }).allowed).toBe(true);
    const no = checkMoveToCleared({ rule: 'anesthesia', triageMark: true, anesthesiaReady: false });
    expect(no.allowed).toBe(false);
    expect(no.missing).toEqual(['anesthesia']);
  });

  test('both: says plainly which one is missing', () => {
    expect(checkMoveToCleared({ rule: 'both', triageMark: true, anesthesiaReady: true }).allowed).toBe(true);
    const neither = checkMoveToCleared({ rule: 'both', triageMark: null, anesthesiaReady: false });
    expect(neither.missing).toEqual(['triage', 'anesthesia']);
    const noTriage = checkMoveToCleared({ rule: 'both', triageMark: false, anesthesiaReady: true });
    expect(noTriage.missing).toEqual(['triage']);
    const noAnesthesia = checkMoveToCleared({ rule: 'both', triageMark: true, anesthesiaReady: false });
    expect(noAnesthesia.missing).toEqual(['anesthesia']);
    if (!noAnesthesia.allowed) {
      expect(noAnesthesia.message).toBe(`This patient can't be set to Pre-Op / Cleared yet. Missing: "Anesthesia: ready".`);
    }
    expect(clearanceMissingMessage(['triage', 'anesthesia'])).toBe(
      `This patient can't be set to Pre-Op / Cleared yet. Missing: "Triage: cleared" and "Anesthesia: ready".`,
    );
  });

  test('a refusal reads the same from a 409 body and from beside a patient in a 200 body', () => {
    const check = checkMoveToCleared({ rule: 'both', triageMark: null, anesthesiaReady: true });
    if (check.allowed) throw new Error('expected a refusal');
    const refusal = clearanceRefusal('both', check);
    expect(refusal.code).toBe(CLEARANCE_MISSING_CODE);
    expect(clearanceRefusalOf(refusal)).toEqual(refusal);
    expect(clearanceRefusalOf({ message: 'Patient updated successfully!', patient: {}, clearance: refusal })).toEqual(refusal);
    // An ordinary answer carries none.
    expect(clearanceRefusalOf({ message: 'Patient updated successfully!', patient: {} })).toBeNull();
    expect(clearanceRefusalOf({ code: 'invalid', error: 'no' })).toBeNull();
    expect(clearanceRefusalOf(null)).toBeNull();
    expect(clearanceRefusalOf('clearance_missing')).toBeNull();
    // A body with the code but damaged fields still gives a sentence.
    const rebuilt = clearanceRefusalOf({ code: CLEARANCE_MISSING_CODE, missing: ['anesthesia', 'x'], rule: 9 });
    expect(rebuilt?.missing).toEqual(['anesthesia']);
    expect(rebuilt?.rule).toBe('triage');
    expect(rebuilt?.error).toContain('"Anesthesia: ready"');
  });
});

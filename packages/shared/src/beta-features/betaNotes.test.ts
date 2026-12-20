// packages/shared/src/beta-features/betaNotes.test.ts
import { describe, expect, test } from 'bun:test';
import {
  ALWAYS_ON_IN_DEMO_NOTE,
  ANESTHESIA_BETA_NOTE,
  ANESTHESIA_BETA_PRINT_NOTE,
  ANESTHESIA_RECORD_FEATURE,
  BETA_BADGE_LABEL,
  BETA_FEATURES_ON_IN_DEMO,
  betaNoteFor,
  isAlwaysOnInDemo,
  isBetaFeatureKey,
} from './index';

describe('the beta mark of the anesthesia record', () => {
  test('the sentences are the ones agreed, word for word', () => {
    expect(BETA_BADGE_LABEL).toBe('Beta');
    expect(ANESTHESIA_BETA_NOTE).toBe('Beta. Not yet reviewed by an anesthesiologist.');
    expect(ANESTHESIA_BETA_PRINT_NOTE).toBe("Recorded with Firstline's anesthesia record (beta).");
  });

  test('the badge beside a feature in the admin list: the sentence for the anesthesia record only', () => {
    expect(betaNoteFor(ANESTHESIA_RECORD_FEATURE)).toBe(ANESTHESIA_BETA_NOTE);
    expect(betaNoteFor('something_else')).toBeNull();
  });
});

describe('beta features on a demo', () => {
  test('the anesthesia record is on, and every key listed is a real feature', () => {
    expect(BETA_FEATURES_ON_IN_DEMO).toContain(ANESTHESIA_RECORD_FEATURE);
    for (const key of BETA_FEATURES_ON_IN_DEMO) expect(`${key}: ${isBetaFeatureKey(key)}`).toBe(`${key}: true`);
    expect(new Set(BETA_FEATURES_ON_IN_DEMO).size).toBe(BETA_FEATURES_ON_IN_DEMO.length);
  });

  test('a key that is not listed is not locked on', () => {
    expect(isAlwaysOnInDemo(ANESTHESIA_RECORD_FEATURE)).toBe(true);
    expect(isAlwaysOnInDemo('something_else')).toBe(false);
    expect(isAlwaysOnInDemo('')).toBe(false);
  });

  test('the line beside the locked switch', () => {
    expect(ALWAYS_ON_IN_DEMO_NOTE).toBe('Always on in the demo.');
  });
});

// packages/shared/src/beta-features/betaNotes.test.ts
import { describe, expect, test } from 'bun:test';
import {
  ALWAYS_ON_IN_DEMO_NOTE,
  ANESTHESIA_BADGE_LABEL,
  ANESTHESIA_BETA_NOTE,
  ANESTHESIA_BETA_PRINT_NOTE,
  ANESTHESIA_RECORD_FEATURE,
  BETA_BADGE_LABEL,
  BETA_FEATURES_ON_IN_DEMO,
  betaBadgeLabelBeside,
  betaBadgeLabelFor,
  betaNoteFor,
  isAlwaysOnInDemo,
  isBetaFeatureKey,
} from './index';

describe('the beta mark of the anesthesia record', () => {
  test('the sentences are the ones agreed, word for word', () => {
    // Kyle, 1 Jan 2027: the record's badge reads "In review", with this sentence behind it.
    expect(ANESTHESIA_BADGE_LABEL).toBe('In review');
    expect(ANESTHESIA_BETA_NOTE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
    expect(ANESTHESIA_BETA_PRINT_NOTE).toBe("Recorded with Firstline's anesthesia record (in review).");
    // The plain word stays for a feature that has no word of its own.
    expect(BETA_BADGE_LABEL).toBe('Beta');
  });

  test('the word on the badge: "In review" for the anesthesia record, the plain word for any other feature', () => {
    expect(betaBadgeLabelFor(ANESTHESIA_RECORD_FEATURE)).toBe('In review');
    expect(betaBadgeLabelFor('something_else')).toBe('Beta');
    expect(betaBadgeLabelFor('')).toBe('Beta');
  });

  test("beside a sentence: the record's word beside its own sentence, the plain word beside any other", () => {
    expect(betaBadgeLabelBeside(ANESTHESIA_BETA_NOTE)).toBe('In review');
    expect(betaBadgeLabelBeside('Beta: no practitioner of this field has reviewed it yet.')).toBe('Beta');
    expect(betaBadgeLabelBeside(null)).toBe('Beta');
    expect(betaBadgeLabelBeside(undefined)).toBe('Beta');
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

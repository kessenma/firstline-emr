// The beta feature registry (index.ts): the list, reading what the server says is on, and the
// admin switch request.
import { describe, expect, test } from 'bun:test';
import {
  ANESTHESIA_RECORD_FEATURE,
  BETA_FEATURES,
  FEATURE_OFF_CODE,
  betaFeature,
  enabledBetaFeatureKeys,
  featureOffMessage,
  isBetaFeatureKey,
  isBetaFeatureOn,
  validateSetBetaFeature,
} from './index';

describe('the registry', () => {
  test('the anesthesia record is its first entry', () => {
    expect(BETA_FEATURES[0].key).toBe('anesthesia_record');
    expect(ANESTHESIA_RECORD_FEATURE).toBe('anesthesia_record');
  });

  test('every feature has a key that fits the column, a title and one line of description', () => {
    const keys = BETA_FEATURES.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of BETA_FEATURES) {
      expect(f.key).toMatch(/^[a-z][a-z0-9_]{1,63}$/);
      expect(f.title.trim()).not.toBe('');
      expect(f.description.trim()).not.toBe('');
      expect(f.description).not.toContain('\n');
    }
  });

  test('knows its keys', () => {
    expect(isBetaFeatureKey('anesthesia_record')).toBe(true);
    expect(isBetaFeatureKey('toString')).toBe(false);
    expect(isBetaFeatureKey(undefined)).toBe(false);
    expect(betaFeature('anesthesia_record')?.title).toBe('Anesthesia record');
    expect(betaFeature('nope')).toBeUndefined();
  });
});

describe('what is on', () => {
  test('everything is off until the server says otherwise', () => {
    expect(isBetaFeatureOn(null, 'anesthesia_record')).toBe(false);
    expect(isBetaFeatureOn(undefined, 'anesthesia_record')).toBe(false);
    expect(isBetaFeatureOn({}, 'anesthesia_record')).toBe(false);
    expect(isBetaFeatureOn({ betaFeatures: null }, 'anesthesia_record')).toBe(false);
    expect(isBetaFeatureOn({ betaFeatures: [] }, 'anesthesia_record')).toBe(false);
    expect(isBetaFeatureOn([], 'anesthesia_record')).toBe(false);
  });

  test('on when the profile lists the key', () => {
    expect(isBetaFeatureOn({ betaFeatures: ['anesthesia_record'] }, 'anesthesia_record')).toBe(true);
    expect(isBetaFeatureOn(['anesthesia_record'], 'anesthesia_record')).toBe(true);
  });

  test('stored rows become keys: only known ones, only those switched on', () => {
    expect(enabledBetaFeatureKeys([])).toEqual([]);
    expect(
      enabledBetaFeatureKeys([
        { key: 'anesthesia_record', enabled: true },
        { key: 'a_feature_removed_since', enabled: true },
      ]),
    ).toEqual(['anesthesia_record']);
    expect(enabledBetaFeatureKeys([{ key: 'anesthesia_record', enabled: false }])).toEqual([]);
  });
});

describe('the switch', () => {
  test('takes a known key and a real true or false', () => {
    expect(validateSetBetaFeature({ key: 'anesthesia_record', enabled: true })).toEqual({
      ok: true,
      value: { key: 'anesthesia_record', enabled: true },
    });
    expect(validateSetBetaFeature({ key: 'anesthesia_record', enabled: 'yes' }).ok).toBe(false);
    expect(validateSetBetaFeature({ key: 'unknown', enabled: true }).ok).toBe(false);
    expect(validateSetBetaFeature(null).ok).toBe(false);
  });

  test('a refused write says which feature is off and where to switch it on', () => {
    expect(FEATURE_OFF_CODE).toBe('feature_off');
    expect(featureOffMessage('anesthesia_record')).toBe(
      'Anesthesia record is switched off for this organization. An admin can switch it on under Beta features.',
    );
  });
});

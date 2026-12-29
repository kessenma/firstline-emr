// packages/shared/src/anesthesia/shortCaseGaps.test.ts
// A short case on the case list (anesthesia round 2, D9): it never needs a surgeon. The rule is
// My cases' `gapsOf`; this file holds only what the short case adds to it.
import { describe, expect, test } from 'bun:test';
import { gapsOf } from '../my-cases/rules';

describe('what a short case is missing', () => {
  test('never a surgeon', () => {
    expect(gapsOf([], { shortCase: true })).toEqual(['anesthesia']);
    expect(gapsOf(['anesthesia_provider'], { shortCase: true })).toEqual([]);
    expect(gapsOf(['supervisor'], { shortCase: true, wantsAssistant: true })).toEqual(['assistant']);
  });

  test('an operation is as it was', () => {
    expect(gapsOf([])).toEqual(['surgeon', 'anesthesia']);
    expect(gapsOf([], { shortCase: false })).toEqual(['surgeon', 'anesthesia']);
    expect(gapsOf(['surgeon'], { wantsAssistant: true })).toEqual(['assistant', 'anesthesia']);
    expect(gapsOf(['surgeon', 'anesthesia_provider'])).toEqual([]);
  });
});

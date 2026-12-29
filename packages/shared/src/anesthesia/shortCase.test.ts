// packages/shared/src/anesthesia/shortCase.test.ts
// The kind of a case: an older row and an unknown value read as an operation; a short case
// needs a kind from the draft list.
import { describe, expect, test } from 'bun:test';
import { DRAFT_LABEL } from './catalog';
import {
  CASE_KINDS,
  CASE_KIND_LIMITS,
  DEFAULT_CASE_KIND,
  SHORT_CASE_KINDS,
  SHORT_CASE_KINDS_NOTE,
  SHORT_CASE_KIND_LABELS,
  caseKindOf,
  isShortCase,
  shortCaseKindLabel,
  shortCaseKindOf,
  validateCaseKind,
} from './shortCase';

describe('the kind of a stored case', () => {
  test('a row from before round 2, and a value this build does not know, are an operation', () => {
    expect(DEFAULT_CASE_KIND).toBe('operation');
    for (const v of [undefined, null, '', 'operation', 'something_new', 7]) expect(caseKindOf(v)).toBe('operation');
    expect(caseKindOf('short')).toBe('short');
    expect(isShortCase({})).toBe(false);
    expect(isShortCase(null)).toBe(false);
    expect(isShortCase({ kind: 'short' })).toBe(true);
  });

  test('only a short case has a short kind', () => {
    expect(shortCaseKindOf({ kind: 'short', shortKind: 'nerve_block' })).toBe('nerve_block');
    expect(shortCaseKindOf({ kind: 'operation', shortKind: 'nerve_block' })).toBeNull();
    expect(shortCaseKindOf({ kind: 'short', shortKind: 'not_on_the_list' })).toBeNull();
    expect(shortCaseKindLabel('line')).toBe('Line placement');
    expect(shortCaseKindLabel('not_on_the_list')).toBe('Other');
  });
});

describe('the lists', () => {
  test('every short kind has a label and fits its column; the list is marked as a draft', () => {
    expect(SHORT_CASE_KINDS_NOTE).toBe(DRAFT_LABEL);
    for (const k of SHORT_CASE_KINDS) {
      expect(SHORT_CASE_KIND_LABELS[k].length).toBeGreaterThan(0);
      expect(k.length).toBeLessThanOrEqual(CASE_KIND_LIMITS.shortKindMax);
    }
    for (const k of CASE_KINDS) expect(k.length).toBeLessThanOrEqual(CASE_KIND_LIMITS.kindMax);
    expect(new Set(SHORT_CASE_KINDS).size).toBe(SHORT_CASE_KINDS.length);
  });
});

describe('a body that makes a case', () => {
  test('no kind is an operation with no short kind', () => {
    expect(validateCaseKind({})).toEqual({ ok: true, value: { kind: 'operation', shortKind: null } });
    expect(validateCaseKind({ kind: 'operation' })).toEqual({ ok: true, value: { kind: 'operation', shortKind: null } });
  });

  test('a short case needs a short kind from the list, in either spelling of the key', () => {
    expect(validateCaseKind({ kind: 'short', shortKind: 'airway_help' })).toEqual({
      ok: true,
      value: { kind: 'short', shortKind: 'airway_help' },
    });
    expect(validateCaseKind({ kind: 'short', short_kind: 'line' })).toEqual({
      ok: true,
      value: { kind: 'short', shortKind: 'line' },
    });
    expect(validateCaseKind({ kind: 'short' })).toEqual({ ok: false, errors: ['A short case needs shortKind.'] });
    const bad = validateCaseKind({ kind: 'short', shortKind: 'tea' });
    expect(bad.ok).toBe(false);
  });

  test('an operation takes no short kind; an unknown kind and a non-object are refused', () => {
    expect(validateCaseKind({ shortKind: 'line' })).toEqual({ ok: false, errors: ['shortKind is only for a short case.'] });
    expect(validateCaseKind({ kind: 'long' })).toEqual({ ok: false, errors: ['kind must be operation or short.'] });
    expect(validateCaseKind(null).ok).toBe(false);
    expect(validateCaseKind([]).ok).toBe(false);
  });
});

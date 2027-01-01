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
  SHORT_CASE_STARTS_NOW,
  validateCaseCreate,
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

describe('making a case', () => {
  // Ids are built here, not written out, so no long literal sits in the file.
  const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const monitors = Object.fromEntries(
    ['pulse_oximeter', 'bp_cuff', 'ecg', 'capnography', 'temperature'].map((k) => [k, { inUse: k === 'pulse_oximeter' }]),
  );
  const short = {
    id: uuid(1),
    patientId: uuid(2),
    kind: 'short',
    shortKind: 'nerve_block',
    createdAt: '2026-03-03T13:55:00.000Z',
    deviceId: 'device-1',
  };
  const operation = { ...short, kind: undefined, shortKind: undefined, operation: 'Tibial nail', staffingMode: 'provider', monitors };
  const errorsOf = (r: { ok: boolean; errors?: string[] }) => (r.ok ? [] : (r.errors ?? []));

  test('a short case needs its kind and nothing of an operation\'s setup', () => {
    const r = validateCaseCreate(short);
    expect(errorsOf(r)).toEqual([]);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      kind: 'short',
      shortKind: 'nerve_block',
      status: 'running',
      operation: 'Nerve block',
      templateKey: '',
      staffingMode: null,
      monitors: null,
      skippedSteps: [],
    });
  });

  test('it is always started now', () => {
    expect(validateCaseCreate({ ...short, status: 'running' }).ok).toBe(true);
    const planned = validateCaseCreate({ ...short, status: 'planned' });
    expect(errorsOf(planned)).toEqual([SHORT_CASE_STARTS_NOW]);
  });

  test('what was typed as its line is kept; a staffing mode and monitors are stored only when sent', () => {
    const r = validateCaseCreate({ ...short, operation: ' Block for the left arm ', staffingMode: 'provider', monitors });
    expect(r.ok && r.value.operation).toBe('Block for the left arm');
    expect(r.ok && r.value.staffingMode).toBe('provider');
    expect(r.ok && r.value.monitors?.pulse_oximeter.inUse).toBe(true);
    expect(validateCaseCreate({ ...short, staffingMode: 'nobody' }).ok).toBe(false);
  });

  test('it still needs its id, its patient, its time and its device', () => {
    const r = validateCaseCreate({ kind: 'short', shortKind: 'line' });
    expect(r.ok).toBe(false);
    expect(errorsOf(r).length).toBeGreaterThanOrEqual(4);
    expect(validateCaseCreate({ ...short, shortKind: undefined }).ok).toBe(false);
    expect(validateCaseCreate({ ...short, shortKind: 'tea' }).ok).toBe(false);
  });

  test('an operation is read as before, and says it is one', () => {
    const r = validateCaseCreate(operation);
    expect(errorsOf(r)).toEqual([]);
    expect(r.ok && r.value).toMatchObject({ kind: 'operation', shortKind: null, staffingMode: 'provider', status: 'running' });
    // Nothing of an operation's setup became optional.
    expect(validateCaseCreate({ ...operation, staffingMode: undefined }).ok).toBe(false);
    expect(validateCaseCreate({ ...operation, monitors: undefined }).ok).toBe(false);
    expect(validateCaseCreate({ ...operation, operation: '' }).ok).toBe(false);
    expect(validateCaseCreate({ ...operation, shortKind: 'line' }).ok).toBe(false);
    expect(validateCaseCreate({ ...operation, status: 'planned' }).ok).toBe(true);
  });
});

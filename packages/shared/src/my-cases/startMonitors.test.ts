// The start of a case from the My cases list (validateStartInput) checks monitors exactly as the
// record's own POST /cases (validateCaseInput) does: the same validator, the same refusals. It
// took any object before, and a case started with partly stored monitors could not be shown.
import { describe, expect, test } from 'bun:test';
import { validateCaseInput, validateMonitors, MONITOR_KEYS } from '../anesthesia/api';
import { validateStartInput } from './api';

const allInUse = Object.fromEntries(MONITOR_KEYS.map((k) => [k, { inUse: true }]));

/** POST /cases's messages about monitors for a body that is otherwise fine. */
function caseRefusal(monitors: unknown): string[] {
  const r = validateCaseInput({
    id: '00000000-0000-4000-8000-000000000001',
    patientId: '00000000-0000-4000-8000-000000000002',
    operation: 'Made-up operation',
    staffingMode: 'provider',
    createdAt: '2026-12-28T09:00:00.000Z',
    deviceId: 'made-up-device',
    monitors,
  });
  return r.ok ? [] : r.errors.filter((e) => e.startsWith('monitors'));
}

describe('monitors at the start from the list', () => {
  const bad: [string, unknown][] = [
    ['a monitor missing', { ...allInUse, ecg: undefined }],
    ['in use not true or false', { ...allInUse, capnography: { inUse: 'yes' } }],
    ['a monitor without its state', { ...allInUse, bp_cuff: null }],
    ['an empty object', {}],
    ['a list', [true, true, true, true, true]],
    ['text', 'all of them'],
  ];

  for (const [what, monitors] of bad) {
    test(`refused like POST /cases: ${what}`, () => {
      const expected = caseRefusal(monitors);
      expect(expected.length).toBeGreaterThan(0);
      const start = validateStartInput({ monitors });
      expect(start.ok).toBe(false);
      expect(start.ok ? [] : start.details).toEqual(expected);
      const shared = validateMonitors(monitors);
      expect(shared.ok ? [] : shared.errors).toEqual(expected);
    });
  }

  test('a full answer is kept as POST /cases keeps it (no reason for a monitor in use)', () => {
    const monitors = { ...allInUse, temperature: { inUse: false, reason: 'Made-up reason' }, ecg: { inUse: true, reason: 'dropped' }, extra: { inUse: true } };
    const start = validateStartInput({ monitors });
    expect(start.ok).toBe(true);
    const kept = start.ok ? start.value.monitors : undefined;
    expect(Object.keys(kept ?? {}).sort()).toEqual([...MONITOR_KEYS].sort());
    expect(kept?.temperature).toEqual({ inUse: false, reason: 'Made-up reason' });
    expect(kept?.ecg).toEqual({ inUse: true, reason: '' });
    expect(caseRefusal(monitors)).toEqual([]);
  });

  test('no monitors sent: nothing to check, as before', () => {
    expect(validateStartInput({})).toEqual({ ok: true, value: {} });
  });
});

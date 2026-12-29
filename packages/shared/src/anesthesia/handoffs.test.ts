// packages/shared/src/anesthesia/handoffs.test.ts
// After the case: where the patient went and who took over.
import { describe, expect, test } from 'bun:test';
import { DRAFT_LABEL } from './catalog';
import { INFUSION_STEPS_TABLE } from './infusions';
import {
  HANDOFFS_TABLE,
  PAPER_PAGE_SOURCE,
  ROUND2_ENTRY_TABLES,
  HANDOFF_DESTINATIONS,
  HANDOFF_DESTINATIONS_NOTE,
  HANDOFF_DESTINATION_LABELS,
  HANDOFF_LIMITS,
  currentHandoff,
  validateHandoffFields,
  type CaseHandoff,
} from './handoffs';

const USER = '11111111-1111-4111-8111-111111111111';

function handoff(id: string, minute: number, over: Partial<CaseHandoff> = {}): CaseHandoff {
  const t = new Date(Date.UTC(2026, 0, 5, 11, minute)).toISOString();
  return {
    id,
    caseId: 'case-1',
    happenedAt: t,
    enteredAt: t,
    authorId: null,
    authorName: 'Made-up Person',
    deviceId: 'device-1',
    status: 'final',
    struckAt: null,
    struckByName: null,
    wentTo: 'ward',
    wentToLabel: 'Ward',
    wentToNote: null,
    receiverUserId: null,
    receiverName: null,
    receiverRole: null,
    ...over,
  };
}

describe('the destinations', () => {
  test('the stored names round 2 adds', () => {
    expect([...ROUND2_ENTRY_TABLES]).toEqual([INFUSION_STEPS_TABLE, HANDOFFS_TABLE]);
    expect(PAPER_PAGE_SOURCE).toBe('anesthesia_paper');
    // patient_media.source is varchar(32).
    expect(PAPER_PAGE_SOURCE.length).toBeLessThanOrEqual(32);
  });

  test('the built-in list is a draft, and every key has a label that fits', () => {
    expect(HANDOFF_DESTINATIONS_NOTE).toBe(DRAFT_LABEL);
    expect([...HANDOFF_DESTINATIONS]).toEqual(['recovery_area', 'ward', 'intensive_care', 'home', 'another_hospital', 'other']);
    for (const k of HANDOFF_DESTINATIONS) {
      expect(HANDOFF_DESTINATION_LABELS[k].length).toBeGreaterThan(0);
      expect(HANDOFF_DESTINATION_LABELS[k].length).toBeLessThanOrEqual(HANDOFF_LIMITS.labelMax);
    }
  });
});

describe('the fields of a handoff', () => {
  test('a built-in place needs no label; nobody need take over', () => {
    expect(validateHandoffFields({ wentTo: 'home' })).toEqual({
      ok: true,
      value: { wentTo: 'home', wentToLabel: 'Home', wentToNote: null, receiverUserId: null, receiverName: null, receiverRole: null },
    });
  });

  test('a place a mission added keeps the label it was shown with', () => {
    const r = validateHandoffFields({ went_to: 'burns_unit', went_to_label: 'Burns unit', went_to_note: 'bed 4' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ wentTo: 'burns_unit', wentToLabel: 'Burns unit', wentToNote: 'bed 4' });
    expect(validateHandoffFields({ wentTo: 'burns_unit' })).toEqual({ ok: false, errors: ['wentToLabel is needed.'] });
  });

  test('the place must be a key', () => {
    for (const wentTo of [undefined, '', 'Burns Unit', 'a'.repeat(65), 7]) {
      expect(validateHandoffFields({ wentTo, wentToLabel: 'Somewhere' }).ok).toBe(false);
    }
  });

  test('a receiver is an account with its name, or a typed name with a typed role', () => {
    const account = validateHandoffFields({ wentTo: 'ward', receiverUserId: USER.toUpperCase(), receiverName: 'Made-up Nurse' });
    expect(account.ok).toBe(true);
    if (account.ok) expect(account.value.receiverUserId).toBe(USER);
    const typed = validateHandoffFields({ wentTo: 'ward', receiverName: 'Made-up Nurse', receiverRole: 'Ward nurse' });
    expect(typed.ok).toBe(true);
    expect(validateHandoffFields({ wentTo: 'ward', receiverUserId: USER }).ok).toBe(false);
    expect(validateHandoffFields({ wentTo: 'ward', receiverUserId: 'someone', receiverName: 'X' }).ok).toBe(false);
    expect(validateHandoffFields({ wentTo: 'ward', receiverRole: 'Ward nurse' }).ok).toBe(false);
  });

  test('long text is refused, not cut', () => {
    expect(validateHandoffFields({ wentTo: 'ward', wentToNote: 'n'.repeat(HANDOFF_LIMITS.noteMax + 1) }).ok).toBe(false);
    expect(validateHandoffFields({ wentTo: 'ward', wentToNote: 'n'.repeat(HANDOFF_LIMITS.noteMax) }).ok).toBe(true);
    expect(validateHandoffFields(undefined).ok).toBe(false);
  });
});

describe('the handoff in force', () => {
  test('is the newest one that is not struck', () => {
    expect(currentHandoff([])).toBeNull();
    const first = handoff('a', 0);
    const second = handoff('b', 5, { wentTo: 'intensive_care', wentToLabel: 'Intensive care' });
    expect(currentHandoff([second, first])?.id).toBe('b');
    expect(currentHandoff([first, { ...second, status: 'entered_in_error' }])?.id).toBe('a');
  });
});

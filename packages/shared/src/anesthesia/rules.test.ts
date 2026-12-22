// The rules the server applies to anesthesia writes (rules.ts): who writes, what a signed case
// takes, status order, and who is charting. No database: the web's service calls these.
import { describe, expect, test } from 'bun:test';
import { CHARTING_HANDOVER, CHARTING_TAKEN_OVER } from './api';
import {
  NOBODY_CHARTING,
  SIGNED_ENTRY_MESSAGE,
  SIGNED_STRIKE_MESSAGE,
  STATUS_ORDER_MESSAGE,
  canWriteAnesthesia,
  caseStatusRefusal,
  chartingEffectOfEntry,
  chartingEffectOfPatch,
  holdsCharting,
  signedCaseRefusal,
  signedStrikeRefusal,
  type ChartingHolder,
} from './rules';
import { CLINICIAN } from '../user/accountTypes';

const T = (clock: string) => `2026-03-03T${clock}:00.000Z`;

const amira = { userId: 'user-amira', userName: 'Dr Amira', deviceId: 'phone-a' };
const omar = { userId: 'user-omar', userName: 'Dr Omar', deviceId: 'phone-b' };
const heldByAmira: ChartingHolder = { ...amira, since: T('14:00') };

describe('who writes', () => {
  test('doctors write; triage and anything else read', () => {
    expect(canWriteAnesthesia(CLINICIAN)).toBe(true);
    expect(canWriteAnesthesia('Triage')).toBe(false);
    expect(canWriteAnesthesia('doctor')).toBe(false);
    expect(canWriteAnesthesia(undefined)).toBe(false);
    expect(canWriteAnesthesia(null)).toBe(false);
  });
});

describe('a signed case', () => {
  const signed = { status: 'signed' as const, signedAt: T('15:00') };

  test('times in the form sync delivers them read the same as ISO ones', () => {
    const synced = { status: 'signed' as const, signedAt: '2026-03-03 15:00:00.000000Z' };
    expect(signedCaseRefusal(synced, { addendum: false, enteredAt: T('14:59') })).toBeNull();
    expect(signedCaseRefusal(synced, { addendum: false, enteredAt: T('15:01') })).toBe(SIGNED_ENTRY_MESSAGE);
    expect(signedStrikeRefusal(synced, '2026-03-03 14:59:00Z')).toBeNull();
    expect(signedStrikeRefusal(synced, '2026-03-03 15:01:00Z')).toBe(SIGNED_STRIKE_MESSAGE);
  });

  test('an unsigned case takes any entry', () => {
    const running = { status: 'running' as const, signedAt: null };
    expect(signedCaseRefusal(running, { addendum: false, enteredAt: T('15:30') })).toBeNull();
    expect(signedStrikeRefusal(running, T('15:30'))).toBeNull();
  });

  test('refuses a normal entry typed after the signature', () => {
    expect(signedCaseRefusal(signed, { addendum: false, enteredAt: T('15:01') })).toBe(SIGNED_ENTRY_MESSAGE);
  });

  test('takes an addendum', () => {
    expect(signedCaseRefusal(signed, { addendum: true, enteredAt: T('16:00') })).toBeNull();
  });

  test('takes an entry typed before the signature that arrives after it', () => {
    expect(signedCaseRefusal(signed, { addendum: false, enteredAt: T('14:59') })).toBeNull();
    expect(signedCaseRefusal(signed, { addendum: false, enteredAt: T('15:00') })).toBeNull();
  });

  test('a signed case with no readable signature time refuses what is not an addendum', () => {
    const odd = { status: 'signed' as const, signedAt: null };
    expect(signedCaseRefusal(odd, { addendum: false, enteredAt: T('14:00') })).toBe(SIGNED_ENTRY_MESSAGE);
    expect(signedCaseRefusal(odd, { addendum: true, enteredAt: T('14:00') })).toBeNull();
  });

  test('a strike made before the signature stands; one made after is refused', () => {
    expect(signedStrikeRefusal(signed, T('14:30'))).toBeNull();
    expect(signedStrikeRefusal(signed, T('15:30'))).toBe(SIGNED_STRIKE_MESSAGE);
  });
});

describe('case status', () => {
  test('moves forward only', () => {
    expect(caseStatusRefusal('planned', 'running')).toBeNull();
    expect(caseStatusRefusal('running', 'recovery')).toBeNull();
    expect(caseStatusRefusal('running', 'signed')).toBeNull();
    expect(caseStatusRefusal('running', 'running')).toBeNull();
    expect(caseStatusRefusal('recovery', 'running')).toBe(STATUS_ORDER_MESSAGE);
    expect(caseStatusRefusal('signed', 'running')).toBe(STATUS_ORDER_MESSAGE);
    expect(caseStatusRefusal('signed', 'signed')).toBeNull();
  });
});

describe('who is charting', () => {
  const entry = (who: typeof amira, enteredAt: string, over: Record<string, unknown> = {}) =>
    chartingEffectOfEntry({
      caseStatus: 'running',
      holder: heldByAmira,
      requester: who,
      table: 'case_doses',
      enteredAt,
      ...over,
    });

  test('the charting user on the charting device holds it', () => {
    expect(holdsCharting(heldByAmira, amira)).toBe(true);
    expect(holdsCharting(heldByAmira, { userId: amira.userId, deviceId: 'tablet' })).toBe(false);
    expect(holdsCharting(heldByAmira, { userId: omar.userId, deviceId: amira.deviceId })).toBe(false);
    expect(holdsCharting(NOBODY_CHARTING, amira)).toBe(false);
  });

  test('a watcher without an account charts on a signed-in device: the device is what counts', () => {
    const watcher: ChartingHolder = { userId: null, userName: 'Nurse Salma', deviceId: 'phone-a', since: T('14:00') };
    expect(holdsCharting(watcher, amira)).toBe(true);
    expect(holdsCharting(watcher, omar)).toBe(false);
  });

  test('the first entry of a case starts charting, with no event', () => {
    const effect = chartingEffectOfEntry({
      caseStatus: 'planned',
      holder: NOBODY_CHARTING,
      requester: amira,
      table: 'case_readings',
      enteredAt: T('14:00'),
    });
    expect(effect).toEqual({ kind: 'start', holder: { ...amira, since: T('14:00') } });
  });

  test('entries from the charting user change nothing', () => {
    expect(entry(amira, T('14:10'))).toEqual({ kind: 'none' });
  });

  test('an entry from someone else is a take-over, recorded and not refused', () => {
    const effect = entry(omar, T('14:20'));
    expect(effect).toEqual({
      kind: 'take_over',
      holder: { ...omar, since: T('14:20') },
      eventKind: CHARTING_TAKEN_OVER,
      detail: 'Dr Omar took over charting from Dr Amira',
    });
  });

  test('the same user on another device is a take-over too', () => {
    const effect = entry({ ...amira, deviceId: 'tablet' }, T('14:20'));
    expect(effect.kind).toBe('take_over');
  });

  test('a surgical step from a second phone is not a take-over', () => {
    for (const eventKind of ['incision', 'tourniquet_up', 'tourniquet_down', 'surgery_end']) {
      expect(entry(omar, T('14:20'), { table: 'case_events', eventKind })).toEqual({ kind: 'none' });
    }
    expect(entry(omar, T('14:20'), { table: 'case_events', eventKind: 'note' }).kind).toBe('take_over');
  });

  test('naming staff or writing an assessment is not charting', () => {
    expect(entry(omar, T('14:20'), { table: 'case_staff' })).toEqual({ kind: 'none' });
    expect(entry(omar, T('14:20'), { table: 'anesthesia_assessments' })).toEqual({ kind: 'none' });
  });

  test('an entry typed before the holder took over only arrived late', () => {
    expect(entry(omar, T('13:50'))).toEqual({ kind: 'none' });
    expect(entry(omar, T('14:00'))).toEqual({ kind: 'none' });
  });

  test('a signed case keeps its last charting user', () => {
    expect(entry(omar, T('16:00'), { caseStatus: 'signed' })).toEqual({ kind: 'none' });
  });

  test('a handover by the charting user passes it on', () => {
    const next: ChartingHolder = { ...omar, since: T('14:30') };
    expect(
      chartingEffectOfPatch({ caseStatus: 'running', holder: heldByAmira, requester: amira, next }),
    ).toEqual({
      kind: 'handover',
      holder: next,
      eventKind: CHARTING_HANDOVER,
      detail: 'Dr Amira handed charting to Dr Omar',
    });
  });

  test('the same change by someone who is not charting is a take-over', () => {
    const next: ChartingHolder = { ...omar, since: T('14:30') };
    const effect = chartingEffectOfPatch({ caseStatus: 'running', holder: heldByAmira, requester: omar, next });
    expect(effect.kind).toBe('take_over');
    expect(effect.kind === 'take_over' && effect.detail).toBe('Dr Omar took over charting from Dr Amira');
  });

  test('a change dated at or before the current one is stale and does nothing', () => {
    const next: ChartingHolder = { ...omar, since: T('14:00') };
    expect(chartingEffectOfPatch({ caseStatus: 'running', holder: heldByAmira, requester: omar, next })).toEqual({
      kind: 'none',
    });
    const earlier: ChartingHolder = { ...omar, since: T('13:00') };
    expect(
      chartingEffectOfPatch({ caseStatus: 'running', holder: heldByAmira, requester: amira, next: earlier }),
    ).toEqual({ kind: 'none' });
  });

  test('sending the same holder again does nothing; a signed case keeps its holder', () => {
    const again: ChartingHolder = { ...amira, since: T('14:30') };
    expect(chartingEffectOfPatch({ caseStatus: 'running', holder: heldByAmira, requester: amira, next: again })).toEqual({
      kind: 'none',
    });
    const next: ChartingHolder = { ...omar, since: T('16:00') };
    expect(chartingEffectOfPatch({ caseStatus: 'signed', holder: heldByAmira, requester: amira, next })).toEqual({
      kind: 'none',
    });
  });

  test('a person without a name reads as someone', () => {
    const effect = chartingEffectOfPatch({
      caseStatus: 'running',
      holder: { ...heldByAmira, userName: null },
      requester: amira,
      next: { userId: null, userName: ' ', deviceId: 'phone-a', since: T('14:30') },
    });
    expect(effect.kind === 'handover' && effect.detail).toBe('someone handed charting to someone');
  });
});

// packages/shared/src/anesthesia/serverEntries.test.ts
// The entry tables the server's routes take: the first contract's eight and round 2's two.
import { describe, expect, test } from 'bun:test';
import { ANESTHESIA_TABLE_ORDER, ENTRY_ROUTE_SEGMENTS } from './api';
import { ROUND2_ENTRY_TABLES } from './handoffs';
import {
  ROUND2_ENTRY_ROUTE_SEGMENTS,
  SERVER_ENTRY_ROUTE_SEGMENTS,
  isRound2EntryTable,
  isServerEntrySegment,
  validateServerEntryInput,
  validateServerEntryPatch,
} from './serverEntries';

// Ids are built here, not written out, so no long literal sits in the file.
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const T = (clock: string) => `2026-03-03T${clock}:00.000Z`;
const base = (n: number, over: Record<string, unknown> = {}) => ({
  id: uuid(n),
  caseId: uuid(1),
  happenedAt: T('14:05'),
  enteredAt: T('14:06'),
  authorName: 'Dr Test',
  deviceId: 'device-1',
  ...over,
});
const errorsOf = (r: { ok: boolean; errors?: string[] }) => (r.ok ? [] : (r.errors ?? []));

describe('names', () => {
  test('the two new tables have the segments the contract names', () => {
    expect(ROUND2_ENTRY_ROUTE_SEGMENTS).toEqual({ 'infusion-steps': 'case_infusion_steps', handoffs: 'case_handoffs' });
    expect(Object.values(ROUND2_ENTRY_ROUTE_SEGMENTS).sort()).toEqual([...ROUND2_ENTRY_TABLES].sort());
  });

  test('the server takes the first contract\'s eight and the two new ones', () => {
    expect(Object.keys(SERVER_ENTRY_ROUTE_SEGMENTS).sort()).toEqual(
      [...Object.keys(ENTRY_ROUTE_SEGMENTS), 'infusion-steps', 'handoffs'].sort(),
    );
    expect(isServerEntrySegment('infusion-steps')).toBe(true);
    expect(isServerEntrySegment('handoffs')).toBe(true);
    expect(isServerEntrySegment('doses')).toBe(true);
    expect(isServerEntrySegment('requests')).toBe(false);
    expect(isServerEntrySegment('mission-settings')).toBe(false);
    expect(isServerEntrySegment('toString')).toBe(false);
  });

  test('the first contract\'s own lists are as they were: a phone builds its uploads from them', () => {
    expect(Object.keys(ENTRY_ROUTE_SEGMENTS)).toHaveLength(8);
    expect(ANESTHESIA_TABLE_ORDER).toHaveLength(12);
    for (const table of ROUND2_ENTRY_TABLES) {
      expect(Object.values(ENTRY_ROUTE_SEGMENTS) as string[]).not.toContain(table);
      expect(ANESTHESIA_TABLE_ORDER as readonly string[]).not.toContain(table);
      expect(isRound2EntryTable(table)).toBe(true);
    }
    expect(isRound2EntryTable('case_doses')).toBe(false);
  });
});

describe('a step of a drip', () => {
  const start = base(10, { infusionId: uuid(10), step: 'start', drug: 'Propofol', rate: 20, rateUnit: 'ml/h' });

  test('reads the entry fields and the drip\'s own', () => {
    const r = validateServerEntryInput('case_infusion_steps', start);
    expect(errorsOf(r)).toEqual([]);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      id: uuid(10),
      caseId: uuid(1),
      infusionId: uuid(10),
      step: 'start',
      drug: 'Propofol',
      rate: 20,
      rateUnit: 'ml/h',
      total: null,
      status: 'final',
    });
  });

  test('column names are read as well', () => {
    const r = validateServerEntryInput('case_infusion_steps', {
      id: uuid(11),
      case_id: uuid(1),
      happened_at: T('14:20'),
      entered_at: T('14:20'),
      device_id: 'device-1',
      infusion_id: uuid(10),
      step: 'stop',
      drug: 'Propofol',
      total: 12,
      total_unit: 'ml',
      total_source: 'typed',
    });
    expect(errorsOf(r)).toEqual([]);
  });

  test('a stop may come without its start: only its own fields are checked', () => {
    const r = validateServerEntryInput('case_infusion_steps', base(12, { infusionId: uuid(99), step: 'stop', drug: 'Propofol' }));
    expect(errorsOf(r)).toEqual([]);
  });

  test('the entry rules and the drip rules are both applied', () => {
    const r = validateServerEntryInput('case_infusion_steps', { ...start, deviceId: '', rate: 0 });
    expect(r.ok).toBe(false);
    expect(errorsOf(r).length).toBeGreaterThanOrEqual(2);
    expect(validateServerEntryInput('case_infusion_steps', 'x').ok).toBe(false);
  });

  test('a total is never worked out: a stop with no total stays without one', () => {
    const r = validateServerEntryInput('case_infusion_steps', base(13, { infusionId: uuid(10), step: 'stop', drug: 'Propofol' }));
    expect(r.ok && r.value.total).toBe(null);
    expect(r.ok && r.value.totalSource).toBe(null);
  });
});

describe('a handoff', () => {
  test('reads the entry fields and where the patient went', () => {
    const r = validateServerEntryInput('case_handoffs', base(20, { wentTo: 'ward', receiverName: 'Nurse Made-up', receiverRole: 'Ward nurse' }));
    expect(errorsOf(r)).toEqual([]);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ wentTo: 'ward', wentToLabel: 'Ward', receiverName: 'Nurse Made-up', receiverUserId: null });
  });

  test('a place of the mission\'s own list needs its label', () => {
    expect(validateServerEntryInput('case_handoffs', base(21, { wentTo: 'tent_two' })).ok).toBe(false);
    expect(validateServerEntryInput('case_handoffs', base(21, { wentTo: 'tent_two', wentToLabel: 'Tent 2' })).ok).toBe(true);
  });
});

describe('the first contract\'s tables', () => {
  test('are read exactly as before', () => {
    const dose = base(30, { drug: 'Ketamine', dose: 50, unit: 'mg', route: 'IV' });
    const r = validateServerEntryInput('case_doses', dose);
    expect(errorsOf(r)).toEqual([]);
  });
});

describe('a change to a stored entry', () => {
  const strike = { status: 'entered_in_error', struckAt: T('15:00') };

  test('a strike, for round 2\'s tables as for a dose', () => {
    expect(validateServerEntryPatch('case_infusion_steps', strike).ok).toBe(true);
    expect(validateServerEntryPatch('case_handoffs', strike).ok).toBe(true);
    expect(validateServerEntryPatch('case_doses', strike).ok).toBe(true);
  });

  test('and nothing else', () => {
    expect(validateServerEntryPatch('case_infusion_steps', { rate: 30 }).ok).toBe(false);
    expect(validateServerEntryPatch('case_infusion_steps', { ...strike, rate: 30 }).ok).toBe(false);
    expect(validateServerEntryPatch('case_handoffs', { wentTo: 'home' }).ok).toBe(false);
    expect(validateServerEntryPatch('case_handoffs', { untilAt: T('15:00') }).ok).toBe(false);
  });
});

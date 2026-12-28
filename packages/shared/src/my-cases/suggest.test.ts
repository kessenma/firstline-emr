// Suggest a plan and Order this day (next.md §4): the rules, and properties that hold for any
// input (never past the day length, nobody in two rooms at once, nothing planned moves, every
// patient placed or given a reason).
import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_SUGGEST_SETTINGS,
  SUGGEST_DAY_MINUTES,
  caseMinutes,
  dayLengthMinutes,
  minutesFor,
  operationFor,
  orderRoomDay,
  resolveSuggestSettings,
  suggestPlan,
  teamKey,
  type RoomTeam,
  type SuggestExistingCase,
  type SuggestInput,
  type SuggestPatient,
  type SuggestPerson,
  type SuggestResult,
} from './suggest';

const D1 = '2027-01-25';
const D2 = '2027-01-26';
const D3 = '2027-01-27';
const FILL = { packing: 'fill' } as const;

const kid = (id: string, dob: string, extra: Partial<SuggestPatient> = {}): SuggestPatient => ({ id, dob, specialties: ['Pediatrics'], ...extra });

describe('suggestPlan: packing and limits', () => {
  test('fills the first room-day first and never past the day length', () => {
    const pool = Array.from({ length: 10 }, (_, i) => kid(`p${i}`, `201${i}-01-01`, { plannedMinutes: 120 }));
    const r = suggestPlan({ days: [D1, D2], rooms: ['OR 1'], pool, existing: [], settings: FILL });
    // 480 minutes a day, 120 each: 4 a day, 8 placed, then one standby per day.
    const inRoom = r.placements.filter((p) => !p.standby);
    expect(inRoom.filter((p) => p.day === D1)).toHaveLength(4);
    expect(inRoom.filter((p) => p.day === D2)).toHaveLength(4);
    expect(r.placements.filter((p) => p.standby)).toHaveLength(2);
    expect(r.misses).toHaveLength(0);
  });

  test('a patient that fits nowhere is left waiting with "Days full"', () => {
    const pool = Array.from({ length: 6 }, (_, i) => kid(`p${i}`, `201${i}-01-01`, { plannedMinutes: 240 }));
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool, existing: [], settings: { packing: 'fill', assistantRules: { keepStandby: false } } });
    expect(r.placements).toHaveLength(2);
    expect(r.misses.map((m) => m.reason)).toEqual(['Days full', 'Days full', 'Days full', 'Days full']);
  });

  test('minutes default to 60 when a patient has none', () => {
    expect(caseMinutes(null)).toBe(60);
    expect(caseMinutes(0)).toBe(60);
    expect(caseMinutes(45)).toBe(45);
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01')], existing: [] });
    expect(r.placements[0]!.minutes).toBe(60);
  });

  test('longer than a whole day, no rooms, no days: each a reason', () => {
    expect(suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01', { plannedMinutes: 600 })], existing: [] }).misses[0]!.reason).toBe(
      'Longer than a whole day (600 min)',
    );
    expect(suggestPlan({ days: [D1], rooms: [], pool: [kid('a', '2015-01-01')], existing: [] }).misses[0]!.reason).toBe('No rooms set for this mission');
    expect(suggestPlan({ days: [D1], lockedDays: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01')], existing: [] }).misses[0]!.reason).toBe(
      'No open days to plan',
    );
  });

  test('existing cases take their minutes; new ones are numbered after them', () => {
    const existing: SuggestExistingCase[] = [
      { id: 'c1', patientId: 'x', day: D1, room: 'OR 1', listPosition: 1, minutes: 400, standby: false, cancelled: false, people: [] },
    ];
    const r = suggestPlan({ days: [D1, D2], rooms: ['OR 1'], pool: [kid('a', '2015-01-01', { plannedMinutes: 90 }), kid('b', '2016-01-01', { plannedMinutes: 60 })], existing, settings: FILL });
    const a = r.placements.find((p) => p.patientId === 'a')!;
    const b = r.placements.find((p) => p.patientId === 'b')!;
    // 80 minutes left on D1: the 60-minute case fits there, the 90-minute one goes to D2.
    expect(b.day).toBe(D1);
    expect(b.listPosition).toBe(2);
    expect(a.day).toBe(D2);
  });

  test('a patient who already has a case is not placed again', () => {
    const existing: SuggestExistingCase[] = [
      { id: 'c1', patientId: 'a', day: D1, room: 'OR 1', listPosition: 1, minutes: 60, standby: false, cancelled: false, people: [] },
    ];
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01')], existing });
    expect(r.placements).toHaveLength(0);
    expect(r.misses).toEqual([{ patientId: 'a', reason: 'Already has a case' }]);
  });

  test('priority first, then complex early, then longest first', () => {
    const pool = [
      kid('routine-long', '2015-01-01', { plannedMinutes: 200, complex: false }),
      kid('urgent', '2015-01-01', { plannedMinutes: 60, priority: 'Urgent' }),
      kid('complex', '2015-01-01', { plannedMinutes: 90, complex: true }),
    ];
    // Room for 300 minutes on D1 only: the urgent and the complex case get it first.
    const r = suggestPlan({ days: [D1, D2], rooms: ['OR 1'], dayMinutes: 300, pool, existing: [], settings: FILL });
    const day = (id: string) => r.placements.find((p) => p.patientId === id)!.day;
    expect(day('urgent')).toBe(D1);
    expect(day('complex')).toBe(D1);
    expect(day('routine-long')).toBe(D2);
    expect(r.placements.find((p) => p.patientId === 'complex')!.reasons).toContain('Complex case: early in the trip');
    expect(r.placements.find((p) => p.patientId === 'urgent')!.reasons[0]).toBe('Urgent: first day with time');
  });

  test('keeps one standby per day from what did not fit', () => {
    const pool = Array.from({ length: 5 }, (_, i) => kid(`p${i}`, `201${i}-01-01`, { plannedMinutes: 240 }));
    const r = suggestPlan({ days: [D1, D2], rooms: ['OR 1'], pool, existing: [], settings: FILL });
    const sb = r.placements.filter((p) => p.standby);
    expect(sb.map((p) => p.day)).toEqual([D1]);
    expect(sb[0]!.reasons[0]).toContain('Standby on');
    // Four placed in rooms, one standby, nobody left: D2's standby has nobody to take.
    expect(r.misses).toHaveLength(0);
  });
});

describe('suggestPlan: order of a day', () => {
  test('day 1: older, larger child first, then youngest first', () => {
    const pool = [kid('baby', '2025-06-01'), kid('ten', '2016-03-01', { weightKg: 30 }), kid('four', '2022-01-01'), kid('twelve', '2014-05-01', { weightKg: 40 })];
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], firstMissionDay: D1, pool, existing: [] });
    const order = [...r.placements].sort((a, b) => a.listPosition! - b.listPosition!).map((p) => p.patientId);
    expect(order).toEqual(['twelve', 'baby', 'four', 'ten']);
    expect(r.placements.find((p) => p.patientId === 'twelve')!.reasons).toContain('Day 1, first case: older, larger child');
    expect(r.placements.find((p) => p.patientId === 'baby')!.reasons).toContain('Youngest first');
  });

  test('day 1: an adult is never the "older child"; with no child the day is youngest first', () => {
    const adults = [kid('fifty', '1976-01-01'), kid('thirty', '1996-01-01')];
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], firstMissionDay: D1, pool: adults, existing: [] });
    const order = [...r.placements].sort((a, b) => a.listPosition! - b.listPosition!).map((p) => p.patientId);
    expect(order).toEqual(['thirty', 'fifty']);
    const mixed = suggestPlan({ days: [D1], rooms: ['OR 1'], firstMissionDay: D1, pool: [...adults, kid('nine', '2017-05-01')], existing: [] });
    expect([...mixed.placements].sort((a, b) => a.listPosition! - b.listPosition!)[0]!.patientId).toBe('nine');
  });

  test('other days: youngest first', () => {
    const pool = [kid('ten', '2016-03-01'), kid('baby', '2025-06-01'), kid('four', '2022-01-01')];
    const r = suggestPlan({ days: [D2], rooms: ['OR 1'], firstMissionDay: D1, pool, existing: [] });
    const order = [...r.placements].sort((a, b) => a.listPosition! - b.listPosition!).map((p) => p.patientId);
    expect(order).toEqual(['baby', 'four', 'ten']);
  });

  test('orderRoomDay keeps the order of cases whose ages it does not know', () => {
    const out = orderRoomDay(
      [
        { id: 'z', status: 'planned', listPosition: 1 },
        { id: 'a', status: 'planned', listPosition: 2 },
        { id: 'young', status: 'planned', listPosition: 3, dob: '2024-01-01' },
      ],
      { firstOfMission: false },
    );
    expect(out.map((o) => o.id)).toEqual(['young', 'z', 'a']);
  });

  test('orderRoomDay keeps started cases on top and orders the rest', () => {
    const out = orderRoomDay(
      [
        { id: 'run', status: 'running', listPosition: 2, dob: '2010-01-01' },
        { id: 'old', status: 'planned', listPosition: 1, dob: '2012-01-01' },
        { id: 'young', status: 'planned', listPosition: 3, dob: '2024-01-01' },
        { id: 'sb', status: 'planned', listPosition: 4, dob: '2025-01-01', standby: true },
      ],
      { firstOfMission: false },
    );
    expect(out.map((o) => [o.id, o.listPosition])).toEqual([
      ['run', 1],
      ['young', 2],
      ['old', 3],
    ]);
  });
});

describe('suggestPlan: people come only from room teams', () => {
  const omar = { userId: 'u-omar', name: 'Omar Khalil', specialties: ['Trauma'] };
  const lina = { userId: 'u-lina', name: 'Lina Mansour', specialties: ['Pediatrics'] };
  const lina2 = { userId: 'u-noor', name: 'Noor Haddad', specialties: ['Pediatrics'] };

  test('a specialty no surgeon on the mission holds: left waiting with that reason', () => {
    const r = suggestPlan({
      days: [D1],
      rooms: ['OR 1'],
      pool: [kid('a', '2015-01-01'), kid('b', '2015-01-01', { specialties: ['Spine'] })],
      existing: [],
      missionSurgeons: [lina, omar],
    });
    expect(r.placements.map((p) => p.patientId)).toEqual(['a']);
    expect(r.misses).toEqual([{ patientId: 'b', reason: 'No Spine surgeon on this mission' }]);
  });

  test('without a team the surgeon is a gap', () => {
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01')], existing: [] });
    expect(r.placements[0]!.people).toEqual([]);
    expect(r.placements[0]!.reasons).toContain('Surgeon left open (no room team)');
  });

  test('a patient only goes to a room whose surgeon holds their specialty', () => {
    const teams: Record<string, RoomTeam> = { [teamKey(D1, 'OR 1')]: { surgeon: omar }, [teamKey(D1, 'OR 2')]: { surgeon: lina } };
    const r = suggestPlan({ days: [D1], rooms: ['OR 1', 'OR 2'], pool: [kid('a', '2015-01-01')], existing: [], teams });
    expect(r.placements[0]!.room).toBe('OR 2');
    expect(r.placements[0]!.people).toEqual([{ role: 'surgeon', userId: 'u-lina', name: 'Lina Mansour' }]);
  });

  test('no surgeon of the specialty on any team with time: a reason, not a placement', () => {
    const teams: Record<string, RoomTeam> = { [teamKey(D1, 'OR 1')]: { surgeon: omar } };
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01')], existing: [], teams });
    expect(r.placements).toHaveLength(0);
    expect(r.misses[0]!.reason).toBe('No Pediatrics surgeon on a room team with time left');
  });

  test('balances surgeons of one specialty by booked minutes', () => {
    const teams: Record<string, RoomTeam> = { [teamKey(D1, 'OR 1')]: { surgeon: lina }, [teamKey(D1, 'OR 2')]: { surgeon: lina2 } };
    const pool = Array.from({ length: 4 }, (_, i) => kid(`p${i}`, `201${i}-01-01`));
    const r = suggestPlan({ days: [D1], rooms: ['OR 1', 'OR 2'], pool, existing: [], teams, settings: FILL });
    const per = (room: string) => r.placements.filter((p) => p.room === room).length;
    expect(per('OR 1')).toBe(2);
    expect(per('OR 2')).toBe(2);
    expect(r.placements[0]!.reasons.some((x) => x.includes('least booked'))).toBe(true);
  });

  test('the same person on two room teams is never in two rooms at once', () => {
    const anesthetist = { userId: 'u-ana', name: 'Rana Aziz' };
    const teams: Record<string, RoomTeam> = {
      [teamKey(D1, 'OR 1')]: { surgeon: lina, anesthesia: anesthetist },
      [teamKey(D1, 'OR 2')]: { surgeon: lina2, anesthesia: anesthetist },
    };
    const pool = Array.from({ length: 4 }, (_, i) => kid(`p${i}`, `201${i}-01-01`));
    const r = suggestPlan({ days: [D1], rooms: ['OR 1', 'OR 2'], pool, existing: [], teams });
    expect(clashes({ days: [D1], rooms: ['OR 1', 'OR 2'], pool, existing: [], teams }, r)).toEqual([]);
    expect(r.placements.some((p) => p.reasons.some((x) => x.startsWith('Rana Aziz is in')))).toBe(true);
  });
});

describe('settings', () => {
  test('missing or odd values fall back to the defaults', () => {
    const s = resolveSuggestSettings({ fillTargetPercent: 20, packing: 'odd' as never, assistantRules: { youngestFirst: false, complexEarly: { weight: 9 } }, dayStart: '7:00' });
    expect(s.fillTargetPercent).toBe(50);
    expect(s.packing).toBe('spread');
    expect(s.peopleMode).toBe('room_teams');
    expect(s.assistantRules.youngestFirst).toEqual({ on: false, weight: 3 });
    expect(s.assistantRules.complexEarly).toEqual({ on: true, weight: 5 });
    expect(s.dayStart).toBe('08:00');
    expect(resolveSuggestSettings(null)).toEqual(DEFAULT_SUGGEST_SETTINGS as never);
  });

  test('day length from start and end; 480 when they make no sense', () => {
    expect(dayLengthMinutes('07:30', '15:00')).toBe(450);
    expect(dayLengthMinutes('16:00', '08:00')).toBe(480);
    expect(dayLengthMinutes(null, undefined)).toBe(480);
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01', { plannedMinutes: 300 })], existing: [], settings: { dayStart: '08:00', dayEnd: '12:00' } });
    expect(r.misses[0]!.reason).toBe('Longer than a whole day (300 min)');
  });
});

describe('minutes and operation', () => {
  const settings = resolveSuggestSettings({ specialtyMinutes: { Orthopedics: 150 } });
  test('planned, then clearing, then learned, then specialty default, then 60', () => {
    expect(minutesFor({ plannedMinutes: 45, clearingMinutes: 90, learnedMinutes: 70 }, settings)).toEqual({ minutes: 45, reason: '45 min as planned' });
    expect(minutesFor({ clearingMinutes: 90, learnedMinutes: 70 }, settings)).toEqual({ minutes: 90, reason: '90 min from clearing' });
    expect(minutesFor({ clearingMinutes: 90, learnedMinutes: 70 }, { ...settings, useClearingPlan: false }).minutes).toBe(70);
    expect(minutesFor({ learnedMinutes: 70, specialties: ['orthopedics'] }, settings).minutes).toBe(70);
    expect(minutesFor({ specialties: ['orthopedics'] }, settings)).toEqual({ minutes: 150, reason: '150 min: Orthopedics default' });
    expect(minutesFor({ specialties: ['Hand'] }, settings)).toEqual({ minutes: 60, reason: '60 min: no minutes known' });
  });

  test('the operation from clearing when the setting is on', () => {
    expect(operationFor({ operation: 'Operation to confirm', clearingOperation: ' Cleft lip repair ' }, true)).toBe('Cleft lip repair');
    expect(operationFor({ operation: 'Operation to confirm', clearingOperation: 'Cleft lip repair' }, false)).toBe('Operation to confirm');
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01', { clearingOperation: 'Hernia repair', clearingMinutes: 75 })], existing: [] });
    expect(r.placements[0]!.operation).toBe('Hernia repair');
    expect(r.placements[0]!.minutes).toBe(75);
    expect(r.placements[0]!.reasons).toContain('75 min from clearing');
  });
});

describe('packing: spread or fill', () => {
  const pool = Array.from({ length: 6 }, (_, i) => kid(`p${i}`, `201${i}-01-01`, { plannedMinutes: 90 }));
  test('spread puts each room-day to the target before any goes past it', () => {
    // 80% of 480 = 384: four 90-minute cases a day. Six cases over three days: the least full first.
    const r = suggestPlan({ days: [D1, D2, D3], rooms: ['OR 1'], pool, existing: [] });
    const per = (d: string) => r.placements.filter((p) => p.day === d).length;
    expect([per(D1), per(D2), per(D3)]).toEqual([2, 2, 2]);
    expect(r.placements[0]!.reasons[0]).toBe('Spread: least full day');
  });

  test('fill fills the first days first', () => {
    const r = suggestPlan({ days: [D1, D2, D3], rooms: ['OR 1'], pool, existing: [], settings: FILL });
    const per = (d: string) => r.placements.filter((p) => p.day === d).length;
    expect([per(D1), per(D2), per(D3)]).toEqual([5, 1, 0]);
  });

  test('spread goes past the target only when every room-day is at it', () => {
    // 100 minutes: three a day stay under 384, the fourth goes past it (400, still under 480).
    const many = Array.from({ length: 8 }, (_, i) => kid(`p${i}`, `201${i}-01-01`, { plannedMinutes: 100 }));
    const r = suggestPlan({ days: [D1, D2], rooms: ['OR 1'], pool: many, existing: [], settings: { assistantRules: { keepStandby: false } } });
    expect(r.placements).toHaveLength(8);
    expect(r.placements.some((p) => p.reasons[0] === 'Every day past 80%: least full day')).toBe(true);
  });
});

describe('rule weights', () => {
  test('complex early: on, a complex case takes an early day; off, the least full one', () => {
    // Day 1 already holds 240 minutes: spread alone would put the case on day 3.
    const existing: SuggestExistingCase[] = [
      { id: 'e1', patientId: 'x', day: D1, room: 'OR 1', listPosition: 1, minutes: 240, standby: false, cancelled: false, people: [] },
      { id: 'e2', patientId: 'y', day: D2, room: 'OR 1', listPosition: 1, minutes: 60, standby: false, cancelled: false, people: [] },
    ];
    const base = { days: [D1, D2, D3], rooms: ['OR 1'], pool: [kid('c', '2015-01-01', { plannedMinutes: 60, complex: true })], existing };
    expect(suggestPlan({ ...base, settings: { assistantRules: { complexEarly: false } } }).placements[0]!.day).toBe(D3);
    const heavy = suggestPlan({ ...base, settings: { assistantRules: { complexEarly: { weight: 5 } } } }).placements[0]!;
    expect(heavy.day).toBe(D1);
    expect(heavy.reasons).toContain('Complex case: early in the trip');
    expect(suggestPlan({ ...base, settings: { assistantRules: { complexEarly: { weight: 1 } } } }).placements[0]!.day).toBe(D2);
  });
});

describe('people: by load', () => {
  const ana: SuggestPerson = { userId: 'u-ana', name: 'Ana Ortiz', specialties: ['Orthopedics'] };
  const bo: SuggestPerson = { userId: 'u-bo', name: 'Bo Lind', specialties: ['Orthopedics'] };
  const cy: SuggestPerson = { userId: 'u-cy', name: 'Cy Park', specialties: ['Pediatrics'] };
  const ortho = (id: string) => kid(id, '2014-01-01', { specialties: ['Orthopedics'] });

  test('a surgeon of the specialty with the fewest planned minutes, ties by name', () => {
    const existing: SuggestExistingCase[] = [
      { id: 'e1', patientId: 'x', day: D1, room: 'OR 2', listPosition: 1, minutes: 120, standby: false, cancelled: false, people: [{ userId: 'u-ana', name: 'Ana Ortiz', role: 'surgeon' }] },
    ];
    const r = suggestPlan({ days: [D1], rooms: ['OR 1', 'OR 2'], pool: [ortho('a')], existing, missionSurgeons: [cy, bo, ana], settings: { peopleMode: 'by_load' } });
    expect(r.placements[0]!.people).toEqual([{ role: 'surgeon', userId: 'u-bo', name: 'Bo Lind' }]);
    expect(r.placements[0]!.reasons).toContain('Orthopedics → Bo Lind, fewest planned minutes');
    const tie = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [ortho('a')], existing: [], missionSurgeons: [bo, ana], settings: { peopleMode: 'by_load' } });
    expect(tie.placements[0]!.people[0]!.name).toBe('Ana Ortiz');
  });

  test('a patient with no specialty gets no surgeon, with a reason', () => {
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [kid('a', '2015-01-01', { specialties: [] })], existing: [], missionSurgeons: [ana], settings: { peopleMode: 'by_load' } });
    expect(r.placements[0]!.people).toEqual([]);
    expect(r.placements[0]!.reasons).toContain('No specialty on the chart: surgeon left open');
  });

  test('anesthesia still comes from the room team', () => {
    const teams: Record<string, RoomTeam> = { [teamKey(D1, 'OR 1')]: { surgeon: cy, anesthesia: { userId: 'u-rana', name: 'Rana Aziz' } } };
    const r = suggestPlan({ days: [D1], rooms: ['OR 1'], pool: [ortho('a')], existing: [], teams, missionSurgeons: [ana, cy], settings: { peopleMode: 'by_load' } });
    expect(r.placements[0]!.people.map((p) => p.role)).toEqual(['surgeon', 'anesthesia_provider']);
    expect(r.placements[0]!.people[0]!.name).toBe('Ana Ortiz');
  });
});

// ─── Properties over random inputs ────────────────────────────────────────────────────────────

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SPECS = ['Pediatrics', 'Trauma', 'Hand', 'Spine'];

function randomInput(seed: number): SuggestInput {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const days = Array.from({ length: int(1, 5) }, (_, i) => `2027-02-${String(10 + i).padStart(2, '0')}`);
  const rooms = Array.from({ length: int(1, 3) }, (_, i) => `OR ${i + 1}`);
  const staff = Array.from({ length: int(2, 6) }, (_, i) => ({ userId: `u${i}`, name: `Person ${i}`, specialties: [pick(SPECS)] }));
  const teams: Record<string, RoomTeam> = {};
  for (const d of days)
    for (const room of rooms)
      if (r() < 0.6) teams[teamKey(d, room)] = { surgeon: r() < 0.8 ? pick(staff) : null, anesthesia: r() < 0.7 ? pick(staff) : null, assistant: r() < 0.4 ? pick(staff) : null };
  const existing: SuggestExistingCase[] = [];
  for (const d of days)
    for (const room of rooms) {
      let used = 0;
      const n = int(0, 3);
      for (let i = 0; i < n; i++) {
        const m = pick([30, 45, 60, 90, 120, 180]);
        if (used + m > SUGGEST_DAY_MINUTES) break;
        used += m;
        existing.push({
          id: `e-${d}-${room}-${i}`,
          patientId: `ep-${d}-${room}-${i}`,
          day: d,
          room,
          listPosition: i + 1,
          minutes: m,
          standby: false,
          cancelled: r() < 0.1,
          people: [],
        });
      }
    }
  const pool: SuggestPatient[] = Array.from({ length: int(0, 25) }, (_, i) => ({
    id: `p${i}`,
    clearingMinutes: r() < 0.3 ? pick([45, 90, 150]) : null,
    dob: r() < 0.9 ? `${int(1960, 2025)}-${String(int(1, 12)).padStart(2, '0')}-15` : null,
    weightKg: r() < 0.7 ? int(4, 90) : null,
    specialties: r() < 0.85 ? [pick(SPECS)] : [],
    plannedMinutes: r() < 0.6 ? pick([30, 45, 60, 90, 120, 180, 240, 500]) : null,
    priority: pick(['Routine', 'Urgent', 'Not Selected', null]),
  }));
  return {
    days,
    rooms,
    firstMissionDay: days[0],
    pool,
    existing,
    teams,
    lockedDays: r() < 0.2 ? [days[0]!] : [],
    missionSurgeons: r() < 0.5 ? staff : undefined,
    settings: {
      packing: r() < 0.5 ? 'spread' : 'fill',
      peopleMode: r() < 0.5 ? 'room_teams' : 'by_load',
      fillTargetPercent: pick([60, 80, 100]),
      specialtyMinutes: r() < 0.5 ? { Trauma: 150 } : {},
      assistantRules: { complexEarly: { on: r() < 0.8, weight: int(1, 5) }, balanceSurgeons: { weight: int(1, 5) } },
    },
  };
}

/** Person clashes that involve a suggested case: same person, same day, two rooms, overlapping. */
function clashes(input: SuggestInput, out: SuggestResult): string[] {
  type Row = { id: string; day: string; room: string; pos: number; minutes: number; who: string[]; suggested: boolean };
  const rows: Row[] = [
    ...input.existing
      .filter((c) => !c.cancelled && !c.standby && c.day && c.room)
      .map((c) => ({ id: c.id, day: c.day!, room: c.room!, pos: c.listPosition ?? 1e9, minutes: caseMinutes(c.minutes), who: c.people.map((p) => p.userId ?? p.name), suggested: false })),
    ...out.placements
      .filter((p) => !p.standby)
      .map((p) => ({ id: p.patientId, day: p.day, room: p.room!, pos: p.listPosition!, minutes: p.minutes, who: p.people.map((x) => x.userId ?? x.name), suggested: true })),
  ];
  const times = new Map<string, [number, number]>();
  for (const key of new Set(rows.map((x) => `${x.day}|${x.room}`))) {
    let t = 0;
    for (const x of rows.filter((y) => `${y.day}|${y.room}` === key).sort((a, b) => a.pos - b.pos)) {
      times.set(x.id, [t, t + x.minutes]);
      t += x.minutes;
    }
  }
  const bad: string[] = [];
  for (const a of rows)
    for (const b of rows) {
      if (a === b || !(a.suggested || b.suggested) || a.day !== b.day || a.room === b.room) continue;
      const [as, ae] = times.get(a.id)!;
      const [bs, be] = times.get(b.id)!;
      if (as < be && bs < ae && a.who.some((w) => b.who.includes(w))) bad.push(`${a.id}~${b.id}`);
    }
  return bad;
}

describe('suggestPlan: properties over 400 random inputs', () => {
  const seeds = Array.from({ length: 400 }, (_, i) => i * 7919 + 13);

  test('never past the day length in a room-day it adds to', () => {
    for (const seed of seeds) {
      const input = randomInput(seed);
      const out = suggestPlan(input);
      const used = new Map<string, number>();
      for (const c of input.existing) if (!c.cancelled && !c.standby && c.day && c.room) used.set(`${c.day}|${c.room}`, (used.get(`${c.day}|${c.room}`) ?? 0) + caseMinutes(c.minutes));
      const touched = new Set<string>();
      for (const p of out.placements) {
        if (p.standby) continue;
        const k = `${p.day}|${p.room}`;
        touched.add(k);
        used.set(k, (used.get(k) ?? 0) + p.minutes);
      }
      for (const k of touched) expect(used.get(k)!).toBeLessThanOrEqual(SUGGEST_DAY_MINUTES);
    }
  });

  test('nobody in two rooms at the same time', () => {
    for (const seed of seeds) {
      const input = randomInput(seed);
      expect(clashes(input, suggestPlan(input))).toEqual([]);
    }
  });

  test('nothing already planned moves, and locked days take nothing', () => {
    for (const seed of seeds) {
      const input = randomInput(seed);
      const before = JSON.stringify(input.existing);
      const out = suggestPlan(input);
      expect(JSON.stringify(input.existing)).toBe(before);
      const poolIds = new Set(input.pool.map((p) => p.id));
      for (const p of out.placements) {
        expect(poolIds.has(p.patientId)).toBe(true);
        expect(input.lockedDays ?? []).not.toContain(p.day);
        expect(input.days).toContain(p.day);
      }
    }
  });

  test('every patient is placed once or given a reason', () => {
    for (const seed of seeds) {
      const input = randomInput(seed);
      const out = suggestPlan(input);
      const placed = out.placements.map((p) => p.patientId);
      const missed = out.misses.map((m) => m.patientId);
      expect(new Set(placed).size).toBe(placed.length);
      expect([...placed, ...missed].sort()).toEqual(input.pool.map((p) => p.id).sort());
      for (const m of out.misses) expect(m.reason.length).toBeGreaterThan(0);
      for (const p of out.placements) expect(p.reasons.length).toBeGreaterThan(0);
    }
  });

  test('a surgeon put on a case holds one of the patient specialties', () => {
    for (const seed of seeds) {
      const input = randomInput(seed);
      const out = suggestPlan(input);
      const spec = new Map(input.pool.map((p) => [p.id, (p.specialties ?? []).map((s) => s.toLowerCase())]));
      const teamsByUser = new Map<string, string[]>();
      for (const t of Object.values(input.teams ?? {})) for (const s of [t.surgeon, t.anesthesia, t.assistant]) if (s?.userId) teamsByUser.set(s.userId, (s.specialties ?? []).map((x) => x.toLowerCase()));
      for (const s of input.missionSurgeons ?? []) if (s.userId) teamsByUser.set(s.userId, (s.specialties ?? []).map((x) => x.toLowerCase()));
      for (const p of out.placements)
        for (const who of p.people.filter((x) => x.role === 'surgeon')) {
          const want = spec.get(p.patientId)!;
          if (want.length === 0) continue;
          expect(want.some((w) => teamsByUser.get(who.userId!)!.includes(w))).toBe(true);
        }
    }
  });

  test('same input, same answer', () => {
    for (const seed of seeds.slice(0, 50)) {
      const input = randomInput(seed);
      expect(JSON.stringify(suggestPlan(input))).toBe(JSON.stringify(suggestPlan(input)));
    }
  });
  test('by_load never picks a surgeon of another specialty', () => {
    for (const seed of seeds) {
      const input = { ...randomInput(seed) };
      input.settings = { ...input.settings, peopleMode: 'by_load' };
      if (!input.missionSurgeons) continue;
      const out = suggestPlan(input);
      const spec = new Map(input.pool.map((p) => [p.id, (p.specialties ?? []).map((s) => s.toLowerCase())]));
      const holds = new Map(input.missionSurgeons.map((s) => [s.userId, (s.specialties ?? []).map((x) => x.toLowerCase())]));
      for (const p of out.placements)
        for (const who of p.people.filter((x) => x.role === 'surgeon')) {
          const want = spec.get(p.patientId)!;
          expect(want.length).toBeGreaterThan(0);
          expect(want.some((w) => holds.get(who.userId)!.includes(w))).toBe(true);
        }
    }
  });

  test('spread never puts a room-day past its target while another open room-day is under it', () => {
    let checked = 0;
    for (const seed of seeds) {
      const base = randomInput(seed);
      // No room teams: every room-day can take every patient, so "could have gone there" is plain.
      const input: SuggestInput = { ...base, teams: {}, settings: { ...base.settings, packing: 'spread', peopleMode: 'room_teams' } };
      const out = suggestPlan(input);
      const target = Math.floor((SUGGEST_DAY_MINUTES * (input.settings!.fillTargetPercent ?? 80)) / 100);
      const open = input.days.filter((d) => !(input.lockedDays ?? []).includes(d));
      const used = new Map<string, number>();
      for (const d of open) for (const room of input.rooms) used.set(`${d}|${room}`, 0);
      for (const c of input.existing) if (!c.cancelled && !c.standby && c.day && c.room && used.has(`${c.day}|${c.room}`)) used.set(`${c.day}|${c.room}`, used.get(`${c.day}|${c.room}`)! + caseMinutes(c.minutes));
      const added = new Map<string, number[]>();
      for (const p of out.placements) {
        if (p.standby) continue;
        const k = `${p.day}|${p.room}`;
        used.set(k, used.get(k)! + p.minutes);
        added.set(k, [...(added.get(k) ?? []), p.minutes]);
      }
      for (const [k, mins] of added) {
        if (used.get(k)! <= target) continue;
        checked++;
        // The case that took it past the target had nowhere else at or under the target, and
        // room-days only fill up afterwards: so some case here still fits nowhere under it.
        const someoneHadNoChoice = mins.some((m) => [...used].every(([k2, u]) => k2 === k || u + m > target));
        expect(someoneHadNoChoice).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

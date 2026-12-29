// apps/mobile/src/utils/__tests__/myCasesIos.test.ts
// Fixes from the iOS simulator pass of My cases: the Day view's hour column fits its labels, and
// My cases' "Today" is the mission's today.
import { todayIn } from '@firstline/shared/my-cases';
import { DEFAULT_TIME_PREFS, hourColumnWidth, prefsWords } from '../myCases/dayTimes';
import { viewMission } from '../myCases/list';
import { placeInNewRoom } from '../myCases/draftEdit';

describe('hourColumnWidth', () => {
  it('fits a 12-hour label with AM/PM, wider than the old fixed 52', () => {
    const w = hourColumnWidth(['8:00\u202fAM', '10:00\u202fAM', '12:00\u202fPM'], 12);
    // 8 characters of a 12 pt monospace face at 0.6 em is 57.6 pt of text.
    expect(w).toBeGreaterThan(52);
    expect(w).toBeGreaterThanOrEqual(Math.ceil(8 * 12 * 0.6));
  });

  it('keeps 24-hour labels narrow', () => {
    expect(hourColumnWidth(['08:00', '09:00', '16:00'], 12)).toBeLessThanOrEqual(52);
  });

  it('never goes under the minimum, also with no labels', () => {
    expect(hourColumnWidth([], 12)).toBe(44);
    expect(hourColumnWidth(['', ''], 12, 40)).toBe(40);
  });

  it('grows with larger text', () => {
    const base = hourColumnWidth(['10:00\u202fAM'], 12);
    expect(hourColumnWidth(['10:00\u202fAM'], 12 * 1.35)).toBeGreaterThan(base);
  });
});

describe('viewMission (whose today My cases shows)', () => {
  const missions = [
    { id: 'old', status: 'completed' },
    { id: 'amman', status: 'active' },
  ];
  // 22:52 UTC on 28 Dec: still the 28th in New York, already the 29th in Amman.
  const now = new Date('2026-12-28T22:52:00Z');
  const todayOf = (m: string | null) => todayIn(m === 'amman' ? 'Asia/Amman' : 'America/New_York', now);

  it("takes the mission of the person's case on that mission's today", () => {
    const mine = [
      { missionId: 'old', plannedOn: '2026-12-01' },
      { missionId: 'amman', plannedOn: '2026-12-29' },
    ];
    const m = viewMission(mine, missions, todayOf);
    expect(m).toBe('amman');
    expect(todayOf(m)).toBe('2026-12-29');
    expect(todayOf(null)).toBe('2026-12-28');
  });

  it('falls back to the first case, then the active mission, then the first mission', () => {
    expect(viewMission([{ missionId: 'old', plannedOn: '2026-11-01' }], missions, todayOf)).toBe('old');
    expect(viewMission([], missions, todayOf)).toBe('amman');
    expect(viewMission([], [{ id: 'x', status: null }], todayOf)).toBe('x');
    expect(viewMission([], [], todayOf)).toBeNull();
  });
});

describe('prefsWords (mid-sentence)', () => {
  it('lower-cases the clock word and keeps a home zone as written', () => {
    expect(prefsWords({ ...DEFAULT_TIME_PREFS, timeFormat: 'auto', timeZoneMode: 'home', homeTimeZone: 'Europe/Berlin' })).toBe(
      'automatic clock, home time (Europe/Berlin)',
    );
    expect(prefsWords({ ...DEFAULT_TIME_PREFS, timeFormat: '24h', timeZoneMode: 'mission' })).toBe('24-hour clock, mission time');
  });
});

describe('placeInNewRoom', () => {
  const c = (id: string, room: string | null, listPosition: number | null, extra: Partial<{ standby: boolean; cancelledAt: string | null; plannedOn: string }> = {}) => ({
    id,
    room,
    listPosition,
    plannedOn: extra.plannedOn ?? '2026-12-30',
    standby: extra.standby ?? false,
    cancelledAt: extra.cancelledAt ?? null,
  });

  it('puts a case moved to another room after the cases there, not on its old number', () => {
    const items = [c('a', 'OR 1', 1), c('b', 'OR 2', 1)];
    expect(placeInNewRoom(items, 'b', '2026-12-30', 'OR 1')).toBe(2);
  });

  it('skips standby, cancelled, other days and the case itself', () => {
    const items = [
      c('a', 'OR 1', 1),
      c('s', 'OR 1', 5, { standby: true }),
      c('x', 'OR 1', 6, { cancelledAt: '2026-12-29T10:00:00Z' }),
      c('y', 'OR 1', 7, { plannedOn: '2026-12-31' }),
      c('m', 'OR 2', 3),
    ];
    expect(placeInNewRoom(items, 'm', '2026-12-30', 'OR 1')).toBe(2);
    expect(placeInNewRoom(items, 'm', '2026-12-30', 'OR 3')).toBe(1);
  });

  it('treats a blank room as no room', () => {
    expect(placeInNewRoom([c('a', ' ', 2)], 'b', '2026-12-30', null)).toBe(3);
  });
});

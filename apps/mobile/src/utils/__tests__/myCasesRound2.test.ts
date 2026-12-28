// Round 2 of My cases on the phone, pure parts: the calendar (Month · Week · Day), "about"
// times and how they show, faces, and the planner tools writing into the per-day drafts.
import { draftChangeCount, emptyDraft, type AssignmentRow, type DraftData } from '@firstline/shared/my-cases';
import { addMonths, cellLabel, monthCells, monthGrid, rangeFor, rangeTitle, stepView } from '../myCases/calendar';
import { aboutTimes, formatClock, prefsFromRow, roomSlots, showTime, wallToInstant } from '../myCases/dayTimes';
import { caseStack, roleForPick, sheetPeople, stackLabel, todayWith } from '../myCases/faces';
import {
  copyEarlierTeams,
  moveUnstartedToTomorrow,
  putSeveral,
  reasonsOf,
  setTeamSlot,
  suggestIntoDrafts,
  suggestedStill,
  teamFillOf,
  teamsForDay,
  undoSuggestion,
} from '../myCases/plannerTools';
import { itemsWithDrafts, type CaseItem } from '../myCases/list';
import { draftDataOf, settingsFromRow } from '../myCases/rows';

const T0 = '2026-12-01T00:00:00.000Z';
const person = (o: Partial<AssignmentRow> & Pick<AssignmentRow, 'id' | 'caseId' | 'role'>): AssignmentRow => ({
  patientId: 'p',
  missionId: 'm1',
  userId: null,
  name: '',
  localStaffId: null,
  state: 'on',
  via: 'planner',
  addedById: null,
  addedByName: null,
  publishedAt: T0,
  removedAt: null,
  removedByName: null,
  createdAt: T0,
  updatedAt: T0,
  ...o,
});
const item = (o: Partial<CaseItem> & Pick<CaseItem, 'id'>): CaseItem => ({
  patientId: `pt-${o.id}`,
  missionId: 'm1',
  operation: 'Hip repair',
  hospital: null,
  status: 'planned',
  plannedOn: '2026-12-29',
  room: 'Room 1',
  listPosition: 1,
  plannedMinutes: 60,
  standby: false,
  confirmedAt: T0,
  confirmedByName: null,
  cancelledAt: null,
  cancelledByName: null,
  cancelReason: null,
  createdById: null,
  createdAt: T0,
  initials: 'AB',
  patientName: 'A B',
  patientStatus: null,
  assignments: [],
  openCalls: [],
  gaps: [],
  toConfirm: false,
  inDraft: false,
  newInDraft: false,
  ...o,
});
const stamp = { by: '00000000-0000-4000-8000-000000000001', byName: 'Huda Planner', at: '2026-12-28T08:00:00.000Z' };
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

describe('calendar', () => {
  it('month grid: whole weeks, Monday first', () => {
    const g = monthGrid('2026-12-15');
    expect(g[0]).toBe('2026-11-30');
    expect(g.length % 7).toBe(0);
    expect(g).toContain('2026-12-31');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  });

  it('ranges: day, week of seven, mission dates capped at 62 days', () => {
    expect(rangeFor('day', '2026-12-29', '2026-12-28')).toEqual({ from: '2026-12-29', to: '2026-12-29' });
    expect(rangeFor('week', '2026-12-29', '2026-12-28')).toEqual({ from: '2026-12-29', to: '2027-01-04' });
    expect(rangeFor('mission', '2026-12-29', '2026-12-28', { startDate: '2026-12-20', endDate: '2026-12-31' })).toEqual({ from: '2026-12-20', to: '2026-12-31' });
    expect(rangeFor('mission', 'x', '2026-12-28', { startDate: '2026-01-01', endDate: '2026-12-31' }).to).toBe('2026-03-03');
    expect(stepView('week', '2026-12-29', -1)).toBe('2026-12-22');
    expect(stepView('month', '2026-12-29', 1)).toBe('2027-01-01');
    expect(rangeTitle('day', '2026-12-29', '2026-12-28')).toBe('Tomorrow');
  });

  it('month cells: count, up to three surgeons then +n, dots for draft and missing surgeon, outside dimmed', () => {
    const s = (k: string) => ({ key: k, name: `Dr ${k}` });
    const cells = monthCells(
      '2026-12-15',
      [
        { plannedOn: '2026-12-29', cancelledAt: null, status: 'planned', gaps: [], surgeons: [s('a'), s('b')] },
        { plannedOn: '2026-12-29', cancelledAt: null, status: 'planned', gaps: ['surgeon'], surgeons: [s('c'), s('d')] },
        { plannedOn: '2026-12-29', cancelledAt: '2026-12-01', status: 'planned', gaps: [], surgeons: [s('e')] },
      ],
      { mission: { startDate: '2026-12-20', endDate: '2027-01-02' }, draftDays: new Set(['2026-12-29']) },
    );
    const c = cells.find((x) => x.day === '2026-12-29')!;
    expect(c).toMatchObject({ count: 2, more: 1, draft: true, needsSurgeon: true, outside: false });
    expect(c.faces.map((f) => f.key)).toEqual(['a', 'b', 'c']);
    expect(cells.find((x) => x.day === '2026-12-01')!.outside).toBe(true);
    expect(cellLabel(c)).toMatch(/2 cases, with Dr a, Dr b, Dr c and 1 more, draft not published, needs a surgeon/);
  });
});

describe('about times and how they show (Q33)', () => {
  const prefs24 = { timeFormat: '24h' as const, timeZoneMode: 'mission' as const, homeTimeZone: null };

  it('each case starts when the one before it ends; no minutes = 60, guessed', () => {
    const slots = roomSlots([item({ id: 'a', plannedMinutes: 90 }), item({ id: 'b', plannedMinutes: null }), item({ id: 'c' })], '08:00');
    expect([...slots.values()].map((s) => s.start)).toEqual([480, 570, 630]);
    expect(slots.get('b')!.guessed).toBe(true);
  });

  it('a mission time in another zone, 12 or 24 hour, with the zone and a day shift', () => {
    const o = { missionZone: 'Asia/Amman', device: 'America/New_York' };
    expect(showTime('2026-12-29', 510, { ...o, prefs: prefs24 })).toEqual({ text: '08:30', dayShift: null, zoneLabel: null });
    const ny = showTime('2026-12-29', 510, { ...o, prefs: { ...prefs24, timeFormat: '12h', timeZoneMode: 'device' } });
    expect(ny.text).toBe('12:30 AM');
    expect(ny.zoneLabel).toBeTruthy();
    expect(showTime('2026-12-29', 60, { ...o, prefs: { ...prefs24, timeZoneMode: 'device' } }).dayShift).toBe('−1 day');
    expect(formatClock(wallToInstant('2026-12-29', 13 * 60 + 5, 'UTC'), 'UTC', '12h')).toBe('1:05 PM');
  });

  it('about lines per room skip standby and cancelled cases', () => {
    const t = aboutTimes(
      [[item({ id: 'a' }), item({ id: 's', standby: true }), item({ id: 'b', plannedMinutes: 45 })]],
      '2026-12-29',
      { dayStart: '09:00', missionZone: 'UTC', prefs: prefs24, device: 'UTC' },
    );
    expect(t.get('a')).toBe('about 09:00');
    expect(t.get('b')).toBe('about 10:00');
    expect(t.has('s')).toBe(false);
  });

  it('the saved default reads unknown values as the defaults', () => {
    expect(prefsFromRow({ time_format: '12h', time_zone_mode: 'home', home_time_zone: 'Europe/Berlin' })).toEqual({ timeFormat: '12h', timeZoneMode: 'home', homeTimeZone: 'Europe/Berlin' });
    expect(prefsFromRow({ time_format: 'x', time_zone_mode: null, home_time_zone: 'Not/AZone' })).toEqual({ timeFormat: 'auto', timeZoneMode: 'mission', homeTimeZone: null });
  });

  it('round 2 settings columns are read from the synced row', () => {
    const s = settingsFromRow({ day_start: '07:30', day_end: '15:00', assistant_rules: '{"youngestFirst":{"on":false,"weight":5}}', packing: 'fill', fill_target_percent: 90, use_clearing_plan: 0, specialty_minutes: '{"Ortho":120}' });
    expect(s).toMatchObject({ dayStart: '07:30', dayEnd: '15:00', packing: 'fill', fillTargetPercent: 90, useClearingPlan: false, specialtyMinutes: { Ortho: 120 } });
    expect(s.assistantRules.youngestFirst).toEqual({ on: false, weight: 5 });
    expect(s.assistantRules.complexEarly.on).toBe(true);
  });
});

describe('faces (Q31)', () => {
  const amira = person({ id: 'a1', caseId: 'c', role: 'surgeon', userId: 'u-amira', name: 'Amira Haddad' });
  const omar = person({ id: 'a2', caseId: 'c', role: 'anesthesia_provider', userId: 'u-omar', name: 'Omar Saleh', via: 'call' });

  it('a case shows surgeon, anesthesia, assistant; an empty place is said as none yet', () => {
    const slots = caseStack({ assignments: [amira, omar] }, (id) => (id === 'u-amira' ? 'https://example.test/a.jpg' : null));
    expect(slots.map((s) => s.people.length)).toEqual([1, 1, 0]);
    expect(slots[0]!.people[0]!.image).toBe('https://example.test/a.jpg');
    expect(stackLabel(slots)).toBe('Surgeon: Amira Haddad, Anesthesia: Omar Saleh, Assistant: none yet');
  });

  it('Today with: the people on your own cases today, yourself left out', () => {
    const items = [item({ id: 'c', plannedOn: '2026-12-28', assignments: [amira, omar] }), item({ id: 'd', plannedOn: '2026-12-29', assignments: [amira] })];
    expect(todayWith(items, 'u-amira', () => '2026-12-28').map((p) => p.name)).toEqual(['Omar Saleh']);
    expect(todayWith(items, 'u-nobody', () => '2026-12-28')).toEqual([]);
  });

  it('people sheet: busiest first; a surgeon picked for a case that has one assists', () => {
    const people = sheetPeople([item({ id: 'c', assignments: [amira] })], [
      { id: 'u-amira', name: 'Amira Haddad', image: null, specialties: ['Orthopedics'], missions: ['m1'] },
      { id: 'u-sami', name: 'Sami Nasser', image: null, specialties: ['Orthopedics'], missions: ['m1'] },
    ], []);
    expect(people.map((p) => [p.name, p.count])).toEqual([['Amira Haddad', 1], ['Sami Nasser', 0]]);
    expect(roleForPick(people[1]!, { assignments: [amira] })).toBe('assistant');
  });
});

describe('planner tools into the drafts', () => {
  it('Suggest a plan writes new cases with reasons into each day, Undo takes them out', () => {
    const out = suggestIntoDrafts(
      {
        days: ['2026-12-29', '2026-12-30'],
        rooms: ['Room 1'],
        pool: [
          { id: 'p1', specialties: ['Orthopedics'], dob: '2018-01-01', clearingMinutes: 90, operation: 'Operation to confirm' },
          { id: 'p2', specialties: ['Orthopedics'], dob: '2022-05-01', clearingMinutes: 60, operation: 'Operation to confirm' },
        ],
        existing: [],
        missionSurgeons: [{ userId: 'u-amira', name: 'Amira Haddad', specialties: ['Orthopedics'] }],
        settings: { peopleMode: 'by_load' },
      },
      new Map(),
      stamp,
      newId,
    );
    expect(out.caseIds).toHaveLength(2);
    const all = [...out.drafts.values()];
    expect(reasonsOf(all, out.caseIds[0]!.id).length).toBeGreaterThan(0);
    expect(out.explanation).toBeTruthy();
    expect(suggestedStill(out.drafts, out.caseIds)).toBe(2);
    const back = undoSuggestion(out.drafts, out.caseIds, stamp);
    expect(suggestedStill(back, out.caseIds)).toBe(0);
    expect([...back.values()].every((d) => Object.keys(d.cases).length === 0)).toBe(true);
  });

  it("Move what didn't happen: unstarted cases first in tomorrow's room, tomorrow's after them", () => {
    const shown = [
      item({ id: 'done', plannedOn: '2026-12-28', status: 'running', listPosition: 1 }),
      item({ id: 'b', plannedOn: '2026-12-28', listPosition: 2 }),
      item({ id: 't1', plannedOn: '2026-12-29', listPosition: 1 }),
    ];
    expect(moveUnstartedToTomorrow(shown, '2026-12-28')).toEqual([
      { caseId: 'b', fields: { plannedOn: '2026-12-29', listPosition: 1 } },
      { caseId: 't1', fields: { listPosition: 2 } },
    ]);
  });

  it('a case moved by one day\'s draft shows on the day it moves to', () => {
    const d: DraftData = { ...emptyDraft(T0), cases: { b: { fields: { plannedOn: '2026-12-29' }, stamps: { plannedOn: stamp } } } };
    const items = itemsWithDrafts([item({ id: 'b', plannedOn: '2026-12-28' })], [{ day: '2026-12-28', data: d }], { now: T0, today: '2026-12-28', patients: new Map(), missionId: 'm1' });
    expect(items[0]).toMatchObject({ plannedOn: '2026-12-29', inDraft: true });
  });

  it('Select several: one new case each, after what the room has', () => {
    const out = putSeveral(new Map(), [item({ id: 'x', listPosition: 3 })], [{ id: 'p1', plannedOperation: 'Club foot release', plannedMinutes: 75 }, { id: 'p2' }], '2026-12-29', 'Room 1', stamp, newId);
    const d = out.drafts.get('2026-12-29')!;
    expect(out.caseIds.map((id) => d.cases[id]!.fields.listPosition)).toEqual([4, 5]);
    expect(d.cases[out.caseIds[0]!]!.new!.operation).toBe('Club foot release');
    expect(draftChangeCount(d)).toBe(2);
  });

  it('room teams: set in the draft, copied from the nearest earlier day, filled into empty places', () => {
    const d = setTeamSlot(null, 'Room 1', 'surgeon', { userId: 'u-amira', name: 'Amira Haddad' }, stamp);
    const team = teamsForDay([], d);
    expect(team).toEqual([{ room: 'Room 1', role: 'surgeon', userId: 'u-amira', localStaffId: null, name: 'Amira Haddad' }]);
    const copy = copyEarlierTeams('2026-12-30', new Map([['2026-12-28', team], ['2026-12-25', []]]), null, stamp);
    expect(copy).toMatchObject({ copiedFrom: '2026-12-28', copied: 1 });
    expect(teamsForDay([], copy.draft)[0]!.name).toBe('Amira Haddad');
    expect(teamFillOf(item({ id: 'c' }), team).map((f) => f.name)).toEqual(['Amira Haddad']);
    expect(copyEarlierTeams('2026-12-30', new Map(), null, stamp).copiedFrom).toBeNull();
  });

  it('a stored draft keeps its room team changes', () => {
    const d = setTeamSlot(null, 'Room 1', 'assistant', null, stamp);
    expect(draftDataOf(JSON.stringify(d), T0).roomTeams).toEqual(d.roomTeams);
  });
});

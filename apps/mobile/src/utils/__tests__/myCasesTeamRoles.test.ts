// One person, one role of a room's team on a day (S2d) on the phone, and the "Not on this
// mission" title.
import { emptyDraft, type PlanTeamSlot } from '@firstline/shared/my-cases';
import { copyEarlierTeams, setTeamSlot, skipLine, teamDoubles, teamRoleRefusal, teamsForDay } from '../myCases/plannerTools';
import { NOT_ON_MISSION, refusalTitle } from '../myCases/notOnMission';
import { refusedClaimText } from '../offlineClaims';

const stamp = { by: 'u-sara', byName: 'Sara Nasser', at: '2026-12-28T08:00:00.000Z' };
const omar = { userId: 'u-omar', localStaffId: null, name: 'Omar Khalil' };
const salma = { userId: null, localStaffId: 'ls-salma', name: 'Salma Qasem' };
const slot = (room: string, role: PlanTeamSlot['role'], p: { userId: string | null; localStaffId: string | null; name: string }): PlanTeamSlot => ({ room, role, ...p });

describe('setting a room team role', () => {
  const today = [slot('OR 1', 'surgeon', omar), slot('OR 1', 'anesthesia', salma)];

  it('refuses a second role for the same person in the same room, in the server\'s words', () => {
    expect(teamRoleRefusal(today, 'OR 1', 'assistant', { userId: 'u-omar', name: 'Omar Khalil' })).toBe(
      'Omar Khalil is already the surgeon of OR 1 that day, so not the assistant too.',
    );
    expect(teamRoleRefusal(today, 'OR 1', 'assistant', { localStaffId: 'ls-salma', name: 'Salma Qasem' })).toMatch(/already the anesthesia of OR 1/);
  });

  it('allows the same role again, another room, clearing, and someone new', () => {
    expect(teamRoleRefusal(today, 'OR 1', 'surgeon', { userId: 'u-omar', name: 'Omar Khalil' })).toBeNull();
    expect(teamRoleRefusal(today, 'OR 2', 'assistant', { userId: 'u-omar', name: 'Omar Khalil' })).toBeNull();
    expect(teamRoleRefusal(today, 'OR 1', 'assistant', null)).toBeNull();
    expect(teamRoleRefusal(today, 'OR 1', 'assistant', { userId: 'u-lina', name: 'Lina Mansour' })).toBeNull();
  });

  it('a team that already names someone twice is found before publish', () => {
    const d = setTeamSlot(emptyDraft(stamp.at), 'OR 1', 'assistant', { userId: 'u-omar', name: 'Omar Khalil' }, stamp);
    expect(teamDoubles(teamsForDay(today, d))).toEqual([{ room: 'OR 1', role: 'assistant', heldAs: 'surgeon', name: 'Omar Khalil' }]);
    expect(teamDoubles(today)).toEqual([]);
  });
});

describe('Same team as yesterday skips a second role', () => {
  it('copies the rest and lists who was skipped', () => {
    // Yesterday OR 1 had no surgeon; Omar assisted. Today Omar is already OR 1's surgeon.
    const yesterday = [slot('OR 1', 'assistant', omar), slot('OR 1', 'anesthesia', salma)];
    const today = [slot('OR 1', 'surgeon', omar)];
    const out = copyEarlierTeams('2026-12-29', new Map([['2026-12-28', yesterday]]), null, stamp, today);
    expect(out).toMatchObject({ copiedFrom: '2026-12-28', copied: 1 });
    expect(out.skipped.map(skipLine)).toEqual(["Omar Khalil is already the surgeon of OR 1, so wasn't added as assistant."]);
    expect(teamDoubles(teamsForDay(today, out.draft))).toEqual([]);
  });

  it('a whole team copied over today\'s is not a skip (the copy replaces the surgeon)', () => {
    const yesterday = [slot('OR 1', 'surgeon', { userId: 'u-james', localStaffId: null, name: 'James Whitfield' }), slot('OR 1', 'assistant', omar)];
    const out = copyEarlierTeams('2026-12-29', new Map([['2026-12-28', yesterday]]), null, stamp, [slot('OR 1', 'surgeon', omar)]);
    expect(out).toMatchObject({ copied: 2, skipped: [] });
  });

  it('nothing to skip: every role copied', () => {
    const out = copyEarlierTeams('2026-12-29', new Map([['2026-12-28', [slot('OR 2', 'surgeon', omar)]]]), null, stamp, []);
    expect(out).toMatchObject({ copied: 1, skipped: [] });
  });
});

describe('"Not on this mission"', () => {
  it('titles the alert for that sentence only', () => {
    expect(refusalTitle(NOT_ON_MISSION, 'Not done')).toBe('Not on this mission');
    expect(refusalTitle('Only planners can do that.', 'Not done')).toBe('Not done');
    expect(refusalTitle(undefined, 'Not saved')).toBe('Not saved');
    expect(refusedClaimText('call_answer', 'the anesthesia place on Hip repair (AB)', NOT_ON_MISSION).title).toBe('Not on this mission');
    expect(refusedClaimText('lead', 'patient AB', 'Refused.').title).toBe('Lead not taken');
  });
});

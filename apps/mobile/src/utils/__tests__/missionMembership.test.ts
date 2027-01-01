import { memberCounts, membershipByUser } from '../missionMembership';

describe('membershipByUser', () => {
  it('current mission rows, per account, each mission once', () => {
    const byUser = membershipByUser([
      { user_id: 'u1', mission_id: 'm1', kind: 'mission', left_at: null },
      { user_id: 'u1', mission_id: 'm2', kind: 'mission', left_at: null },
      { user_id: 'u1', mission_id: 'm1', kind: 'mission', left_at: null },
      { user_id: 'u2', mission_id: 'm1', kind: null, left_at: null },
    ]);
    expect(Object.fromEntries(byUser)).toEqual({ u1: ['m1', 'm2'], u2: ['m1'] });
  });

  it('skips rows that left, of another kind, or without ids', () => {
    const byUser = membershipByUser([
      { user_id: 'u1', mission_id: 'm1', left_at: '2026-12-20T10:00:00Z' },
      { user_id: 'u1', mission_id: 'm2', kind: 'program_team' },
      { user_id: '', mission_id: 'm3' },
      { user_id: 'u3', mission_id: null },
    ]);
    expect(byUser.size).toBe(0);
    expect(membershipByUser(undefined).size).toBe(0);
  });
});

describe('memberCounts', () => {
  it('counts the current members of each mission', () => {
    const counts = memberCounts(new Map([['u1', ['m1', 'm2']], ['u2', ['m1']]]));
    expect(Object.fromEntries(counts)).toEqual({ m1: 2, m2: 1 });
  });
});

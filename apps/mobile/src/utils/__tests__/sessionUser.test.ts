import {
  RIGHTS_REFRESH_INTERVAL_MS,
  decideRightsRefresh,
  isUsableSessionUser,
  shouldRefreshRights,
  withoutTokens,
} from '../sessionUser';

const user = {
  id: 'u1',
  email: 'doc@example.org',
  firstName: 'Dana',
  isAdmin: true,
  accountType: 'Doctor',
  doctorSpecialty: ['Orthopedics'],
  authorized: true,
};

const ok = (body: Record<string, unknown>) => ({ status: 200, body: { id: 'u1', ...body } });

describe('withoutTokens', () => {
  it('drops every token field and keeps the rest', () => {
    const stored = withoutTokens({ ...user, token: 'a', authToken: 'b', powerSyncToken: 'c' });
    expect(stored).toEqual(user);
  });

  it('does not change the object it was given', () => {
    const input = { ...user, token: 'a' };
    withoutTokens(input);
    expect(input.token).toBe('a');
  });
});

describe('isUsableSessionUser', () => {
  it('needs an id and an email', () => {
    expect(isUsableSessionUser(user)).toBe(true);
    expect(isUsableSessionUser({ id: 'u1' })).toBe(false);
    expect(isUsableSessionUser({ email: 'x@y.z' })).toBe(false);
    expect(isUsableSessionUser({ id: '', email: 'x@y.z' })).toBe(false);
    expect(isUsableSessionUser(null)).toBe(false);
    expect(isUsableSessionUser('u1')).toBe(false);
  });
});

describe('shouldRefreshRights', () => {
  const now = 1_000_000_000;
  it('refreshes when never read', () => {
    expect(shouldRefreshRights(null, now)).toBe(true);
  });
  it('waits five minutes between foreground reads', () => {
    expect(shouldRefreshRights(now - RIGHTS_REFRESH_INTERVAL_MS + 1, now)).toBe(false);
    expect(shouldRefreshRights(now - RIGHTS_REFRESH_INTERVAL_MS, now)).toBe(true);
  });
});

describe('decideRightsRefresh', () => {
  it('keeps the user when the server could not be reached or failed', () => {
    expect(decideRightsRefresh(user, null)).toEqual({ kind: 'keep' });
    expect(decideRightsRefresh(user, { status: 500, body: { error: 'x' } })).toEqual({ kind: 'keep' });
    expect(decideRightsRefresh(user, { status: 403, body: {} })).toEqual({ kind: 'keep' });
    expect(decideRightsRefresh(user, { status: 200, body: null })).toEqual({ kind: 'keep' });
  });

  it('signs out on 401; without a code the reason is unknown', () => {
    expect(decideRightsRefresh(user, { status: 401, body: { error: 'Unauthorized' } })).toEqual({
      kind: 'signOut',
      reason: 'unknown',
    });
    expect(decideRightsRefresh(user, { status: 401, body: null })).toEqual({
      kind: 'signOut',
      reason: 'unknown',
    });
    expect(
      decideRightsRefresh(user, { status: 401, body: { error: 'Unauthorized', code: 'SOMETHING_NEW' } }),
    ).toEqual({ kind: 'signOut', reason: 'unknown' });
  });

  it("takes the reason from the 401's code", () => {
    const reasonFor = (code: string) => {
      const decision = decideRightsRefresh(user, {
        status: 401,
        body: { error: 'Unauthorized', code },
      });
      return decision.kind === 'signOut' ? decision.reason : decision.kind;
    };
    expect(reasonFor('SESSION_EXPIRED')).toBe('expired');
    expect(reasonFor('ACCOUNT_REMOVED')).toBe('removed');
    expect(reasonFor('ACCOUNT_NOT_APPROVED')).toBe('not_approved');
    expect(reasonFor('SIGNED_OUT_ELSEWHERE')).toBe('signed_out_elsewhere');
  });

  it('signs out when the server says the account is not approved', () => {
    expect(decideRightsRefresh(user, ok({ authorized: false }))).toEqual({
      kind: 'signOut',
      reason: 'not_approved',
    });
  });

  it('keeps the user when nothing the phone decides with changed', () => {
    expect(
      decideRightsRefresh(
        user,
        ok({ isAdmin: true, accountType: 'Doctor', doctorSpecialty: ['Orthopedics'], authorized: true, city: 'Amman' }),
      ),
    ).toEqual({ kind: 'keep' });
  });

  it('takes a removed admin right from the server', () => {
    const decision = decideRightsRefresh(user, ok({ isAdmin: false, authorized: true }));
    expect(decision).toEqual({ kind: 'update', user: { ...user, isAdmin: false } });
  });

  it('takes the account type and specialties from the server', () => {
    const decision = decideRightsRefresh(
      user,
      ok({ accountType: 'Triage', doctorSpecialty: ['Pediatrics', 'Surgery'] }),
    );
    expect(decision).toEqual({
      kind: 'update',
      user: { ...user, accountType: 'Triage', doctorSpecialty: ['Pediatrics', 'Surgery'] },
    });
  });

  it('reads a null specialty list as none', () => {
    const decision = decideRightsRefresh(user, ok({ doctorSpecialty: null }));
    expect(decision).toEqual({ kind: 'update', user: { ...user, doctorSpecialty: [] } });
  });

  it('keeps fields an older server does not send (isAdmin)', () => {
    const decision = decideRightsRefresh(user, ok({ accountType: 'Doctor' }));
    expect(decision).toEqual({ kind: 'keep' });
  });

  it('ignores an account type it does not know', () => {
    expect(decideRightsRefresh(user, ok({ accountType: 'Pilot' }))).toEqual({ kind: 'keep' });
  });

  it('ignores an answer for another user', () => {
    expect(
      decideRightsRefresh(user, { status: 200, body: { id: 'someone-else', isAdmin: false } }),
    ).toEqual({ kind: 'keep' });
  });

  it('marks a user approved when the server says so', () => {
    const pendingBefore = { ...user, authorized: undefined };
    expect(decideRightsRefresh(pendingBefore, ok({ authorized: true }))).toEqual({
      kind: 'update',
      user: { ...user, authorized: true },
    });
  });

  it('keeps the other fields of the user as they were', () => {
    const decision = decideRightsRefresh(user, ok({ isAdmin: false, firstName: 'Changed' }));
    expect(decision.kind === 'update' && decision.user.firstName).toBe('Dana');
  });
});

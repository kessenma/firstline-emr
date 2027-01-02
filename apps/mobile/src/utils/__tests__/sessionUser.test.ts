import { evaluateChartAccess } from '@firstline/shared/care-team';
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE, UNKNOWN_ACCOUNT_TYPE } from '@firstline/shared/user';
import {
  RIGHTS_REFRESH_INTERVAL_MS,
  accountTypeForRules,
  decideRightsRefresh,
  isUsableSessionUser,
  keptAccountType,
  shouldRefreshRights,
  withoutTokens,
} from '../sessionUser';

/**
 * The other word a clinician can be stored under: since the cutover, the one from before it
 * (a session or a row kept from then).
 */
const RENAMED = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;

const user = {
  id: 'u1',
  email: 'doc@example.org',
  firstName: 'Dana',
  isAdmin: true,
  accountType: CLINICIAN as string,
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

  it('a 401 with the code APP_TOO_OLD signs out with the reason too_old', () => {
    expect(
      decideRightsRefresh(user, {
        status: 401,
        body: { error: 'This app is too old for this server. Update the app.', code: 'APP_TOO_OLD' },
      }),
    ).toEqual({ kind: 'signOut', reason: 'too_old' });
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
        ok({ isAdmin: true, accountType: CLINICIAN, doctorSpecialty: ['Orthopedics'], authorized: true, city: 'Amman' }),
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
    const decision = decideRightsRefresh(user, ok({ accountType: CLINICIAN }));
    expect(decision).toEqual({ kind: 'keep' });
  });

  it('keeps a word it does not know as Unknown, never as the type it held before (D23)', () => {
    for (const word of ['Pilot', UNKNOWN_ACCOUNT_TYPE, 'doctor', 'CLINICIAN', 'Admin']) {
      expect(decideRightsRefresh(user, ok({ accountType: word }))).toEqual({
        kind: 'update',
        user: { ...user, accountType: UNKNOWN_ACCOUNT_TYPE },
      });
    }
    // A triage account, which the shared chart rule gives every chart, loses them the same way.
    const triage = { ...user, accountType: TRIAGE as string };
    expect(decideRightsRefresh(triage, ok({ accountType: 'Pilot' }))).toEqual({
      kind: 'update',
      user: { ...triage, accountType: UNKNOWN_ACCOUNT_TYPE },
    });
  });

  it('keeps the other word a clinician can be stored under, as sent', () => {
    const triage = { ...user, accountType: TRIAGE as string };
    expect(decideRightsRefresh(triage, ok({ accountType: RENAMED }))).toEqual({
      kind: 'update',
      user: { ...triage, accountType: RENAMED },
    });
    // The same person under the other word: nothing the phone decides with changed for them,
    // but the word is taken as sent.
    expect(decideRightsRefresh(user, ok({ accountType: RENAMED }))).toEqual({
      kind: 'update',
      user: { ...user, accountType: RENAMED },
    });
  });

  it('an answer without an account type, or with an empty one, leaves the type as it was', () => {
    for (const body of [{}, { accountType: '' }, { accountType: '   ' }, { accountType: null }, { accountType: 7 }]) {
      expect(decideRightsRefresh(user, ok(body))).toEqual({ kind: 'keep' });
    }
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

describe('keptAccountType', () => {
  it('keeps the words for a clinician and for triage as sent', () => {
    expect(keptAccountType(CLINICIAN)).toBe(CLINICIAN);
    expect(keptAccountType(RENAMED)).toBe(RENAMED);
    expect(keptAccountType(TRIAGE)).toBe(TRIAGE);
  });

  it('keeps anything else as Unknown', () => {
    // Evac: an old stored session or server answer that still says it keeps no rights.
    for (const word of ['Evac', 'Pilot', 'triage', 'Nurse', 'Admin', '', ' ', UNKNOWN_ACCOUNT_TYPE]) {
      expect(keptAccountType(word)).toBe(UNKNOWN_ACCOUNT_TYPE);
    }
  });
});

describe('accountTypeForRules', () => {
  it("is the session's own account type", () => {
    for (const word of [CLINICIAN, RENAMED, TRIAGE, UNKNOWN_ACCOUNT_TYPE, 'Pilot']) {
      expect(accountTypeForRules({ accountType: word })).toBe(word);
    }
  });

  it('is Unknown for a session without one', () => {
    for (const missing of [undefined, null, '', '   ', 7, {}]) {
      expect(accountTypeForRules({ accountType: missing })).toBe(UNKNOWN_ACCOUNT_TYPE);
    }
    expect(accountTypeForRules({})).toBe(UNKNOWN_ACCOUNT_TYPE);
    expect(accountTypeForRules(null)).toBe(UNKNOWN_ACCOUNT_TYPE);
    expect(accountTypeForRules(undefined)).toBe(UNKNOWN_ACCOUNT_TYPE);
  });

  it('so the chart rule opens no chart for a session without a type, where it opened every one', () => {
    const patient = { specialties: ['Spine'], careTeam: [] };
    const asked = (accountType: string | undefined) =>
      evaluateChartAccess({ accountType, isAdmin: false, userId: 'u1', doctorSpecialties: ['Spine'], patient });
    // What the shared rule answers for "no account type given" (a server-side caller's case).
    expect(asked(undefined).allowed).toBe(true);
    // What the phone asks it instead.
    expect(asked(accountTypeForRules({})).allowed).toBe(false);
    expect(asked(accountTypeForRules({ accountType: '' })).allowed).toBe(false);
    expect(asked(accountTypeForRules({ accountType: 'Pilot' })).allowed).toBe(false);
    // And the accounts that exist: unchanged.
    expect(asked(accountTypeForRules({ accountType: CLINICIAN })).allowed).toBe(true);
    expect(asked(accountTypeForRules({ accountType: RENAMED })).allowed).toBe(true);
    expect(asked(accountTypeForRules({ accountType: TRIAGE })).allowed).toBe(true);
  });
});

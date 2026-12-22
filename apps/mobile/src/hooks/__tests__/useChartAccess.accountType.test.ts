// Who opens a chart on the phone, by the account type the session holds (plan
// docs/features/specialties-and-demo-entry, D23 and phase G7): a clinician under the word of
// today or the word after the rename, triage, and nobody whose type is a word this app does
// not know, or is missing.
import { renderHook } from '@testing-library/react-native';

let mockUser: Record<string, unknown> | null = null;
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../../stores/useChartLookStore', () => ({
  useChartLookStore: (pick: (state: { owner: null; looks: [] }) => unknown) => pick({ owner: null, looks: [] }),
  activeLookFor: () => null,
}));

import { CLINICIAN_WORDS, TRIAGE, UNKNOWN_ACCOUNT_TYPE } from '@firstline/shared/user';
import { useChartAccess } from '../useChartAccess';

const [TODAY, RENAMED] = CLINICIAN_WORDS;
const inMySpecialty = { id: 'p1', specialties: ['Spine'], careTeam: [] };
const outsideMySpecialty = { id: 'p2', specialties: ['Foot & Ankle'], careTeam: [] };
const onMyTeam = { id: 'p3', specialties: ['Foot & Ankle'], careTeam: [{ userId: 'u1', role: 'consulting' }] };

function ask(accountType: unknown, extra: Record<string, unknown> = {}) {
  mockUser = { id: 'u1', email: 'sara@example.org', doctorSpecialty: ['Spine'], isAdmin: false, ...extra };
  if (accountType !== undefined) mockUser.accountType = accountType;
  const { result } = renderHook(() => useChartAccess());
  const of = (patient: typeof inMySpecialty) => result.current(patient as never);
  return {
    mine: of(inMySpecialty).allowed,
    other: of(outsideMySpecialty).allowed,
    team: of(onMyTeam as never).allowed,
    reason: of(outsideMySpecialty).reason,
  };
}

describe('who opens a chart, by the account type of the session', () => {
  it('a clinician, under the word of today and the word after the rename: the same charts', () => {
    for (const word of [TODAY, RENAMED]) {
      expect([word, ask(word)]).toEqual([word, { mine: true, other: false, team: true, reason: 'specialty-mismatch' }]);
    }
  });

  it('triage: every chart', () => {
    expect(ask(TRIAGE)).toMatchObject({ mine: true, other: true, team: true });
  });

  it('a word this app does not know: no chart, not even one of its own specialty or team', () => {
    for (const word of [UNKNOWN_ACCOUNT_TYPE, 'Pilot', TODAY.toLowerCase(), 'Nurse']) {
      expect([word, ask(word)]).toEqual([
        word,
        { mine: false, other: false, team: false, reason: 'unknown-account-type' },
      ]);
    }
  });

  it('no account type at all (missing, empty, not a text): no chart either, where it was every chart', () => {
    for (const missing of [undefined, null, '', '   ', 7]) {
      expect([missing, ask(missing)]).toEqual([
        missing,
        { mine: false, other: false, team: false, reason: 'unknown-account-type' },
      ]);
    }
  });

  it('an admin opens every chart whatever the type says', () => {
    for (const word of [TODAY, RENAMED, TRIAGE, 'Pilot', undefined, '']) {
      expect([word, ask(word, { isAdmin: true })]).toEqual([
        word,
        { mine: true, other: true, team: true, reason: 'allowed-admin' },
      ]);
    }
  });

  it('nobody signed in: no chart', () => {
    mockUser = null;
    const { result } = renderHook(() => useChartAccess());
    expect(result.current(inMySpecialty as never).allowed).toBe(false);
  });
});

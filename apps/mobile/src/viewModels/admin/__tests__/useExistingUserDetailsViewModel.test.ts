// useExistingUserDetailsViewModel: the person sheet loads the profile from the server, saves
// only the changed fields through PATCH /api/user/{id} (adminApi.updateUser) and gives back
// the route's refusal word for word; the other parts load on demand with their own states.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';

const mockUpdateUser = jest.fn();
jest.mock('../../../utils/admin/adminApi', () => ({
  adminApi: { updateUser: (...args: unknown[]) => mockUpdateUser(...args) },
}));

const mockActions = {
  fetchUserProfile: jest.fn(),
  endUserSessions: jest.fn(),
  fetchMissionChoices: jest.fn(),
  assignUserToMission: jest.fn(),
  fetchUserLicenses: jest.fn(),
  fetchUserCallPage: jest.fn(),
};
jest.mock('../../../utils/admin/existingUserActions', () => ({
  fetchUserProfile: (...a: unknown[]) => mockActions.fetchUserProfile(...a),
  endUserSessions: (...a: unknown[]) => mockActions.endUserSessions(...a),
  fetchMissionChoices: (...a: unknown[]) => mockActions.fetchMissionChoices(...a),
  assignUserToMission: (...a: unknown[]) => mockActions.assignUserToMission(...a),
  fetchUserLicenses: (...a: unknown[]) => mockActions.fetchUserLicenses(...a),
  fetchUserCallPage: (...a: unknown[]) => mockActions.fetchUserCallPage(...a),
}));

const mockLogPage = jest.fn();
jest.mock('../../../utils/profileLog', () => {
  const actual = jest.requireActual('../../../utils/profileLog');
  return { ...actual, fetchProfileLogPage: (...a: unknown[]) => mockLogPage(...a) };
});
jest.mock('../../../config', () => ({ getApiUrl: () => 'https://org.example.org/api' }));
jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'tok', getUser: () => ({ id: 'admin-1' }) },
}));

import { useExistingUserDetailsViewModel } from '../useExistingUserDetailsViewModel';

const PROFILE = {
  id: 'u-1',
  email: 'sara@example.org',
  firstName: 'Sara',
  lastName: 'Haddad',
  accountType: CLINICIAN,
  doctorSpecialty: ['Cardiology'],
  languages: ['English'],
  countries: ['Jordan'],
  gender: 'Female',
  dob: '1990-05-01T00:00:00.000Z',
};

async function loaded() {
  const hook = renderHook(() => useExistingUserDetailsViewModel('u-1'));
  await waitFor(() => expect(hook.result.current.profile.status).toBe('ready'));
  return hook;
}

describe('useExistingUserDetailsViewModel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActions.fetchUserProfile.mockResolvedValue(PROFILE);
  });

  it('loads the profile: loading, then the form fields', async () => {
    const { result } = renderHook(() => useExistingUserDetailsViewModel('u-1'));
    expect(['idle', 'loading']).toContain(result.current.profile.status);
    await waitFor(() => expect(result.current.profile.status).toBe('ready'));
    expect(mockActions.fetchUserProfile).toHaveBeenCalledWith('u-1');
    const p = result.current.profile;
    expect(p.status === 'ready' && p.value.dob).toBe('1990-05-01');
  });

  it("shows the route's words when the profile can't load", async () => {
    mockActions.fetchUserProfile.mockRejectedValue(new Error("Couldn't reach the server."));
    const { result } = renderHook(() => useExistingUserDetailsViewModel('u-1'));
    await waitFor(() => expect(result.current.profile.status).toBe('error'));
    expect(result.current.profile).toEqual({ status: 'error', message: "Couldn't reach the server." });
  });

  it('loads nothing while no person is open', () => {
    const { result } = renderHook(() => useExistingUserDetailsViewModel(null));
    expect(result.current.profile.status).toBe('idle');
    expect(mockActions.fetchUserProfile).not.toHaveBeenCalled();
  });

  it('saves only the changed fields through PATCH /api/user/{id}', async () => {
    mockUpdateUser.mockResolvedValue({ ...PROFILE, accountType: TRIAGE, doctorSpecialty: ['Cardiology', 'Neurology'] });
    const { result } = await loaded();
    const p = result.current.profile;
    if (p.status !== 'ready') throw new Error('not loaded');
    let saved: unknown;
    await act(async () => {
      saved = await result.current.save({ ...p.value, accountType: TRIAGE, doctorSpecialty: ['Cardiology', 'Neurology'] });
    });
    expect(saved).toEqual({ ok: true, changed: true });
    expect(mockUpdateUser).toHaveBeenCalledWith('u-1', {
      accountType: TRIAGE,
      doctorSpecialty: ['Cardiology', 'Neurology'],
    });
    const after = result.current.profile;
    expect(after.status === 'ready' && after.value.accountType).toBe(TRIAGE);
    expect(after.status === 'ready' && after.value.email).toBe('sara@example.org');
  });

  it("gives back the route's refusal and keeps the loaded profile", async () => {
    mockUpdateUser.mockRejectedValue(new Error('A clinician keeps at least one specialty.'));
    const { result } = await loaded();
    const p = result.current.profile;
    if (p.status !== 'ready') throw new Error('not loaded');
    let saved: unknown;
    await act(async () => {
      saved = await result.current.save({ ...p.value, languages: ['Arabic'] });
    });
    expect(saved).toEqual({ ok: false, message: 'A clinician keeps at least one specialty.' });
    expect(result.current.profile).toEqual(p);
  });

  it('sends nothing when nothing changed, and refuses a form the server would refuse', async () => {
    const { result } = await loaded();
    const p = result.current.profile;
    if (p.status !== 'ready') throw new Error('not loaded');
    await act(async () => {
      expect(await result.current.save(p.value)).toEqual({ ok: true, changed: false });
      expect(await result.current.save({ ...p.value, doctorSpecialty: ['A', 'B', 'C'] })).toEqual({
        ok: false,
        message: 'Choose at most 2 specialties.',
      });
    });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it('ends sessions and adds to a mission for this person', async () => {
    mockActions.endUserSessions.mockResolvedValue(undefined);
    mockActions.assignUserToMission.mockResolvedValue(undefined);
    const { result } = await loaded();
    await act(async () => {
      await result.current.endSessions('both');
      await result.current.assignMission('m-1');
    });
    expect(mockActions.endUserSessions).toHaveBeenCalledWith('u-1', 'both');
    expect(mockActions.assignUserToMission).toHaveBeenCalledWith('u-1', 'm-1');
  });

  it('loads missions and licences with their own states', async () => {
    mockActions.fetchMissionChoices.mockRejectedValueOnce(new Error('No connection')).mockResolvedValueOnce([]);
    mockActions.fetchUserLicenses.mockResolvedValue([]);
    const { result } = await loaded();
    await act(async () => {
      await result.current.loadMissions();
    });
    expect(result.current.missions).toEqual({ status: 'error', message: 'No connection' });
    await act(async () => {
      await result.current.loadMissions();
      await result.current.loadLicenses();
    });
    expect(result.current.missions).toEqual({ status: 'ready', value: [] });
    expect(result.current.licenses).toEqual({ status: 'ready', value: [] });
    expect(mockActions.fetchUserLicenses).toHaveBeenCalledWith('u-1');
  });

  it('pages the calls and the profile log', async () => {
    mockActions.fetchUserCallPage
      .mockResolvedValueOnce({ calls: [{ callId: 'c1', counterparties: [] }], nextCursor: 'n1' })
      .mockResolvedValueOnce({ calls: [{ callId: 'c2', counterparties: [] }], nextCursor: null });
    mockLogPage.mockResolvedValue({ ok: true, page: { logs: [], nextCursor: null } });
    const { result } = await loaded();
    await act(async () => {
      await result.current.loadCalls(null);
    });
    await act(async () => {
      await result.current.loadCalls('n1');
      await result.current.loadLog(null);
    });
    expect(mockActions.fetchUserCallPage).toHaveBeenNthCalledWith(1, 'u-1', null);
    expect(mockActions.fetchUserCallPage).toHaveBeenNthCalledWith(2, 'u-1', 'n1');
    expect(result.current.calls.calls.map((c) => c.callId)).toEqual(['c1', 'c2']);
    expect(result.current.calls.nextCursor).toBeNull();
    expect(mockLogPage).toHaveBeenCalledWith('https://org.example.org/api', 'tok', 'u-1', null);
    expect(result.current.log.loaded).toBe(true);
    expect(result.current.viewerId).toBe('admin-1');
  });
});

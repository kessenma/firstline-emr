// useMissionsManagementViewModel (admin parity M3): a mission made on the phone takes the
// files picked in the form, uploaded after the mission exists (as the web does); a delete says
// whether to keep the group chat; a change of dates alone is a change; and the admin's own chats
// are known, for "Open Group Chat".
import { act, renderHook } from '@testing-library/react-native';
import { installRecordingFormData, RecordingFormData } from '../../../testing/recordingFormData';

const mockRows: Record<string, unknown[]> = {};
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => {
    const key = Object.keys(mockRows).find((k) => sql.includes(k));
    return { data: key ? mockRows[key] : [], error: null, loading: false, refetch: jest.fn() };
  },
}));
jest.mock('../../../db/powerSyncSchema', () => ({
  TABLES: {
    USERS: 'users',
    MISSIONS: 'missions',
    MISSION_ATTACHMENTS: 'mission_attachments',
    INTERNAL_MESSAGE_THREAD_PARTICIPANTS: 'internal_message_thread_participants',
  },
}));
jest.mock('../../../hooks/useMissions', () => ({
  useMissions: () => ({
    loading: false,
    missions: [
      {
        id: 'm1',
        name: 'Amman Spring',
        country: 'Jordan',
        city: null,
        status: 'planned',
        hospitals: [],
        description: null,
        startDate: '2026-03-01 00:00:00Z',
        endDate: null,
        urls: [],
        isActiveIntake: false,
        defaultIntakeHospital: null,
      },
    ],
  }),
}));
jest.mock('../../../hooks/useMissionMembers', () => ({ useMissionMembers: () => ({ byUser: new Map() }) }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin-1' } }) }));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../config', () => ({
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
const mockUploadAllowed = jest.fn();
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: () => mockUploadAllowed() }));

import { useMissionsManagementViewModel } from '../useMissionsManagementViewModel';

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body),
  });
}

describe('useMissionsManagementViewModel', () => {
  const fetchMock = jest.fn();
  let restoreFormData: () => void;

  beforeEach(() => {
    fetchMock.mockReset();
    mockUploadAllowed.mockReset();
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
    restoreFormData = installRecordingFormData();
    mockRows.internal_message_thread_participants = [{ thread_id: 't-mine' }];
  });
  afterEach(() => restoreFormData());

  it('makes the mission, then uploads each picked file to it, and keeps going past a refusal', async () => {
    fetchMock
      .mockReturnValueOnce(answer(201, { mission: { id: 'new-1' } }))
      .mockReturnValueOnce(answer(400, { message: 'File size too large. Maximum size is 10MB.' }))
      .mockReturnValueOnce(answer(200, { attachment: { id: 'a2' } }));
    const { result } = renderHook(() => useMissionsManagementViewModel());

    let outcome: Awaited<ReturnType<typeof result.current.handleCreateMission>> | undefined;
    await act(async () => {
      outcome = await result.current.handleCreateMission(
        { name: 'Irbid Autumn', country: 'Jordan', startDate: '2026-09-01', endDate: '2026-09-14' },
        [
          { uri: 'file:///tmp/big.pdf', name: 'big.pdf', type: 'application/pdf', size: 1 },
          { uri: 'file:///tmp/map.png', name: 'map.png', type: 'image/png', size: 2 },
        ],
      );
    });

    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'https://clinic.example.test/api/admin/POST/create-mission',
      'https://clinic.example.test/api/missions/new-1/upload-attachment',
      'https://clinic.example.test/api/missions/new-1/upload-attachment',
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      name: 'Irbid Autumn',
      startDate: '2026-09-01',
      endDate: '2026-09-14',
    });
    const parts = (fetchMock.mock.calls[2][1].body as RecordingFormData).getParts();
    expect(parts).toEqual([
      { uri: 'file:///tmp/map.png', name: 'map.png', type: 'image/png', fieldName: 'file' },
      { string: 'map.png', fieldName: 'displayName' },
    ]);
    expect(outcome).toEqual({
      missionId: 'new-1',
      uploads: { uploaded: 1, failed: [{ name: 'big.pdf', message: 'File size too large. Maximum size is 10MB.' }] },
    });
    expect(result.current.isMutating).toBe(false);
  });

  it('sends no upload when none was picked, and none when the mission was refused', async () => {
    fetchMock.mockReturnValueOnce(answer(201, { mission: { id: 'new-2' } }));
    const { result } = renderHook(() => useMissionsManagementViewModel());
    await act(async () => {
      await result.current.handleCreateMission({ name: 'A', country: 'B' });
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReturnValueOnce(answer(400, { message: 'Name and country are required' }));
    await act(async () => {
      await expect(
        result.current.handleCreateMission({ name: '', country: '' }, [
          { uri: 'file:///tmp/a.pdf', name: 'a.pdf', type: 'application/pdf', size: 1 },
        ]),
      ).rejects.toThrow('Name and country are required');
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('counts a refused demo upload as a failed file, not a failed mission', async () => {
    fetchMock.mockReturnValueOnce(answer(201, { mission: { id: 'new-3' } }));
    mockUploadAllowed.mockImplementation(() => {
      throw new Error('Not available in the demo');
    });
    const { result } = renderHook(() => useMissionsManagementViewModel());
    let outcome: Awaited<ReturnType<typeof result.current.handleCreateMission>> | undefined;
    await act(async () => {
      outcome = await result.current.handleCreateMission({ name: 'A', country: 'B' }, [
        { uri: 'file:///tmp/a.pdf', name: 'a.pdf', type: 'application/pdf', size: 1 },
      ]);
    });
    expect(outcome?.uploads).toEqual({ uploaded: 0, failed: [{ name: 'a.pdf', message: 'Not available in the demo' }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says whether to keep the group chat when deleting', async () => {
    fetchMock.mockReturnValue(answer(200, { message: 'ok' }));
    const { result } = renderHook(() => useMissionsManagementViewModel());
    await act(async () => {
      await result.current.handleDeleteMission('m1', false);
    });
    await act(async () => {
      await result.current.handleDeleteMission('m1', true);
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://clinic.example.test/api/admin/POST/delete-mission');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ missionId: 'm1', archiveChat: false });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ missionId: 'm1', archiveChat: true });
  });

  it('counts a change of dates alone as a change', () => {
    const { result } = renderHook(() => useMissionsManagementViewModel());
    const mission = result.current.missionsData[0];
    const same = { name: mission.name, country: mission.country, status: mission.status, startDate: '2026-03-01', endDate: '' };
    expect(result.current.computeChangeSummary(mission, same)).toEqual([]);
    expect(result.current.computeChangeSummary(mission, { ...same, endDate: '2026-03-20' })).toEqual([
      'Change end date to 2026-03-20',
    ]);
  });

  it("knows the admin's own chats", () => {
    const { result } = renderHook(() => useMissionsManagementViewModel());
    expect([...result.current.myThreadIds]).toEqual(['t-mine']);
  });
});

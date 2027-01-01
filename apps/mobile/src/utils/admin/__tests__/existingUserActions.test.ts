// The calls Admin → Existing Users makes for one person, with the bodies the web's Existing
// users sends (ExistingDoctorsTriageEvacView / ViewModel, UserCallHistory).
import { demoBlockedBody } from '@firstline/shared/demo';
import { sessionEvents } from '../../../services/sessionEvents';
import { DemoBlockedError } from '../../demoBlocked';
import { NO_CONNECTION_MESSAGE } from '../../apiFailure';
import {
  END_SESSIONS_CHOICES,
  assignUserToMission,
  endSessionsMessage,
  endUserSessions,
  fetchMissionChoices,
  fetchUserCallPage,
  fetchUserLicenses,
  fetchUserProfile,
  parseCallPage,
} from '../existingUserActions';

jest.mock('../../../config', () => ({
  getApiUrl: (endpoint: string) => `https://org.example.org/api${endpoint}`,
}));

jest.mock('../../../utils/storage', () => ({
  storageUtils: { getToken: jest.fn(() => 'test-token') },
}));

function answer(status: number, body: unknown) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
  });
}

const call = () => (globalThis.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
const body = () => JSON.parse(String(call()[1].body));

describe('existingUserActions', () => {
  beforeEach(() => jest.clearAllMocks());

  it('ends sessions with POST sign-out-phones { userId, kind }', async () => {
    for (const { kind } of END_SESSIONS_CHOICES) {
      (globalThis as any).fetch = answer(200, { ok: true });
      await endUserSessions('u-1', kind);
      expect(call()[0]).toMatch(/\/api\/admin\/POST\/sign-out-phones$/);
      expect(call()[1].method).toBe('POST');
      expect(body()).toEqual({ userId: 'u-1', kind });
      expect((call()[1].headers as Record<string, string>).Authorization).toBe('Bearer test-token');
    }
    expect(END_SESSIONS_CHOICES.map((c) => c.kind)).toEqual(['phone', 'web', 'both']);
  });

  it("says the route's refusal when ending sessions fails", async () => {
    (globalThis as any).fetch = answer(404, { message: 'User not found' });
    await expect(endUserSessions('u-1', 'both')).rejects.toThrow('User not found');
  });

  it('adds to a mission with POST assign-mission-members { missionId, userIds, action }', async () => {
    (globalThis as any).fetch = answer(200, { message: 'ok' });
    await assignUserToMission('u-2', 'm-1');
    expect(call()[0]).toMatch(/\/api\/admin\/POST\/assign-mission-members$/);
    expect(call()[1].method).toBe('POST');
    expect(body()).toEqual({ missionId: 'm-1', userIds: ['u-2'], action: 'add' });
  });

  it('lists missions from GET /api/admin/GET/missions', async () => {
    (globalThis as any).fetch = answer(200, {
      missions: [
        { id: 'm-1', name: ' Gaza 2026 ', country: 'Palestine', memberCount: 3 },
        { id: '', name: 'no id' },
        { id: 'm-2', name: '', country: null },
      ],
    });
    expect(await fetchMissionChoices()).toEqual([
      { id: 'm-1', name: 'Gaza 2026', country: 'Palestine' },
      { id: 'm-2', name: 'Unnamed mission', country: '' },
    ]);
    expect(call()[0]).toMatch(/\/api\/admin\/GET\/missions$/);
    expect(call()[1].method).toBe('GET');
  });

  it('loads the profile from GET /api/user/{id}', async () => {
    (globalThis as any).fetch = answer(200, { id: 'u-3', firstName: 'Noor' });
    expect(await fetchUserProfile('u-3')).toEqual({ id: 'u-3', firstName: 'Noor' });
    expect(call()[0]).toMatch(/\/api\/user\/u-3$/);
  });

  it('reads licences, and a 404 as none uploaded', async () => {
    (globalThis as any).fetch = answer(200, {
      licenses: [{ specialty: 'Cardiology', signedUrl: 'https://s/x.pdf', uploadedAt: null, mimeType: 'application/pdf' }],
      userId: 'u-4',
    });
    expect(await fetchUserLicenses('u-4')).toEqual([
      { specialty: 'Cardiology', signedUrl: 'https://s/x.pdf', uploadedAt: null, mimeType: 'application/pdf' },
    ]);
    expect(call()[0]).toMatch(/\/api\/admin\/get-medical-license\?userId=u-4$/);

    (globalThis as any).fetch = answer(404, { error: 'User has no medical licenses' });
    expect(await fetchUserLicenses('u-4')).toEqual([]);

    (globalThis as any).fetch = answer(500, { error: 'Failed to generate signed URL' });
    await expect(fetchUserLicenses('u-4')).rejects.toThrow('Failed to generate signed URL');
  });

  it("pages a person's calls through GET /api/calls/user/{id}", async () => {
    (globalThis as any).fetch = answer(200, { calls: [], nextCursor: null });
    await fetchUserCallPage('u-5', null);
    expect(call()[0]).toMatch(/\/api\/calls\/user\/u-5\?limit=20$/);
    (globalThis as any).fetch = answer(200, { calls: [], nextCursor: null });
    await fetchUserCallPage('u-5', 'c/1');
    expect(call()[0]).toMatch(/\/api\/calls\/user\/u-5\?limit=20&cursor=c%2F1$/);
  });

  it('says there is no connection when no answer comes', async () => {
    (globalThis as any).fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(fetchMissionChoices()).rejects.toThrow(NO_CONNECTION_MESSAGE);
  });

  it("throws a demo's refusal as DemoBlockedError", async () => {
    (globalThis as any).fetch = answer(403, demoBlockedBody());
    const err = await endUserSessions('u-1', 'phone').catch((e) => e);
    expect(err).toBeInstanceOf(DemoBlockedError);
  });

  it('asks AuthContext to check the session on a 401', async () => {
    let asked = 0;
    const stop = sessionEvents.onUnauthorized(() => asked++);
    try {
      (globalThis as any).fetch = answer(401, { error: 'Your session has ended. Sign in again.' });
      await expect(assignUserToMission('u-1', 'm-1')).rejects.toThrow('Your session has ended. Sign in again.');
      expect(asked).toBe(1);
    } finally {
      stop();
    }
  });

  it('reads a call page, dropping rows without an id', () => {
    expect(
      parseCallPage({
        calls: [{ callId: 'c1', counterparties: null }, { nope: true }],
        nextCursor: 'next',
      }),
    ).toEqual({ calls: [{ callId: 'c1', counterparties: [] }], nextCursor: 'next' });
    expect(parseCallPage(null)).toEqual({ calls: [], nextCursor: null });
  });

  it('words the end-sessions confirm as the web does', () => {
    expect(endSessionsMessage(' Noor Test ')).toMatch(/^Noor Test will be signed out where you choose/);
    expect(endSessionsMessage('')).toMatch(/^This user will be signed out/);
  });
});

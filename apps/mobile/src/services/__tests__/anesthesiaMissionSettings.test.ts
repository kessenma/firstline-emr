// The requests of the phone's Anesthesia settings page (services/anesthesiaMissionSettings.ts):
// where each goes, what a change carries, and the three things an answer can be. The server
// decides who may change a setting; these only hand back what it said.
import { missionAnesthesiaDefaults } from '@firstline/shared/anesthesia';

const mockGet = jest.fn();
const mockPut = jest.fn();
jest.mock('../api', () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    put: (...args: unknown[]) => mockPut(...args),
  },
}));

import { askMissionSettings, getClearanceRule, getMissionTeam, saveMissionSettings } from '../anesthesiaMissionSettings';

const M = 'a7c43f81-496d-5c26-ae53-97faf1ac3d5d';
const answer = { settings: missionAnesthesiaDefaults(), row: null, canEdit: true };
const SENTENCE = 'A made-up sentence of the server.';

beforeEach(() => {
  mockGet.mockReset();
  mockPut.mockReset();
});

describe('asking what the server holds and whether this caller may change it', () => {
  it('asks the settings route for the mission, or for the organization that keeps no missions', async () => {
    mockGet.mockResolvedValue({ status: 200, data: answer });
    await askMissionSettings(M);
    await askMissionSettings(null);
    expect(mockGet.mock.calls.map((c) => c[0])).toEqual([
      `/api/anesthesia/mission-settings?missionId=${M}`,
      '/api/anesthesia/mission-settings?missionId=org',
    ]);
  });

  it("hands back the server's answer, with its own word on whether the caller may change them", async () => {
    mockGet.mockResolvedValue({ status: 200, data: { ...answer, canEdit: false } });
    expect(await askMissionSettings(M)).toEqual({ kind: 'answered', data: { ...answer, canEdit: false } });
  });

  it("a refusal is the server's status and its sentence as it came", async () => {
    mockGet.mockResolvedValue({ status: 403, error: SENTENCE });
    expect(await askMissionSettings(M)).toEqual({ kind: 'refused', status: 403, message: SENTENCE });
    mockGet.mockResolvedValue({ status: 404, error: 'Not Found' });
    expect(await askMissionSettings(M)).toEqual({ kind: 'refused', status: 404, message: 'Not Found' });
  });

  it('no connection, a failing server, an answer of another shape and a thrown error are all no answer', async () => {
    for (const res of [{ status: 0, error: 'Network request failed' }, { status: 502, error: 'Bad Gateway' }, { status: 200, data: { hello: 1 } }, { status: 200 }]) {
      mockGet.mockResolvedValue(res);
      expect(await askMissionSettings(M)).toEqual({ kind: 'unreachable' });
    }
    mockGet.mockRejectedValue(new Error('boom'));
    expect(await askMissionSettings(M)).toEqual({ kind: 'unreachable' });
  });
});

describe('sending a change', () => {
  it('sends only what was handed over, to the one route, with the mission', async () => {
    mockPut.mockResolvedValue({ status: 200, data: answer });
    await saveMissionSettings(M, { dripFigure: true });
    await saveMissionSettings(null, { listLastRound: false });
    expect(mockPut.mock.calls).toEqual([
      ['/api/anesthesia/mission-settings', { missionId: M, dripFigure: true }],
      ['/api/anesthesia/mission-settings', { missionId: 'org', listLastRound: false }],
    ]);
  });

  it("a refused change is the server's sentence as it came", async () => {
    mockPut.mockResolvedValue({ status: 403, error: SENTENCE });
    expect(await saveMissionSettings(M, { dripFigure: true })).toEqual({ kind: 'refused', status: 403, message: SENTENCE });
  });

  it('without a connection the answer is no answer, after one try: nothing is sent again later', async () => {
    mockPut.mockResolvedValue({ status: 0, error: 'Network request failed' });
    expect(await saveMissionSettings(M, { dripFigure: true })).toEqual({ kind: 'unreachable' });
    expect(mockPut).toHaveBeenCalledTimes(1);
  });
});

describe('the labels only the server has', () => {
  it("asks the web's team route for the levels", async () => {
    const team = { team: [{ id: 'u-1', name: 'Made-up Person', image: null, specialties: [], level: 'Not stated', markers: [] }], localStaff: [] };
    mockGet.mockResolvedValue({ status: 200, data: team });
    expect(await getMissionTeam(M)).toEqual(team);
    expect(mockGet).toHaveBeenCalledWith(`/api/anesthesia-settings/team?missionId=${M}`);
  });

  it('gives no levels without a usable answer', async () => {
    for (const res of [{ status: 0 }, { status: 403, error: SENTENCE }, { status: 200, data: { nothing: true } }]) {
      mockGet.mockResolvedValue(res);
      expect(await getMissionTeam(M)).toBeNull();
    }
  });

  it('reads the clearance rule, and gives none without an answer', async () => {
    mockGet.mockResolvedValue({ status: 200, data: { rule: 'both', applied: true } });
    expect(await getClearanceRule()).toBe('both');
    expect(mockGet).toHaveBeenCalledWith('/api/anesthesia/clearance-setting');
    mockGet.mockResolvedValue({ status: 0 });
    expect(await getClearanceRule()).toBeNull();
  });
});

// The phone's 24-hour looks: tied to one person, running ones only, and starting one needs
// the server.
const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('../../services/api', () => ({
  apiClient: { post: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a) },
}));

import {
  activeLookFor,
  refreshChartLooks,
  startChartLook,
  useChartLookStore,
} from '../useChartLookStore';

const P = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-21T10:00:00.000Z');
const look = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  patientId: P,
  reason: 'covering tonight',
  startedAt: NOW.toISOString(),
  endsAt: new Date(NOW.getTime() + 24 * 3600_000).toISOString(),
  endedAt: null,
  ...over,
});

beforeEach(() => {
  useChartLookStore.setState({ owner: null, looks: [] });
  mockPost.mockReset();
  mockGet.mockReset();
});

describe('chart look store', () => {
  it('finds a running look for its owner only', () => {
    useChartLookStore.getState().setLooks('me', [look()]);
    const s = useChartLookStore.getState();
    expect(activeLookFor(s, 'me', P, NOW)?.id).toBe('l1');
    expect(activeLookFor(s, 'someone-else', P, NOW)).toBeNull();
    expect(activeLookFor(s, 'me', 'other-patient', NOW)).toBeNull();
    expect(activeLookFor(s, 'me', P, new Date(NOW.getTime() + 25 * 3600_000))).toBeNull();
  });

  it('starts a look on the server and keeps it', async () => {
    mockPost.mockResolvedValue({ status: 201, data: { look: look({ id: 'new' }) } });
    const outcome = await startChartLook('me', P, 'covering tonight');
    expect(outcome).toEqual({ ok: true, look: expect.objectContaining({ id: 'new' }) });
    expect(mockPost).toHaveBeenCalledWith(`/api/patient/${P}/chart-look`, { reason: 'covering tonight' });
    expect(activeLookFor(useChartLookStore.getState(), 'me', P, NOW)?.id).toBe('new');
  });

  it('says a look needs a connection when offline, and passes the server refusal on', async () => {
    mockPost.mockResolvedValue({ status: 0, error: 'Network request failed' });
    const offline = await startChartLook('me', P, 'covering tonight');
    expect(offline.ok).toBe(false);
    expect(!offline.ok && offline.message).toMatch(/connection/);
    mockPost.mockResolvedValue({ status: 400, error: 'Say why you need to look at this chart.' });
    const refused = await startChartLook('me', P, 'x');
    expect(!refused.ok && refused.message).toBe('Say why you need to look at this chart.');
    expect(useChartLookStore.getState().looks).toEqual([]);
  });

  it('names a server without looks, and never shows a bare "Request failed"', async () => {
    mockPost.mockResolvedValue({ status: 404, error: 'Request failed: ' });
    const old = await startChartLook('me', P, 'covering tonight');
    expect(!old.ok && old.message).toBe("This server doesn't offer 24-hour looks yet.");
    mockPost.mockResolvedValue({ status: 404, error: 'Patient Not Found' });
    const gone = await startChartLook('me', P, 'covering tonight');
    expect(!gone.ok && gone.message).toBe('Patient Not Found');
    mockPost.mockResolvedValue({ status: 500, error: 'Request failed: ' });
    const failed = await startChartLook('me', P, 'covering tonight');
    expect(!failed.ok && failed.message).toBe('Could not start the 24-hour look.');
  });

  it('a chart that opens anyway (409) needs no look', async () => {
    mockPost.mockResolvedValue({ status: 409, error: 'no look needed' });
    expect(await startChartLook('me', P, 'covering tonight')).toEqual({ ok: true, look: null });
  });

  it('refresh replaces the list, and keeps it when the server is out of reach', async () => {
    mockGet.mockResolvedValue({ status: 200, data: { looks: [look({ id: 'a' })] } });
    await refreshChartLooks('me');
    expect(useChartLookStore.getState().looks.map((l) => l.id)).toEqual(['a']);
    mockGet.mockResolvedValue({ status: 0, error: 'offline' });
    await refreshChartLooks('me');
    expect(useChartLookStore.getState().looks.map((l) => l.id)).toEqual(['a']);
  });
});

// The chat reads where a patient's messages go when it opens, on foreground and when its
// refresh key changes; only the newest answer counts, and a read that gets none clears the
// badge (offline, an older server).

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

jest.mock('../../../../../services/api', () => {
  const state = {
    calls: [] as string[],
    answers: [] as Array<{ status: number; data?: unknown }>,
    pending: [] as Array<(value: { status: number; data?: unknown }) => void>,
    hold: false,
  };
  return {
    __state: state,
    apiClient: {
      get: (endpoint: string) => {
        state.calls.push(endpoint);
        if (state.hold) {
          return new Promise(resolve => state.pending.push(resolve));
        }
        return Promise.resolve(state.answers.shift() ?? { status: 404, error: 'Not found' });
      },
    },
  };
});

import { usePatientChannel } from '../usePatientChannel';

const api = jest.requireMock('../../../../../services/api').__state as {
  calls: string[];
  answers: Array<{ status: number; data?: unknown }>;
  pending: Array<(value: { status: number; data?: unknown }) => void>;
  hold: boolean;
};

const PATIENT = '11111111-2222-4333-8444-555555555555';
const OTHER = '66666666-7777-4888-8999-000000000000';
const portal = { channel: 'portal', mode: 'portal', doorbell: 'ok', portalLastSeenAt: null };
const telegram = { channel: 'telegram', mode: 'telegram', doorbell: null, portalLastSeenAt: null };

let foreground: ((state: string) => void) | null = null;
let removed = 0;

beforeEach(() => {
  api.calls = [];
  api.answers = [];
  api.pending = [];
  api.hold = false;
  foreground = null;
  removed = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    handler: (state: string) => void,
  ) => {
    foreground = handler;
    return { remove: () => void removed++ };
  }) as unknown as typeof AppState.addEventListener);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('usePatientChannel', () => {
  it('reads the patient\'s channel route when the chat opens', async () => {
    api.answers.push({ status: 200, data: portal });
    const { result } = renderHook(() => usePatientChannel(PATIENT));
    await waitFor(() => expect(result.current?.channel).toBe('portal'));
    expect(api.calls).toEqual([`/api/patient/${PATIENT}/channel`]);
    expect(result.current?.sentOnTelegram).toEqual([]);
  });

  it('shows nothing on a server without the route', async () => {
    const { result } = renderHook(() => usePatientChannel(PATIENT));
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(result.current).toBeNull();
  });

  it('reads again on foreground, and a failed read (offline) clears what was shown', async () => {
    api.answers.push({ status: 200, data: portal });
    const { result } = renderHook(() => usePatientChannel(PATIENT));
    await waitFor(() => expect(result.current?.channel).toBe('portal'));

    api.answers.push({ status: 200, data: telegram });
    await act(async () => foreground?.('active'));
    await waitFor(() => expect(result.current?.channel).toBe('telegram'));

    // Going to the background reads nothing.
    await act(async () => foreground?.('background'));
    expect(api.calls).toHaveLength(2);

    api.answers.push({ status: 0, error: 'Network request failed' } as never);
    await act(async () => foreground?.('active'));
    await waitFor(() => expect(result.current).toBeNull());
    expect(api.calls).toHaveLength(3);
  });

  it('reads again when the refresh key changes, not on every render', async () => {
    api.answers.push({ status: 200, data: portal });
    const { result, rerender } = renderHook(
      ({ key }: { key: unknown }) => usePatientChannel(PATIENT, key),
      { initialProps: { key: 3 as unknown } },
    );
    await waitFor(() => expect(result.current?.channel).toBe('portal'));
    rerender({ key: 3 });
    expect(api.calls).toHaveLength(1);
    api.answers.push({ status: 200, data: { ...portal, sentOnTelegram: ['m-9'] } });
    rerender({ key: 4 });
    await waitFor(() => expect(result.current?.sentOnTelegram).toEqual(['m-9']));
    expect(api.calls).toHaveLength(2);
  });

  it('drops a late answer for the previous patient', async () => {
    api.hold = true;
    const { result, rerender } = renderHook(({ id }: { id: string }) => usePatientChannel(id), {
      initialProps: { id: PATIENT },
    });
    rerender({ id: OTHER });
    expect(api.calls).toEqual([
      `/api/patient/${PATIENT}/channel`,
      `/api/patient/${OTHER}/channel`,
    ]);
    // The second patient's answer comes first, then the first patient's, late.
    await act(async () => api.pending[1]({ status: 200, data: telegram }));
    await act(async () => api.pending[0]({ status: 200, data: portal }));
    expect(result.current?.channel).toBe('telegram');
  });

  it('reads nothing without a patient and stops listening when closed', async () => {
    const { result, unmount } = renderHook(() => usePatientChannel(''));
    await act(async () => {});
    expect(api.calls).toEqual([]);
    expect(result.current).toBeNull();
    unmount();
    expect(removed).toBe(1);
  });
});

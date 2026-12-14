// The phone's visit undo bar right after a removal reaches the server: it says the full window
// (20 minutes), not one more. The clock the bar reads used to be older than the server's
// removedAt until the next 15 s tick.
import { renderHook, act } from '@testing-library/react-native';
import { RESTORE_WINDOW_MINUTES } from '@firstline/shared/visits';

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true }),
}));
jest.mock('../../../../config', () => ({ getApiUrl: () => 'http://server.test/api' }));
jest.mock('../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => null } }));

import { useVisitUndo } from '../useVisitUndo';
import { visitUndoStore } from '../../../../utils/visitUndo';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const ENC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const T0 = Date.parse('2026-12-13T15:00:00.000Z');

describe('useVisitUndo', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });
  afterEach(() => {
    act(() => visitUndoStore.dismiss(ENC));
    jest.useRealTimers();
  });

  it('offers the full window, not one minute more, as soon as the removal is uploaded', () => {
    const { result } = renderHook(() => useVisitUndo(PATIENT));
    act(() => visitUndoStore.removedLocally(ENC, PATIENT, 'the visit of Dec 13, 2026'));
    expect(result.current.items[0].offer.kind).toBe('waiting');

    // The upload lands 5 s later (before the 15 s tick); the server stamps removedAt then.
    jest.setSystemTime(T0 + 5000);
    act(() => visitUndoStore.removalUploaded(ENC, new Date(T0 + 5000).toISOString()));

    expect(result.current.items[0].offer).toMatchObject({
      kind: 'undo',
      minutesLeft: RESTORE_WINDOW_MINUTES,
      text: `Removed the visit of Dec 13, 2026. You can undo this for ${RESTORE_WINDOW_MINUTES} more minutes.`,
    });
  });
});

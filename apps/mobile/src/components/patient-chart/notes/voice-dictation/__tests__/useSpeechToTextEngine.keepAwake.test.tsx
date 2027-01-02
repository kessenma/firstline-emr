// Every dictation mode listens through useSpeechToTextEngine, so the screen stays on there:
// from the moment listening starts until 30 s after it stops (Hands-Free's spoken prompt
// between fields), and never after the screen using it is gone.
import { act, renderHook } from '@testing-library/react-native';

const mockHolds = { count: 0 };
jest.mock('../../../../../services/keepAwake', () => ({
  holdKeepAwake: () => {
    mockHolds.count += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      mockHolds.count -= 1;
    };
  },
}));

jest.mock('../../../../../native/NativeSpeechRecognition', () => ({
  SpeechRecognition: {
    isModuleAvailable: () => true,
    isAvailable: () => Promise.resolve(true),
    requestPermission: () => Promise.resolve('authorized'),
    startListening: () => Promise.resolve(),
    stopListening: () => Promise.resolve('ice and rest'),
    cancelListening: () => Promise.resolve(),
    addListener: () => ({ remove: () => {} }),
  },
}));

import { KEEP_AWAKE_AFTER_LISTENING_MS, useSpeechToTextEngine } from '../useSpeechToTextEngine';

beforeEach(() => {
  mockHolds.count = 0;
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

test('the screen stays on while listening and for 30 s after', async () => {
  expect(KEEP_AWAKE_AFTER_LISTENING_MS).toBe(30_000);
  const { result } = renderHook(() => useSpeechToTextEngine());
  expect(mockHolds.count).toBe(0);

  await act(() => result.current.startListening());
  expect(result.current.isListening).toBe(true);
  expect(mockHolds.count).toBe(1);

  await act(async () => {
    await result.current.stopListening();
  });
  expect(result.current.isListening).toBe(false);
  act(() => jest.advanceTimersByTime(29_000));
  expect(mockHolds.count).toBe(1);
  act(() => jest.advanceTimersByTime(1_000));
  expect(mockHolds.count).toBe(0);
});

test('closing the screen that listens lets go at once', async () => {
  const { result, unmount } = renderHook(() => useSpeechToTextEngine());
  await act(() => result.current.startListening());
  expect(mockHolds.count).toBe(1);
  unmount();
  expect(mockHolds.count).toBe(0);
});

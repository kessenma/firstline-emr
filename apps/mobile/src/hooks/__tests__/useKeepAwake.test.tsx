// useKeepAwake holds the screen on while active, lets go after the delay (a new active inside
// the delay carries on without a gap), and always lets go on unmount.
import { renderHook } from '@testing-library/react-native';

const mockHolds = { count: 0, taken: 0 };
jest.mock('../../services/keepAwake', () => ({
  holdKeepAwake: () => {
    mockHolds.count += 1;
    mockHolds.taken += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      mockHolds.count -= 1;
    };
  },
}));

import { useKeepAwake } from '../useKeepAwake';

beforeEach(() => {
  mockHolds.count = 0;
  mockHolds.taken = 0;
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('useKeepAwake', () => {
  test('held while active, let go at once without a delay', () => {
    const { rerender } = renderHook(({ on }: { on: boolean }) => useKeepAwake(on), { initialProps: { on: false } });
    expect(mockHolds.count).toBe(0);
    rerender({ on: true });
    expect(mockHolds.count).toBe(1);
    rerender({ on: false });
    expect(mockHolds.count).toBe(0);
  });

  test('with a delay it stays on that long, and listening again inside it carries on', () => {
    const { rerender } = renderHook(({ on }: { on: boolean }) => useKeepAwake(on, 30_000), { initialProps: { on: true } });
    expect(mockHolds.count).toBe(1);

    rerender({ on: false }); // a spoken prompt between fields
    jest.advanceTimersByTime(20_000);
    expect(mockHolds.count).toBe(1);
    rerender({ on: true }); // listening again
    jest.advanceTimersByTime(60_000);
    expect(mockHolds.count).toBe(1);
    expect(mockHolds.taken).toBe(1); // the same hold, never dropped

    rerender({ on: false });
    jest.advanceTimersByTime(29_999);
    expect(mockHolds.count).toBe(1);
    jest.advanceTimersByTime(1);
    expect(mockHolds.count).toBe(0);
  });

  test('unmount lets go at once, also inside the delay', () => {
    const a = renderHook(() => useKeepAwake(true, 30_000));
    expect(mockHolds.count).toBe(1);
    a.unmount();
    expect(mockHolds.count).toBe(0);

    const b = renderHook(({ on }: { on: boolean }) => useKeepAwake(on, 30_000), { initialProps: { on: true } });
    b.rerender({ on: false });
    b.unmount();
    expect(mockHolds.count).toBe(0);
    jest.advanceTimersByTime(30_000);
    expect(mockHolds.count).toBe(0);
  });

  test('two users at once each hold it', () => {
    const sheet = renderHook(() => useKeepAwake(true));
    const field = renderHook(() => useKeepAwake(true));
    expect(mockHolds.count).toBe(2);
    sheet.unmount();
    expect(mockHolds.count).toBe(1);
    field.unmount();
    expect(mockHolds.count).toBe(0);
  });
});

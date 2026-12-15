// A bottom sheet is drawn over the whole window, so it asks for the window's insets. On a
// demo server the nearest provider sits under the banner and reports no top inset.

const mockNearest = { top: 0, right: 0, bottom: 34, left: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockNearest,
}));

import React from 'react';
import { renderHook } from '@testing-library/react-native';
import { useWindowInsets, WindowInsetsContext } from '../windowInsets';

describe('useWindowInsets', () => {
  it('returns the usual insets when nothing provides the window (every other server)', () => {
    const { result } = renderHook(() => useWindowInsets());
    expect(result.current).toBe(mockNearest);
  });

  it("returns the window's insets inside the demo frame", () => {
    const window = { top: 62, right: 0, bottom: 34, left: 0 };
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <WindowInsetsContext.Provider value={window}>{children}</WindowInsetsContext.Provider>
    );
    const { result } = renderHook(() => useWindowInsets(), { wrapper });
    expect(result.current).toBe(window);
    expect(result.current.top).toBe(62);
  });
});

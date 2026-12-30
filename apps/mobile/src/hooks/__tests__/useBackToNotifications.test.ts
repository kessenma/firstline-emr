// useBackToNotifications (notification taps D7): Back on a screen a notice opened pops it and
// returns to the Notifications tab; other screens and other ways of leaving are left alone.
import { act, renderHook } from '@testing-library/react-native';
import {
  returnsToNotifications,
  useBackToNotifications,
  type BackNavigation,
} from '../useBackToNotifications';

jest.useFakeTimers();

function fakeNavigation(index: number) {
  const calls: unknown[][] = [];
  let listener: ((e: { data: { action: { type: string } } }) => void) | null = null;
  const tabs = { navigate: (name: string) => void calls.push(['tabs.navigate', name]) };
  const nav: BackNavigation = {
    addListener: (_event, cb) => {
      listener = cb;
      return () => {
        listener = null;
      };
    },
    getParent: () => tabs,
    getState: () => ({ index }),
    goBack: () => {
      calls.push(['goBack']);
      listener?.({ data: { action: { type: 'GO_BACK' } } });
    },
    dispatch: (action) => void calls.push(['dispatch', action]),
    navigate: (name) => void calls.push(['navigate', name]),
  };
  return { nav, calls, remove: (type: string) => listener?.({ data: { action: { type } } }), hasListener: () => !!listener };
}

describe('returnsToNotifications', () => {
  it('only for GO_BACK and POP on a screen a notice opened', () => {
    expect(returnsToNotifications('GO_BACK', true)).toBe(true);
    expect(returnsToNotifications('POP', true)).toBe(true);
    expect(returnsToNotifications('POP_TO_TOP', true)).toBe(false);
    expect(returnsToNotifications('REPLACE', true)).toBe(false);
    expect(returnsToNotifications('GO_BACK', false)).toBe(false);
  });
});

describe('useBackToNotifications', () => {
  it("the screen's Back pops it, then the Notifications tab opens", () => {
    const f = fakeNavigation(1);
    const { result } = renderHook(() => useBackToNotifications(f.nav, true, 'PatientDashboard'));
    act(() => result.current());
    act(() => jest.runAllTimers());
    expect(f.calls).toEqual([['goBack'], ['tabs.navigate', 'Notifications']]);
  });

  it("Android's Back and the iOS swipe (POP) return to Notifications too", () => {
    const f = fakeNavigation(1);
    renderHook(() => useBackToNotifications(f.nav, true));
    act(() => f.remove('POP'));
    act(() => jest.runAllTimers());
    expect(f.calls).toEqual([['tabs.navigate', 'Notifications']]);
  });

  it('a tap on the Dashboard tab (pop to top) stays on the Dashboard tab', () => {
    const f = fakeNavigation(1);
    renderHook(() => useBackToNotifications(f.nav, true));
    act(() => f.remove('POP_TO_TOP'));
    act(() => jest.runAllTimers());
    expect(f.calls).toEqual([]);
  });

  it('a screen not opened by a notice registers nothing', () => {
    const f = fakeNavigation(1);
    renderHook(() => useBackToNotifications(f.nav, false));
    expect(f.hasListener()).toBe(false);
  });

  it("alone on its stack, the tab's first screen is put under it before leaving", () => {
    const f = fakeNavigation(0);
    const { result } = renderHook(() => useBackToNotifications(f.nav, true, 'PatientDashboard'));
    act(() => result.current());
    expect(f.calls).toEqual([
      ['dispatch', { type: 'REPLACE', payload: { name: 'PatientDashboard' } }],
      ['tabs.navigate', 'Notifications'],
    ]);
  });
});

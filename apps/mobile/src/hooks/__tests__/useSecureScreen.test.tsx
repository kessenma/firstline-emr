// useSecureScreen holds the screen protection while its screen is the one in view: a chart
// left open in the Patients stack lets go when the person switches to another tab (Profile),
// and holds again when they come back. Mounting alone is not enough.
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';

// The real package is ESM jest doesn't transform here; the hook needs only the context.
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
}));

const mockHolds = { count: 0 };
jest.mock('../../services/secureScreen', () => ({
  holdSecureScreen: () => {
    mockHolds.count += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      mockHolds.count -= 1;
    };
  },
}));

import { secureScreenHeld, useSecureScreen } from '../useSecureScreen';

/** A stand-in for a screen's navigation object: focus state plus focus/blur listeners. */
function fakeNavigation(initiallyFocused: boolean) {
  let focused = initiallyFocused;
  const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
  return {
    isFocused: () => focused,
    addListener: (event: 'focus' | 'blur', fn: () => void) => {
      listeners[event].push(fn);
      return () => {
        listeners[event] = listeners[event].filter(f => f !== fn);
      };
    },
    emit(event: 'focus' | 'blur') {
      focused = event === 'focus';
      listeners[event].forEach(fn => fn());
    },
    listenerCount: () => listeners.focus.length + listeners.blur.length,
  };
}

function Screen({ active = true }: { active?: boolean }) {
  useSecureScreen(active);
  return null;
}

function renderIn(navigation: ReturnType<typeof fakeNavigation> | undefined, active = true) {
  return render(
    <NavigationContext.Provider value={navigation as never}>
      <Screen active={active} />
    </NavigationContext.Provider>,
  );
}

beforeEach(() => {
  mockHolds.count = 0;
});

describe('useSecureScreen', () => {
  test('a chart in view holds; another tab in front lets go; back to the chart holds again', () => {
    const navigation = fakeNavigation(true);
    const screen = renderIn(navigation);
    expect(mockHolds.count).toBe(1);

    act(() => navigation.emit('blur')); // Profile tab
    expect(mockHolds.count).toBe(0);

    act(() => navigation.emit('focus')); // back to the chart
    expect(mockHolds.count).toBe(1);

    screen.unmount();
    expect(mockHolds.count).toBe(0);
    expect(navigation.listenerCount()).toBe(0);
  });

  test('a chart mounted under another tab holds nothing until it comes into view', () => {
    const navigation = fakeNavigation(false);
    renderIn(navigation);
    expect(mockHolds.count).toBe(0);
    act(() => navigation.emit('focus'));
    expect(mockHolds.count).toBe(1);
  });

  test('not active (a closed media viewer) holds nothing even in view', () => {
    renderIn(fakeNavigation(true), false);
    expect(mockHolds.count).toBe(0);
  });

  test('outside a navigator it holds while mounted', () => {
    const screen = renderIn(undefined);
    expect(mockHolds.count).toBe(1);
    screen.unmount();
    expect(mockHolds.count).toBe(0);
  });

  test('the rule', () => {
    expect(secureScreenHeld(true, true)).toBe(true);
    expect(secureScreenHeld(true, false)).toBe(false);
    expect(secureScreenHeld(false, true)).toBe(false);
  });
});

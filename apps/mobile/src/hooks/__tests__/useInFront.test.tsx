// useInFront (admin parity M6f): true only while the navigator says the screen has focus and the
// app is active, so the Data Exchange section stops moving runs when either goes away.
import { AppState } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';

const listeners: Record<string, Array<() => void>> = {};
const navigation = {
  focused: true,
  isFocused: () => navigation.focused,
  addListener: (event: string, cb: () => void) => {
    (listeners[event] ??= []).push(cb);
    return () => {
      listeners[event] = listeners[event].filter(x => x !== cb);
    };
  },
};

jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { NavigationContext: React.createContext(undefined) };
});

import React from 'react';
import { NavigationContext } from '@react-navigation/native';
import { useInFront } from '../useInFront';

describe('useInFront', () => {
  let appStateCb: ((s: string) => void) | null = null;
  beforeEach(() => {
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => {
      appStateCb = cb;
      return { remove: jest.fn() };
    }) as never);
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <NavigationContext.Provider value={navigation as never}>{children}</NavigationContext.Provider>
  );

  it('follows focus and the app state', () => {
    const { result } = renderHook(() => useInFront(), { wrapper });
    expect(result.current).toBe(true);
    act(() => listeners.blur.forEach(cb => cb()));
    expect(result.current).toBe(false);
    act(() => listeners.focus.forEach(cb => cb()));
    expect(result.current).toBe(true);
    act(() => appStateCb?.('background'));
    expect(result.current).toBe(false);
    act(() => appStateCb?.('active'));
    expect(result.current).toBe(true);
  });

  it('without a navigator it follows the app state alone', () => {
    const { result } = renderHook(() => useInFront());
    expect(result.current).toBe(true);
    act(() => appStateCb?.('inactive'));
    expect(result.current).toBe(false);
  });
});

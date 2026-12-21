// The app-switcher cover appears at once when the app stops being active (iOS, signed in)
// and leaves when it is back.
import React from 'react';
import { AppState, Platform } from 'react-native';
import { act, render } from '@testing-library/react-native';

jest.mock('../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: jest.fn(() => 'token') },
}));

const { TokenStorage } = jest.requireMock('../../services/TokenStorage');

import { PrivacyCover } from '../PrivacyCover';

// The cover is hidden from screen readers on purpose; include it in queries.
const HIDDEN = { includeHiddenElements: true };

let handler: ((state: string) => void) | null = null;

beforeEach(() => {
  handler = null;
  Platform.OS = 'ios';
  TokenStorage.getAuthToken.mockReturnValue('token');
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: any) => {
    handler = h;
    return { remove: jest.fn() };
  }) as any);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('PrivacyCover', () => {
  it('covers the app while it is inactive and leaves after it is active again', () => {
    jest.useFakeTimers();
    const screen = render(<PrivacyCover />);
    expect(screen.queryByTestId('privacy-cover', HIDDEN)).toBeNull();

    act(() => handler?.('inactive'));
    expect(screen.getByTestId('privacy-cover', HIDDEN)).toBeTruthy();

    act(() => handler?.('active'));
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.queryByTestId('privacy-cover', HIDDEN)).toBeNull();
  });

  it('shows nothing while nobody is signed in', () => {
    TokenStorage.getAuthToken.mockReturnValue(null);
    const screen = render(<PrivacyCover />);
    act(() => handler?.('inactive'));
    expect(screen.queryByTestId('privacy-cover', HIDDEN)).toBeNull();
  });
});

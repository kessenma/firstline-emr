// The one full screen for a server whose data shape number is higher than this app's
// (screens/AppTooOldScreen.tsx), and the rule that decides when it stands (hooks/useDataShape).
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';

jest.mock('../../components/ui/AnimatedGradientBackground', () => ({ AnimatedGradientBackground: () => null }));
jest.mock('../../components/org/OrgLogo', () => ({ OrgLogo: () => null }));
jest.mock('../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: null, displayName: 'Example Clinic', isNamed: true, logoUri: null, isDemo: false, demo: null }),
}));
jest.mock('../../hooks/useAppVersion', () => ({ useAppVersion: () => ({ displayVersion: '1.0.141 (142)' }) }));
jest.mock('../../config', () => ({ getActiveBaseUrl: () => 'https://clinic.example.org' }));

interface State {
  serverKey: string;
  profile: null | { displayName: string; dataShape?: number };
  logoUri: null;
}
const mockStore: { current: State } = {
  current: { serverKey: 'https://clinic.example.org', profile: null, logoUri: null },
};
const mockProfileListeners = new Set<() => void>();
jest.mock('../../services/OrgProfileService', () => ({
  orgProfileStore: {
    getSnapshot: () => mockStore.current,
    subscribe: (listener: () => void) => {
      mockProfileListeners.add(listener);
      return () => mockProfileListeners.delete(listener);
    },
  },
}));

import { APP_TOO_OLD_MESSAGE, DATA_SHAPE } from '@firstline/shared/user';
import AppTooOldScreen, { tooOldParts } from '../AppTooOldScreen';
import { useAppTooOld } from '../../hooks/useDataShape';
import { appTooOld } from '../../services/appTooOld';

function setProfileState(next: Partial<State>) {
  mockStore.current = { ...mockStore.current, ...next };
  mockProfileListeners.forEach((listener) => listener());
}

beforeEach(() => {
  mockStore.current = { serverKey: 'https://clinic.example.org', profile: null, logoUri: null };
  appTooOld.clear();
});

describe('the "too old" screen', () => {
  it("says the server's sentence, as one element for a screen reader", () => {
    const view = render(<AppTooOldScreen onChangeServer={jest.fn()} />);
    expect(view.getByText('This app is too old for this server.')).toBeTruthy();
    expect(view.getByText('Update the app.')).toBeTruthy();
    expect(view.getByLabelText(APP_TOO_OLD_MESSAGE)).toBeTruthy();
    expect(view.getByLabelText(APP_TOO_OLD_MESSAGE).props.accessibilityRole).toBe('alert');
  });

  it('names the server it is about, and the app version', () => {
    const view = render(<AppTooOldScreen onChangeServer={jest.fn()} />);
    expect(view.getByText(/Example Clinic/)).toBeTruthy();
    expect(view.getByText('clinic.example.org')).toBeTruthy();
    expect(view.getByText('1.0.141 (142)')).toBeTruthy();
  });

  it('offers no sign-in, no retry and nothing to dismiss: only another server', () => {
    const onChangeServer = jest.fn();
    const view = render(<AppTooOldScreen onChangeServer={onChangeServer} />);
    const pressables = view.root.findAll(
      (node) => typeof node.type === 'string' && typeof node.props.onPress === 'function',
    );
    const inputs = view.root.findAll((node) => String(node.type) === 'TextInput');
    expect(inputs).toHaveLength(0);
    for (const word of ['Sign In', 'Try again', 'Retry', 'Close', 'OK', 'Dismiss', 'Enter the demo']) {
      // A yes or no, never the element: jest dies printing a rendered node as a difference.
      expect([word, view.queryByText(word) === null]).toEqual([word, true]);
    }
    fireEvent.press(view.getByText('Use another server'));
    expect(onChangeServer).toHaveBeenCalledTimes(1);
    // One thing to press, however it is counted in the tree.
    expect(new Set(pressables.map((node) => node.props.onPress)).size).toBeLessThanOrEqual(1);
  });

  it('without a way to another server it offers nothing to press at all', () => {
    const view = render(<AppTooOldScreen />);
    expect(view.queryByText('Use another server')).toBeNull();
    expect(view.getByTestId('app-too-old-screen')).toBeTruthy();
  });

  it('sets the sentence in its two parts, whatever the sentence', () => {
    expect(tooOldParts()).toEqual({ what: 'This app is too old for this server.', todo: 'Update the app.' });
    expect(tooOldParts('One sentence only.')).toEqual({ what: 'One sentence only.', todo: '' });
    expect(tooOldParts('No full stop')).toEqual({ what: 'No full stop', todo: '' });
    expect(tooOldParts('A. B. C.')).toEqual({ what: 'A.', todo: 'B. C.' });
  });
});

describe('when the screen stands (useAppTooOld)', () => {
  it('not today: app and server at the same number, a server without the number, no profile', () => {
    const { result } = renderHook(() => useAppTooOld());
    expect(result.current).toBe(false);
    act(() => setProfileState({ profile: { displayName: 'Example Clinic', dataShape: DATA_SHAPE } }));
    expect(result.current).toBe(false);
    act(() => setProfileState({ profile: { displayName: 'Example Clinic' } }));
    expect(result.current).toBe(false);
  });

  it("stands as soon as the server's profile states a higher number", () => {
    const { result } = renderHook(() => useAppTooOld());
    act(() => setProfileState({ profile: { displayName: 'Example Clinic', dataShape: DATA_SHAPE + 1 } }));
    expect(result.current).toBe(true);
  });

  it('stands when this server answered "too old", and no longer once another server is chosen', () => {
    const { result } = renderHook(() => useAppTooOld());
    act(() => appTooOld.saidBy('https://clinic.example.org/'));
    expect(result.current).toBe(true);
    // The app now points at another server: what the first one said does not stand for it.
    act(() => setProfileState({ serverKey: 'https://other.example.org', profile: null }));
    expect(result.current).toBe(false);
    // Back on the first, with what it said forgotten (App.tsx clears it when a server is chosen).
    act(() => {
      appTooOld.clear();
      setProfileState({ serverKey: 'https://clinic.example.org' });
    });
    expect(result.current).toBe(false);
  });
});

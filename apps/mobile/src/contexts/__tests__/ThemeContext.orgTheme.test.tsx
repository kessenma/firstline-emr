// Phase 9: ThemeProvider takes the organization's colours from the cached profile
// (useOrgTheme, App.tsx) and rebuilds only when the server's themeVersion changes.
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { orgTheme } from '@firstline/shared/org';
import { ThemeProvider, useThemeColors } from '../ThemeContext';
import { useOrgTheme } from '../../hooks/useOrgTheme';
import { lightColors, darkColors } from '../../utils/colors';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

// The store as OrgProfileService builds it at launch from the MMKV cache (no network).
jest.mock('../../services/OrgProfileService', () => {
  const listeners = new Set<() => void>();
  const store = {
    state: { serverKey: 'https://clinic.example', baseUrl: 'https://clinic.example', profile: null as any, logoUri: null },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshot: () => store.state,
    set(profile: any) {
      store.state = { ...store.state, profile };
      listeners.forEach((l) => l());
    },
  };
  return { orgProfileStore: store };
});

const store = jest.requireMock('../../services/OrgProfileService').orgProfileStore;

const seen: Record<string, string>[] = [];
const last = () => seen[seen.length - 1];
function Probe() {
  const c = useThemeColors();
  seen.push({ primary: c.primary, primaryForeground: c.primaryForeground, error: c.error });
  return <Text>{c.primary}</Text>;
}

function App() {
  const brand = useOrgTheme();
  return (
    <ThemeProvider brand={brand}>
      <Probe />
    </ThemeProvider>
  );
}

const profile = (primaryColor: string | null, themeVersion?: string) => ({
  name: 'Clinic',
  displayName: 'Clinic',
  primaryColor,
  secondaryColor: null,
  ...(themeVersion ? { themeVersion } : {}),
});

describe('ThemeProvider with the organization colours', () => {
  beforeEach(() => {
    seen.length = 0;
    mockScheme = 'light';
  });

  it('no profile or no colours: Firstline greyscale', () => {
    store.set(null);
    render(<App />);
    expect(last().primary).toBe(lightColors.primary);
    act(() => store.set(profile(null, 'v0')));
    expect(last().primary).toBe(lightColors.primary);
  });

  it('cached teal applies from the first render, light and dark; status colours stay', () => {
    store.set(profile('#0f766e', 'v1'));
    const { rerender } = render(<App />);
    const teal = orgTheme('#0f766e', null);
    expect(seen[0].primary).toBe(teal.light.primary);
    expect(seen[0].primaryForeground).toBe(teal.light.primaryForeground);
    expect(seen[0].error).toBe(lightColors.error);
    mockScheme = 'dark';
    rerender(<App />);
    expect(last().primary).toBe(teal.dark.primary);
    expect(last().error).toBe(darkColors.error);
  });

  it('a new themeVersion rebuilds the theme; the same version keeps it', () => {
    store.set(profile('#0f766e', 'v1'));
    render(<App />);
    const before = seen.length;
    act(() => store.set({ ...profile('#0f766e', 'v1'), website: 'x' }));
    // Same version: same theme object, so the probe isn't handed new colours.
    expect(last().primary).toBe(orgTheme('#0f766e', null).light.primary);
    act(() => store.set(profile('#991b1b', 'v2')));
    expect(seen.length).toBeGreaterThan(before);
    expect(last().primary).toBe(orgTheme('#991b1b', null).light.primary);
  });
});

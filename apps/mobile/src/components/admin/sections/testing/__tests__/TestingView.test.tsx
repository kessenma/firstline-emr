// The Testing section on the phone (admin parity M6e): the sets with owner, end and numbers,
// accounts behind a toggle, the warning, a test account seeing no sets, Remove opening the web's
// section, and "off" when the server answers like an address without a route.
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { TestAccountSetView } from '@firstline/shared/test-accounts';

jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../../../config', () => ({
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('@shopify/flash-list', () => {
  const { View } = require('react-native');
  return {
    FlashList: (props: { data: unknown[]; renderItem: (a: { item: unknown; index: number }) => unknown }) => (
      <View>
        {props.data.map((item, index) => (
          <View key={index}>{props.renderItem({ item, index }) as React.ReactNode}</View>
        ))}
      </View>
    ),
  };
});

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import { TestingView } from '../TestingView';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <TestingView />
      </ThemeProvider>
    </SafeAreaProvider>,
  );

const set: TestAccountSetView = {
  label: 'run-1',
  expiresAt: '2026-12-14T14:00:00.000Z',
  kept: false,
  expired: false,
  createdAt: '2026-12-14T11:00:00.000Z',
  createdBy: 'Amira Haddad',
  createdByKey: 'rig',
  mine: true,
  lastUsedAt: null,
  accounts: [
    {
      id: 'a1',
      email: 'run-1.clinician1@testaccount.invalid',
      firstName: 'Test',
      lastName: 'Clinician 1',
      kind: 'clinician',
      admin: false,
      state: 'approved',
      specialties: [],
      lastUsedAt: null,
    },
  ],
  patientCount: 2,
};
const status = {
  server: 'https://clinic.example.test',
  on: true as const,
  address: 'https://clinic.example.test',
  sets: { total: 1, mine: 1, kept: 0, expired: 0, stale: 0 },
  accounts: { total: 1, limit: 200, kept: 0, keptLimit: 20 },
  staleAfterDays: 14,
  oldestUnusedKept: null,
  warnings: [] as string[],
};

const fetchMock = jest.fn();
const json = (code: number, body: unknown) => ({
  ok: code >= 200 && code < 300,
  status: code,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('TestingView', () => {
  it('shows the notice, the counts and each set; accounts open on the toggle', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { sets: [set], status, viewerIsTestAccount: false }));
    const view = wrap();
    await waitFor(() => expect(view.getByText('run-1')).toBeTruthy());
    expect(view.getByText('Test accounts are switched on for this server. Do not keep real patient records here.')).toBeTruthy();
    expect(view.getByText(/1 set, 1 of 200 accounts\./)).toBeTruthy();
    expect(view.getByText('Ends 2026-12-14 14:00 UTC')).toBeTruthy();
    expect(view.getByText(/Made 2026-12-14 11:00 UTC by Amira Haddad \(key rig\) \(yours\)/)).toBeTruthy();
    expect(view.queryByText(/run-1\.clinician1@testaccount\.invalid/)).toBeNull();
    fireEvent.press(view.getByLabelText('Accounts of run-1'));
    expect(view.getByText('run-1.clinician1@testaccount.invalid: clinician. Last used: never.')).toBeTruthy();
    expect(view.getByText(/Passwords are never shown here\./)).toBeTruthy();
    expect(view.queryByText(/password:/i)).toBeNull();
  });

  it("Remove opens the web admin's Testing section", async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    openURL.mockClear();
    fetchMock.mockResolvedValueOnce(json(200, { sets: [set], status, viewerIsTestAccount: false }));
    const view = wrap();
    await waitFor(() => expect(view.getByTestId('testing-remove-on-web')).toBeTruthy());
    fireEvent.press(view.getByTestId('testing-remove-on-web'));
    expect(openURL).toHaveBeenCalledWith('https://clinic.example.test/admin?testing=open');
    openURL.mockRestore();
  });

  it('a warning is shown; a test account sees no sets', async () => {
    const warning = '3 patient records here were made by accounts that are neither test accounts nor the seed\'s.';
    fetchMock.mockResolvedValueOnce(json(200, { sets: [], status: { ...status, warnings: [warning] }, viewerIsTestAccount: true }));
    const view = wrap();
    await waitFor(() => expect(view.getByText(warning)).toBeTruthy());
    expect(view.getByText("You are signed in with a test account. A test account can't see or remove test accounts.")).toBeTruthy();
    expect(view.queryByTestId('testing-remove-on-web')).toBeNull();
  });

  it('no set yet', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { sets: [], status: { ...status, sets: { ...status.sets, total: 0 } }, viewerIsTestAccount: false }),
    );
    const view = wrap();
    await waitFor(() => expect(view.getByText(/No test accounts on this server\./)).toBeTruthy());
  });

  it('off: the server answers like an address without a route', async () => {
    fetchMock.mockResolvedValueOnce(json(404, '<html>not found</html>'));
    const view = wrap();
    await waitFor(() => expect(view.getByText('Test accounts are off')).toBeTruthy());
  });
});

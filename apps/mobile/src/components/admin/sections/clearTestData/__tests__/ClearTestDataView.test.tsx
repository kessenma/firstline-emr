// Clear Test Data on the phone (admin parity M6e): the Recent tab loads the newest patients,
// Delete asks first with the web's confirmation, Cancel sends nothing, Delete sends the route's
// DELETE and drops the patient, a refusal keeps it with the server's words, and a search by
// patient ID sends the web's address.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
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
import { ClearTestDataView } from '../ClearTestDataView';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <ClearTestDataView />
      </ThemeProvider>
    </SafeAreaProvider>,
  );

const P1 = {
  id: '0b6f2a52-5d1c-4c1e-9d43-6a4f1c2b7e11',
  firstName: 'Test',
  lastName: 'Patient',
  phone: { countryCode: '+961', phoneNumber: '70123456' },
  createdAt: '2026-12-14T09:05:00.000Z',
  status: 'Triage',
  type: 'regular',
};
const P2 = { ...P1, id: '7a1d3c44-1111-4222-8333-944455556666', firstName: 'Second', lastName: 'Case' };

const fetchMock = jest.fn();
const json = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});
const calls = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit).method} ${url as string}`);

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('ClearTestDataView', () => {
  it('shows the web warning and loads the ten newest patients as cards', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { patients: [P1, P2], count: 2 }));
    const view = wrap();
    expect(view.getByText(/Deleting a patient will permanently remove all associated data/)).toBeTruthy();
    await waitFor(() => expect(view.getByText('Test Patient')).toBeTruthy());
    expect(view.getByText('Second Case')).toBeTruthy();
    expect(view.getAllByText('Phone: +961 70123456')).toHaveLength(2);
    expect(view.getAllByText('Created: 14 Dec 2026, 09:05 UTC')).toHaveLength(2);
    expect(calls()).toEqual(['GET https://clinic.example.test/api/admin/patients/search?type=recent']);
  });

  it('says so when there is no patient', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { patients: [], count: 0 }));
    const view = wrap();
    await waitFor(() => expect(view.getByText('No recent patients found')).toBeTruthy());
  });

  it('Delete asks first; Cancel sends nothing and keeps the patient', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { patients: [P1], count: 1 }));
    const view = wrap();
    await waitFor(() => expect(view.getByText('Test Patient')).toBeTruthy());
    fireEvent.press(view.getByLabelText('Delete this test patient: Test Patient'));
    expect(view.getByText('Delete this test patient?')).toBeTruthy();
    expect(view.getByText(/Are you sure you want to delete Regular patient "Test Patient"\?/)).toBeTruthy();
    expect(view.getByText(/• Telegram thread \(if exists\)/)).toBeTruthy();
    fireEvent.press(view.getByText('Cancel'));
    await waitFor(() => expect(view.queryByText('Delete this test patient?')).toBeNull());
    expect(calls()).toHaveLength(1);
    expect(view.getByText('Test Patient')).toBeTruthy();
  });

  it('Delete, confirmed: sends the DELETE, drops the patient and says what went', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { patients: [P1, P2], count: 2 }))
      .mockResolvedValueOnce(json(200, { success: true, deletedPatientId: P1.id, deletedMediaCount: 2 }));
    const view = wrap();
    await waitFor(() => expect(view.getByText('Test Patient')).toBeTruthy());
    fireEvent.press(view.getByLabelText('Delete this test patient: Test Patient'));
    fireEvent.press(view.getByText('Delete patient'));
    await waitFor(() =>
      expect(view.getByTestId('clear-test-data-notice').props.children).toBe(
        'Patient "Test Patient" deleted successfully (2 media files deleted)',
      ),
    );
    expect(calls()[1]).toBe(`DELETE https://clinic.example.test/api/admin/patients/delete?id=${P1.id}`);
    expect(view.queryByText('Test Patient')).toBeNull();
    expect(view.getByText('Second Case')).toBeTruthy();
  });

  it("a refusal keeps the patient and shows the server's words", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { patients: [P1], count: 1 }))
      .mockResolvedValueOnce(json(404, { error: 'Patient not found' }));
    const view = wrap();
    await waitFor(() => expect(view.getByText('Test Patient')).toBeTruthy());
    fireEvent.press(view.getByLabelText('Delete this test patient: Test Patient'));
    fireEvent.press(view.getByText('Delete patient'));
    await waitFor(() => expect(view.getByText('Patient not found')).toBeTruthy());
    expect(view.getByText('Test Patient')).toBeTruthy();
  });

  it('searches by patient ID with the web address, and says how many it found', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { patients: [], count: 0 }))
      .mockResolvedValueOnce(json(200, { patients: [P2], count: 1 }));
    const view = wrap();
    await waitFor(() => expect(view.getByText('No recent patients found')).toBeTruthy());
    fireEvent.press(view.getByText('Patient ID'));
    expect(view.getByText('Search by Patient ID')).toBeTruthy();
    fireEvent.changeText(view.getByLabelText('Patient ID'), ` ${P2.id} `);
    fireEvent.press(view.getByTestId('clear-test-data-search'));
    await waitFor(() => expect(view.getByText('Search Results (1)')).toBeTruthy());
    expect(view.getByText('Found 1 patient(s)')).toBeTruthy();
    expect(calls()[1]).toBe(`GET https://clinic.example.test/api/admin/patients/search?type=id&query=${P2.id}`);
  });
});

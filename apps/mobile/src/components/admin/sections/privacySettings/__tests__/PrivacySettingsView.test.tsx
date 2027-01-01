// Privacy Settings on the phone (admin parity M6a): the same routes and bodies as the web's
// section, one change per save, the shared labels, locked on a demo, and a refusal that puts
// the old value back and says why.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BLOCK_SCREENSHOTS_TEXT, LEADS_DELETE_TEXT, PUSH_DETAIL_TEXT } from '@firstline/shared/org';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';

jest.mock('../../../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'admin-token' },
}));
jest.mock('../../../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example.test/api${endpoint}`,
}));
jest.mock('../../../../../services/sessionEvents', () => ({
  sessionEvents: { emitUnauthorized: jest.fn() },
}));
jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { refresh: jest.fn(() => Promise.resolve()) },
}));
// The switch animates with reanimated, which this jest setup can't load.
jest.mock('../../../../ui/ToggleSwitch', () => ({ ToggleSwitch: () => null }));

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import { orgProfileStore } from '../../../../../services/OrgProfileService';
import PrivacySettingsView from '../PrivacySettingsView';
import { settingsOf } from '../../../../../utils/admin/privacySettingsApi';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

const STORED = { pushDetailLevel: 'minimal', blockScreenshots: true, leadsDeletePatients: false };

const show = (demo = false) =>
  render(
    <ThemeProvider>
      <PrivacySettingsView demo={demo} />
    </ThemeProvider>,
  );

beforeEach(() => {
  fetchMock.mockReset();
  (orgProfileStore.refresh as jest.Mock).mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('settingsOf', () => {
  it('reads each field, and a missing or odd one as its default', () => {
    expect(settingsOf({ settings: { pushDetailLevel: 'full', blockScreenshots: false, leadsDeletePatients: true } }))
      .toEqual({ pushDetailLevel: 'full', blockScreenshots: false, leadsDeletePatients: true });
    expect(settingsOf({ settings: { pushDetailLevel: 'loud', blockScreenshots: 'yes' } })).toEqual(STORED);
    expect(settingsOf(null)).toEqual(STORED);
  });
});

describe('PrivacySettingsView', () => {
  it('loads the settings from the admin route and shows the shared labels', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { settings: STORED }));
    const view = show();
    await view.findByTestId('admin-privacy-settings');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/admin/GET/privacy-settings`);
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer admin-token');
    expect(view.getByLabelText(PUSH_DETAIL_TEXT.minimal.label).props.accessibilityState.checked).toBe(true);
    expect(view.getByLabelText(BLOCK_SCREENSHOTS_TEXT.label).props.accessibilityState.checked).toBe(true);
    expect(view.getByLabelText(LEADS_DELETE_TEXT.label).props.accessibilityState.checked).toBe(false);
  });

  it('saves one change, takes the stored answer and refreshes the phone profile', async () => {
    fetchMock
      .mockResolvedValueOnce(answer(200, { settings: STORED }))
      .mockResolvedValueOnce(answer(200, { settings: { ...STORED, pushDetailLevel: 'full' } }));
    const view = show();
    await view.findByTestId('admin-privacy-settings');
    fireEvent.press(view.getByLabelText(PUSH_DETAIL_TEXT.full.label));
    await view.findByText('Saved. The setting applies to everyone in your organization.');
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(`${BASE}/admin/POST/privacy-settings`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ pushDetailLevel: 'full' });
    expect(view.getByLabelText(PUSH_DETAIL_TEXT.full.label).props.accessibilityState.checked).toBe(true);
    // The example shows what a push at Full says: the patient's name and the message.
    expect(view.getByText('Testa Patientson')).toBeTruthy();
    expect(orgProfileStore.refresh).toHaveBeenCalled();
  });

  it('sends a switch as a boolean', async () => {
    fetchMock
      .mockResolvedValueOnce(answer(200, { settings: STORED }))
      .mockResolvedValueOnce(answer(200, { settings: { ...STORED, leadsDeletePatients: true } }));
    const view = show();
    await view.findByTestId('admin-privacy-settings');
    fireEvent.press(view.getByLabelText(LEADS_DELETE_TEXT.label));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ leadsDeletePatients: true });
  });

  it("puts the old value back on a refusal and says the server's words", async () => {
    fetchMock
      .mockResolvedValueOnce(answer(200, { settings: STORED }))
      .mockResolvedValueOnce(answer(403, { message: 'Only an admin can change this.' }));
    const view = show();
    await view.findByTestId('admin-privacy-settings');
    fireEvent.press(view.getByLabelText(BLOCK_SCREENSHOTS_TEXT.label));
    await view.findByText('Not changed: Only an admin can change this.');
    expect(view.getByLabelText(BLOCK_SCREENSHOTS_TEXT.label).props.accessibilityState.checked).toBe(true);
    expect(orgProfileStore.refresh).not.toHaveBeenCalled();
  });

  it('shows the settings locked on a demo and sends nothing', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { settings: STORED }));
    const view = show(true);
    await view.findByTestId('admin-privacy-settings');
    expect(view.getByText(`${DEMO_BLOCKED_MESSAGE}: the settings are shown, not changed.`)).toBeTruthy();
    fireEvent.press(view.getByLabelText(PUSH_DETAIL_TEXT.full.label));
    fireEvent.press(view.getByLabelText(BLOCK_SCREENSHOTS_TEXT.label));
    expect(view.getByLabelText(BLOCK_SCREENSHOTS_TEXT.label).props.accessibilityState.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says why when the settings cannot be loaded, and tries again', async () => {
    fetchMock
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(answer(200, { settings: STORED }));
    const view = show();
    await view.findByRole('alert');
    fireEvent.press(view.getByText('Try again'));
    await view.findByTestId('admin-privacy-settings');
  });
});

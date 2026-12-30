// Appearance on the phone (admin parity M6d): the section loads the profile, shows the preview
// in both modes, a preset swatch fills the hex field and Save sends it, a logo comes from Photos
// as a file, and Remove asks first. On a demo nothing can be changed.
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { installRecordingFormData, partsOf } from '../../../../../testing/recordingFormData';

jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'admin-token' } }));
jest.mock('../../../../../config', () => ({
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { refresh: jest.fn(() => Promise.resolve()) },
}));
jest.mock('../../../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));
// The switch animates with reanimated, which this jest setup can't load.
jest.mock('../../../../ui/ToggleSwitch', () => ({ ToggleSwitch: () => null }));
jest.mock('../../../../org/OrgLogo', () => {
  const { Text } = require('react-native');
  return { OrgLogo: (p: { uri?: string | null }) => <Text>{`logo:${p.uri ?? 'mark'}`}</Text> };
});
const mockLaunch = jest.fn();
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: (...a: unknown[]) => mockLaunch(...a) }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  types: { images: 'public.image' },
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import AppearanceView from '../AppearanceView';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
}

const PROFILE = {
  profile: {
    displayName: 'Amman Surgical',
    logoUrls: { '512': '/api/org/logo/512?v=h1', '192': '/a', '180': '/b', '64': '/c' },
    logoVariants: null,
    primaryColor: null,
    secondaryColor: null,
    brandPatientPages: false,
  },
  suggestedColors: ['#123456'],
};

const show = (demo = false) =>
  render(
    <ThemeProvider>
      <AppearanceView demo={demo} />
    </ThemeProvider>,
  );

let restoreFormData: () => void;
beforeEach(() => {
  fetchMock.mockReset();
  mockLaunch.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  restoreFormData = installRecordingFormData();
});
afterEach(() => {
  restoreFormData();
  jest.restoreAllMocks();
});

describe('AppearanceView', () => {
  it('shows both previews, the logo from the server and the logo colours', async () => {
    fetchMock.mockReturnValueOnce(answer(200, PROFILE));
    const view = show();
    await view.findByTestId('admin-appearance');
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/admin/GET/org-profile`);
    expect(view.getByTestId('appearance-preview-light')).toBeTruthy();
    expect(view.getByTestId('appearance-preview-dark')).toBeTruthy();
    expect(view.getAllByText('logo:https://clinic.example.test/api/org/logo/512?v=h1').length).toBeGreaterThan(0);
    expect(view.getByTestId('appearance-primary-logo-123456')).toBeTruthy();
    expect(view.getByText('Showing Firstline’s colors. Pick a color to see it above.')).toBeTruthy();
  });

  it('a preset swatch fills the field, and Save sends the web body', async () => {
    fetchMock.mockReturnValueOnce(answer(200, PROFILE));
    const view = show();
    await view.findByTestId('admin-appearance');
    fireEvent.press(view.getByTestId('appearance-primary-preset-277a78'));
    expect(view.getByTestId('appearance-primary-hex').props.value).toBe('#277a78');
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, { ...PROFILE, profile: { ...PROFILE.profile, primaryColor: '#277a78' } }));
    fireEvent.press(view.getByTestId('appearance-save'));
    await waitFor(() => expect(view.getByTestId('appearance-notice').props.children).toBe('Colors and patient page setting saved.'));
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/admin/POST/org-profile`);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      primaryColor: '#277a78',
      secondaryColor: null,
      brandPatientPages: false,
    });
  });

  it('uploads a logo picked in Photos as a file', async () => {
    fetchMock.mockReturnValueOnce(answer(200, PROFILE));
    const alert = jest.spyOn(Alert, 'alert');
    const view = show();
    await view.findByTestId('admin-appearance');
    fireEvent.press(view.getByTestId('logo-upload-wide'));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    expect(buttons.map(b => b.text)).toEqual(['Photos', 'Files', 'Cancel']);
    mockLaunch.mockResolvedValueOnce({
      assets: [{ uri: 'file:///tmp/wide.png', fileName: 'wide.png', type: 'image/png', fileSize: 2048 }],
    });
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true, notWide: true }))
      .mockReturnValueOnce(answer(200, { ...PROFILE, profile: { ...PROFILE.profile, logoVariants: { wide: '/w' } } }));
    buttons[0].onPress?.();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/admin/POST/org-logo?variant=wide`);
    expect(partsOf(fetchMock.mock.calls[1][1].body)).toEqual([
      { uri: 'file:///tmp/wide.png', name: 'wide.png', type: 'image/png', fieldName: 'file' },
    ]);
    await view.findByText('This image is less than twice as wide as it is tall, so it shows quite small in a header.');
  });

  it('asks before removing a logo', async () => {
    fetchMock.mockReturnValueOnce(answer(200, PROFILE));
    const view = show();
    await view.findByTestId('admin-appearance');
    fireEvent.press(view.getByTestId('logo-remove-square'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await view.findByText('Remove this logo?');
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, { ...PROFILE, profile: { ...PROFILE.profile, logoUrls: null } }));
    // The dialog's button (drawn after the slot's own Remove).
    const removes = view.getAllByText('Remove');
    fireEvent.press(removes[removes.length - 1]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1]).toEqual([
      `${BASE}/admin/POST/org-logo`,
      { method: 'DELETE', headers: { Authorization: 'Bearer admin-token' } },
    ]);
  });

  it('locks every change on a demo', async () => {
    fetchMock.mockReturnValueOnce(answer(200, PROFILE));
    const view = show(true);
    await view.findByTestId('admin-appearance');
    expect(view.getByText('Not available in the demo: the colors and logos are shown, not changed.')).toBeTruthy();
    expect(view.getByTestId('appearance-primary-hex').props.editable).toBe(false);
    fireEvent.press(view.getByTestId('appearance-primary-preset-277a78'));
    fireEvent.press(view.getByTestId('logo-upload-square'));
    expect(view.getByTestId('appearance-primary-hex').props.value).toBe('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

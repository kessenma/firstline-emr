// The "Connect to Telegram" screen: only the server makes link codes. Without a connection the
// screen shows no code, writes nothing on the phone and says that a connection is needed.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

let mockConnected = true;
jest.mock('../../../../hooks/powersync', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected }),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
}));
jest.mock('../../../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));
jest.mock('../../../../utils/storage', () => ({
  getStoredToken: async () => 'test-token',
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn() }));
jest.mock('react-native-qrcode-svg', () => () => null);

import { TelegramLinkCode, NEEDS_CONNECTION_MESSAGE } from '../TelegramLinkCode';

const fetchMock = jest.fn();

beforeEach(() => {
  mockConnected = true;
  fetchMock.mockReset();
  (global as { fetch: unknown }).fetch = fetchMock;
});

function renderScreen() {
  return render(<TelegramLinkCode patientId="patient-1" patientName="Test Patient" />);
}

describe('TelegramLinkCode', () => {
  it('offline: makes no code, sends nothing and says a connection is needed', () => {
    mockConnected = false;
    const screen = renderScreen();

    expect(screen.getByText(NEEDS_CONNECTION_MESSAGE)).toBeTruthy();
    fireEvent.press(screen.getByText('Generate Link Code'));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Copy Code')).toBeNull();
  });

  it('online: shows the code the server made', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ code: 'ABC234', expiresAt: '2099-01-01T00:00:00.000Z' }),
    });
    const screen = renderScreen();

    expect(screen.queryByText(NEEDS_CONNECTION_MESSAGE)).toBeNull();
    fireEvent.press(screen.getByText('Generate Link Code'));

    await waitFor(() => expect(screen.getByText('ABC234')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://emr.example.org/api/patient/patient-1/generate-telegram-link-code',
    );
  });

  it('a request that never reaches the server: no code, says a connection is needed', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const screen = renderScreen();

    fireEvent.press(screen.getByText('Generate Link Code'));

    await waitFor(() => expect(screen.getByText(NEEDS_CONNECTION_MESSAGE)).toBeTruthy());
    expect(screen.queryByText('Copy Code')).toBeNull();
    warn.mockRestore();
  });

  it('back online: the button is offered again and the sentence goes', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    const screen = renderScreen();
    fireEvent.press(screen.getByText('Generate Link Code'));
    await waitFor(() => expect(screen.getByText(NEEDS_CONNECTION_MESSAGE)).toBeTruthy());

    // The phone notices it is offline, then the connection comes back.
    mockConnected = false;
    screen.rerender(<TelegramLinkCode patientId="patient-1" patientName="Test Patient" />);
    mockConnected = true;
    screen.rerender(<TelegramLinkCode patientId="patient-1" patientName="Test Patient" />);

    expect(screen.queryByText(NEEDS_CONNECTION_MESSAGE)).toBeNull();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ code: 'XYZ789', expiresAt: '2099-01-01T00:00:00.000Z' }),
    });
    fireEvent.press(screen.getByText('Generate Link Code'));
    await waitFor(() => expect(screen.getByText('XYZ789')).toBeTruthy());
    warn.mockRestore();
  });
});

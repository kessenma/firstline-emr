// The phone admin's Staff Telegram Bot section: the sign-in approval switch saves as the web's
// does, and the organization name is shown read-only from Organization Profile (the web
// section's wording).
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockSave = jest.fn();
let mockVm: Record<string, unknown>;
jest.mock('../../../../../viewModels/admin/useStaffBotAdminViewModel', () => ({
  useStaffBotAdminViewModel: () => mockVm,
}));
let mockProfileName: string | null = 'Amman Orthopedic Clinic';
jest.mock('../../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { name: mockProfileName }, displayName: mockProfileName ?? 'Firstline' }),
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
jest.mock('../../../../ui/ToggleSwitch', () => {
  const { View } = require('react-native');
  return { ToggleSwitch: () => <View /> };
});
jest.mock('../InviteToAppCard', () => ({ InviteToAppCard: () => null }));

import { StaffBotAdminView } from '../StaffBotAdminView';

const overview = (signInApproval: boolean) => ({
  settings: {
    enabled: true,
    mode: 'bot_only',
    effectiveMode: 'bot_only',
    detailLevel: 'standard',
    quietHoursBehavior: 'drop',
    callsEnabled: false,
    deleteOnRead: false,
    signInApproval,
    orgDisplayName: 'Old bot name',
  },
  bot: {
    configured: true,
    online: true,
    username: 'clinic_staff_bot',
    tokenHint: null,
    heartbeatAt: null,
    lastError: null,
    lastErrorAt: null,
    apnsConfigured: false,
  },
  stats: { queued: 0, sent24h: 0, failed24h: 0, dropped24h: 0 },
  coverage: { total: 0, push: 0, telegram: 0, both: 0, neither: 0, people: [] },
});

beforeEach(() => {
  mockSave.mockReset();
  mockProfileName = 'Amman Orthopedic Clinic';
  mockVm = {
    overview: overview(false),
    log: [],
    logStatus: '',
    setLogStatus: jest.fn(),
    isLoading: false,
    isRefreshing: false,
    loadError: null,
    refresh: jest.fn(),
    save: mockSave,
    saving: false,
    act: jest.fn(),
    acting: false,
    selected: new Set(),
    setSelected: jest.fn(),
    toggle: jest.fn(),
    notice: null,
    clearNotice: jest.fn(),
  };
});

describe('StaffBotAdminView', () => {
  it('the sign-in approval switch saves signInApproval', async () => {
    const screen = render(<StaffBotAdminView />);
    const row = screen.getByRole('switch', { name: 'Let staff approve sign-ins in Telegram' });
    expect(row.props.accessibilityState).toMatchObject({ checked: false });
    await act(async () => {
      fireEvent.press(row);
    });
    expect(mockSave).toHaveBeenCalledWith({ signInApproval: true });
  });

  it('shows the name from Organization Profile, read-only, as the web does', () => {
    const screen = render(<StaffBotAdminView />);
    expect(screen.getByText('Amman Orthopedic Clinic')).toBeTruthy();
    expect(screen.getByText(/Change it in Organization Profile\./)).toBeTruthy();
    expect(screen.queryByPlaceholderText("Shown in the bot's messages")).toBeNull();
  });

  it("falls back to the bot's stored name when the profile has none", () => {
    mockProfileName = null;
    const screen = render(<StaffBotAdminView />);
    expect(screen.getByText('Old bot name')).toBeTruthy();
  });
});

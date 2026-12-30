// The notice sheets added for notification taps (D5): account, web-only, admins-only, and the
// mission sheet's not-on-this-phone state. Theme colours only; every button opens its target.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.setTimeout(30_000);

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../BottomSheet', () => {
  const { Text, View } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children }: { visible: boolean; title?: string; children: React.ReactNode }) =>
      visible ? (
        <View testID={`sheet-${title ?? 'untitled'}`}>
          <Text>{title}</Text>
          {children}
        </View>
      ) : null,
  };
});
jest.mock('../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.org' }));
const mockMissions: { missions: { id: string; name: string }[]; loading: boolean } = { missions: [], loading: false };
jest.mock('../../../hooks/useMissions', () => ({ useMissions: () => mockMissions }));
jest.mock('../../../screens/user-profile/components/MissionInfoSheet', () => ({
  MissionInfoSheet: ({ visible, mission }: { visible: boolean; mission: { name: string } | null }) => {
    const { Text } = require('react-native');
    return visible && mission ? <Text>{`mission sheet: ${mission.name}`}</Text> : null;
  },
}));

import { Linking } from 'react-native';
import { AccountNoticeSheet } from '../AccountNoticeSheet';
import { WebOnlyNoticeSheet, WEB_ONLY_PAGE_WHY } from '../WebOnlyNoticeSheet';
import { AdminOnlyNoticeSheet, ADMIN_ONLY_NOTE } from '../AdminOnlyNoticeSheet';
import { MissionUpdateSheet, MISSION_NOT_ON_PHONE_NOTE } from '../MissionUpdateSheet';
import { ADMIN_WEB_ONLY_PARTS } from '@firstline/shared/admin';

describe('AccountNoticeSheet', () => {
  it('shows the message and opens Profile', async () => {
    const onOpen = jest.fn();
    const full = { screen: 'Profile', params: {} } as const;
    const view = render(<AccountNoticeSheet visible onClose={jest.fn()} message="Telegram connected" full={full} onOpen={onOpen} />);
    expect(view.getByText('Telegram connected')).toBeTruthy();
    await act(async () => fireEvent.press(view.getByText('Open your profile')));
    expect(onOpen).toHaveBeenCalledWith(full);
  });

  it('asks for two-factor setup when the notice does', async () => {
    const onOpen = jest.fn();
    const full = { screen: 'Profile', params: { open: 'twoFactor' } } as const;
    const view = render(<AccountNoticeSheet visible onClose={jest.fn()} message="Set it up again" full={full} onOpen={onOpen} />);
    expect(view.getByText('Two-factor sign-in')).toBeTruthy();
    await act(async () => fireEvent.press(view.getByText('Set up two-factor sign-in')));
    expect(onOpen).toHaveBeenCalledWith(full);
  });
});

describe('WebOnlyNoticeSheet', () => {
  it('a shared web-only part says its own line and opens its page on the server', async () => {
    const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const view = render(
      <WebOnlyNoticeSheet
        visible
        onClose={jest.fn()}
        message="You lead anesthesia for Gaza 2026"
        title="Anesthesia settings"
        part="missions-management/anesthesia-settings"
        full={{ web: '/anesthesia-settings/m-1' }}
        onOpen={jest.fn()}
      />,
    );
    expect(view.getByText(ADMIN_WEB_ONLY_PARTS['missions-management/anesthesia-settings'].why)).toBeTruthy();
    await act(async () => fireEvent.press(view.getByTestId('notice-web-open')));
    expect(spy).toHaveBeenCalledWith('https://clinic.example.org/anesthesia-settings/m-1');
    spy.mockRestore();
  });

  it('any other page opens through the router (server-link check)', async () => {
    const onOpen = jest.fn();
    const view = render(
      <WebOnlyNoticeSheet visible onClose={jest.fn()} message="See this" full={{ web: 'https://example.org/x' }} onOpen={onOpen} />,
    );
    expect(view.getByText(WEB_ONLY_PAGE_WHY)).toBeTruthy();
    expect(view.getByText('This page')).toBeTruthy();
    await act(async () => fireEvent.press(view.getByTestId('notice-web-open')));
    expect(onOpen).toHaveBeenCalledWith({ web: 'https://example.org/x' });
  });
});

describe('AdminOnlyNoticeSheet', () => {
  it('says only admins can open it, with no button', () => {
    const view = render(<AdminOnlyNoticeSheet visible onClose={jest.fn()} message="New sign-up: Nadia" />);
    expect(view.getByText(ADMIN_ONLY_NOTE)).toBeTruthy();
    expect(view.queryByRole('button')).toBeNull();
  });
});

describe('MissionUpdateSheet', () => {
  const full = { screen: 'Profile', params: { open: 'missions' } } as const;

  it('a mission on the phone opens its sheet', () => {
    mockMissions.missions = [{ id: 'm-1', name: 'Gaza 2026' }];
    const view = render(
      <MissionUpdateSheet visible missionId="m-1" missionName={null} message="updated" onClose={jest.fn()} full={full} onOpen={jest.fn()} />,
    );
    expect(view.getByText('mission sheet: Gaza 2026')).toBeTruthy();
    expect(view.queryByText(MISSION_NOT_ON_PHONE_NOTE)).toBeNull();
  });

  it('a mission not on the phone shows the message and a button to my missions', async () => {
    mockMissions.missions = [];
    const onOpen = jest.fn();
    const view = render(
      <MissionUpdateSheet
        visible
        missionId="gone"
        missionName="Gaza 2025"
        message='Mission "Gaza 2025" updated'
        onClose={jest.fn()}
        full={full}
        onOpen={onOpen}
      />,
    );
    expect(view.getByText('Mission "Gaza 2025" updated')).toBeTruthy();
    expect(view.getByText(MISSION_NOT_ON_PHONE_NOTE)).toBeTruthy();
    await act(async () => fireEvent.press(view.getByText('Open my missions')));
    expect(onOpen).toHaveBeenCalledWith(full);
  });

  it('shows nothing while the missions are still loading', () => {
    mockMissions.missions = [];
    mockMissions.loading = true;
    const view = render(
      <MissionUpdateSheet visible missionId="m-1" missionName={null} message="x" onClose={jest.fn()} full={full} onOpen={jest.fn()} />,
    );
    expect(view.queryByText(MISSION_NOT_ON_PHONE_NOTE)).toBeNull();
    mockMissions.loading = false;
  });
});

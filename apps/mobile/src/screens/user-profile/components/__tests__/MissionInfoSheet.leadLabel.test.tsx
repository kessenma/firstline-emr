// The mission sheet's Team Members on the phone with a lead's label (MissionInfoSheet.tsx).
// Held here:
// - a lead carries the label after the name, in a row that wraps; "(you)" stays with the name;
// - a planner and an unmarked member carry none; a marker of another mission gives none here;
// - the labels are read from the phone's own marker rows: the one request made is the
//   members list the sheet already asked for;
// - closed, the sheet reads no marker rows;
// - at the standard text sizes a member's row is as it was; from the first accessibility size
//   on the row wraps and the Message button no longer shares the name's line.
// The words come from the shared labels file. Made-up people only.
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import { CLINICIAN } from '@firstline/shared/user';
import { MISSION_MARKERS_SQL } from '../../../../utils/myCases/leadMarkers';

const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => ({
  data:
    options?.enabled === false
      ? undefined
      : /FROM mission_roles/.test(sql)
        ? [
            { mission_id: 'mission-a', scope_key: 'mission-a', user_id: 'sara', role: 'anesthesia_lead' },
            { mission_id: 'mission-a', scope_key: 'mission-a', user_id: 'me', role: 'surgical_lead' },
            { mission_id: 'mission-a', scope_key: 'mission-a', user_id: 'lina', role: 'planner' },
            { mission_id: 'mission-b', scope_key: 'mission-b', user_id: 'omar', role: 'anesthesia_lead' },
          ]
        : [],
  error: null,
}));
jest.mock('../../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
  useSyncStatus: () => ({ isConnected: true }),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../../../components/BottomSheet', () => {
  const { View: V } = require('react-native');
  return { BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? <V>{children}</V> : null) };
});
jest.mock('../../../../components/ui/CopyButton', () => ({ CopyButton: () => null }));
jest.mock('../../../../hooks/useMissionAttachments', () => ({ useMissionAttachments: () => ({ attachments: [], loading: false }) }));
jest.mock('../../../../hooks/useMissionMedia', () => ({ useMissionMedia: () => ({ viewAttachment: jest.fn(), loadingFile: null }) }));
jest.mock('../../../../services/MediaService', () => ({ getSignedUrl: jest.fn() }));
jest.mock('../../../../utils/missionFiles', () => ({ openMissionFile: jest.fn() }));
jest.mock('../../../../utils/storage', () => ({ getStoredToken: async () => 'made-up' }));
jest.mock('../../../../config', () => ({ getApiUrl: (p: string) => `http://server.invalid/api${p}` }));
jest.mock('../../../../utils/serverLinks', () => ({ openServerLink: jest.fn(async () => true) }));

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: mockFontScale }),
}));

import { MissionInfoSheet } from '../MissionInfoSheet';

const ANES = MISSION_ROLE_LABELS.anesthesia_lead.label;
const SURG = MISSION_ROLE_LABELS.surgical_lead.label;
const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const member = (id: string, firstName: string, lastName: string) => ({
  id,
  firstName,
  lastName,
  email: `${id}@example.invalid`,
  accountType: CLINICIAN,
  doctorSpecialty: [],
});
const MEMBERS = [member('sara', 'Sara', 'Example'), member('me', 'Mona', 'Self'), member('lina', 'Lina', 'Madeup'), member('omar', 'Omar', 'Sample')];
const MISSION: import('../../../../hooks/useMissions').MissionOption = {
  id: 'mission-a',
  name: 'Made-up mission',
  status: 'active',
  country: 'Nowhere',
  city: null,
  hospitals: [],
  description: null,
  startDate: null,
  endDate: null,
  urls: [],
  isActiveIntake: false,
  defaultIntakeHospital: null,
};

const mockFetch = jest.fn(async (_url: string) => ({ ok: true, status: 200, json: async () => ({ members: MEMBERS }) }));

beforeEach(() => {
  mockFontScale = 1;
  mockQuery.mockClear();
  mockFetch.mockClear();
  (globalThis as { fetch?: unknown }).fetch = mockFetch;
});

describe('the mission sheet’s Team Members', () => {
  it('shows a lead’s label after the name, in a row that wraps, and keeps "(you)" with the name', async () => {
    const view = render(<MissionInfoSheet visible onClose={jest.fn()} mission={MISSION} />);
    await waitFor(() => expect(view.getByTestId('mission-member-lead-sara')).toBeTruthy(), { timeout: 10_000 });
    expect(view.getByTestId('mission-member-lead-sara').props.children).toBe(ANES);
    expect(view.getByTestId('mission-member-lead-me').props.children).toBe(SURG);
    let row = view.getByTestId('mission-member-lead-me').parent;
    while (row && !(row.props.style && flat(row.props.style).flexWrap)) row = row.parent;
    expect(flat(row?.props.style).flexDirection).toBe('row');
    const said = row!.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
    expect(said).toEqual(['Mona Self (you)', SURG]);
  });

  it('a planner, an unmarked member and a lead of another mission carry no label here', async () => {
    const view = render(<MissionInfoSheet visible onClose={jest.fn()} mission={MISSION} />);
    await waitFor(() => expect(view.getByTestId('mission-member-lead-sara')).toBeTruthy(), { timeout: 10_000 });
    expect(view.queryByTestId('mission-member-lead-lina')).toBeNull();
    expect(view.queryByTestId('mission-member-lead-omar')).toBeNull();
    expect(view.root.findAll((n) => n.props.testID?.startsWith?.('mission-member-lead-') && typeof n.type === 'string')).toHaveLength(2);
  });

  it('reads the labels from the phone’s marker rows: the only request is the members list', async () => {
    const view = render(<MissionInfoSheet visible onClose={jest.fn()} mission={MISSION} />);
    await waitFor(() => expect(view.getByTestId('mission-member-lead-sara')).toBeTruthy(), { timeout: 10_000 });
    expect(mockQuery.mock.calls.some(([sql, , options]) => sql === MISSION_MARKERS_SQL && options?.enabled === true)).toBe(true);
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual(['http://server.invalid/api/missions/mission-a/members']);
  });

  it('a member’s row: one line with the button at the standard sizes, wrapping from the first accessibility size on', async () => {
    const rowAt = async (scale: number) => {
      mockFontScale = scale;
      const view = render(<MissionInfoSheet visible onClose={jest.fn()} mission={MISSION} />);
      await waitFor(() => expect(view.getByTestId('mission-member-sara')).toBeTruthy(), { timeout: 10_000 });
      const row = view.getByTestId('mission-member-sara');
      const info = row.findAll((n) => typeof n.type === 'string' && flat(n.props.style).flex === 1)[0];
      const button = view.getAllByText('Message')[0].parent;
      let box = button;
      while (box && flat(box.props.style).minWidth === undefined) box = box.parent;
      const out = { row: flat(row.props.style), info: flat(info.props.style), button: flat(box?.props.style) };
      view.unmount();
      return out;
    };
    for (const scale of [1, 1.35]) {
      const at = await rowAt(scale);
      expect(at.row.flexWrap).toBeUndefined();
      expect(at.info.flexBasis).toBeUndefined();
      expect(at.button.height).toBe(34);
    }
    for (const scale of [1.79, 3.1]) {
      const at = await rowAt(scale);
      expect(at.row.flexWrap).toBe('wrap');
      expect(at.info.flexBasis).toBe('70%');
      expect(at.button.height).toBeUndefined();
      expect(at.button.minHeight).toBe(34);
    }
  });

  it('closed, it reads no marker rows', () => {
    render(<MissionInfoSheet visible={false} onClose={jest.fn()} mission={MISSION} />);
    const markerReads = mockQuery.mock.calls.filter(([sql]) => sql === MISSION_MARKERS_SQL);
    expect(markerReads.length).toBeGreaterThan(0);
    for (const [, , options] of markerReads) expect(options?.enabled).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

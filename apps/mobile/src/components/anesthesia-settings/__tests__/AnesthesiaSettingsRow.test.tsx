// The ways in to the phone's Anesthesia settings screen (AnesthesiaSettingsRow.tsx): who is
// shown the Theatre list's row, and where each row leads. A row is a door: the screen behind
// it asks the server what the person may do (MissionAnesthesiaSettingsScreen.test.tsx).
// Made-up people.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ANESTHESIA_LEAD_MARKER, SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { LEAD_ROLES } from '@firstline/shared/my-cases';
import { CLINICIAN } from '@firstline/shared/user';

const M = 'a7c43f81-496d-5c26-ae53-97faf1ac3d5d';
const OTHER = 'b1d9a3c2-1f0e-4c1a-9b7e-2a4d6f8c0e11';
const OTHER_LEAD = LEAD_ROLES.find((role) => role !== ANESTHESIA_LEAD_MARKER)!;

let mockMarkerRows: Record<string, unknown>[];
const mockQuery = jest.fn((_sql: string, _params?: unknown[], options?: { enabled?: boolean }) =>
  options?.enabled === false ? { data: undefined, error: null } : { data: mockMarkerRows, error: null },
);
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
let mockProfile: { betaFeatures: string[] } | null;
jest.mock('../../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ profile: mockProfile, displayName: 'Made-up clinic' }) }));
let mockUser: { id: string; isAdmin: boolean; accountType: string } | null;
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ dispatch: mockDispatch }),
  CommonActions: { navigate: (action: unknown) => ({ type: 'NAVIGATE', payload: action }) },
}));

import { AdminMissionSettingsRow, SETTINGS_SCREEN, TheatreListSettingsRow } from '../AnesthesiaSettingsRow';

const marker = (userId: string, role: string, missionId = M) => ({ mission_id: missionId, scope_key: missionId, user_id: userId, role });
const person = (id: string, isAdmin = false) => ({ id, isAdmin, accountType: CLINICIAN });
const ROW = 'theatre-anesthesia-settings';

beforeEach(() => {
  mockProfile = { betaFeatures: [require('@firstline/shared/beta-features').ANESTHESIA_RECORD_FEATURE] };
  mockMarkerRows = [marker('u-lead', ANESTHESIA_LEAD_MARKER), marker('u-surgeon', OTHER_LEAD), marker('u-planner', 'planner'), marker('u-elsewhere', ANESTHESIA_LEAD_MARKER, OTHER)];
  mockUser = person('u-lead');
  mockQuery.mockClear();
  mockDispatch.mockClear();
});

describe("the Theatre list's row", () => {
  it("is there for the mission's lead, named as the page is named", () => {
    const view = render(<TheatreListSettingsRow missionId={M} />);
    expect(view.getByTestId(ROW)).toBeTruthy();
    expect(view.getByText(SETTINGS_PAGE_TITLE)).toBeTruthy();
  });

  it('is there for an admin who holds no marker', () => {
    mockUser = person('u-admin', true);
    expect(render(<TheatreListSettingsRow missionId={M} />).getByTestId(ROW)).toBeTruthy();
  });

  it.each([
    ['a plain member', 'u-nurse'],
    ['another lead of the mission', 'u-surgeon'],
    ['a planner', 'u-planner'],
    ['the lead of another mission', 'u-elsewhere'],
  ])('is absent for %s', (_who, id) => {
    mockUser = person(id);
    const view = render(<TheatreListSettingsRow missionId={M} />);
    expect(view.queryByTestId(ROW)).toBeNull();
    expect(view.toJSON()).toBeNull();
  });

  it('is absent, and reads nothing, with the record switched off: for the lead and for an admin', () => {
    mockProfile = { betaFeatures: [] };
    for (const who of [person('u-lead'), person('u-admin', true)]) {
      mockUser = who;
      expect(render(<TheatreListSettingsRow missionId={M} />).toJSON()).toBeNull();
    }
    // The marker rows are asked for with the query switched off: no query runs.
    expect(mockQuery.mock.calls.every((call) => call[2]?.enabled === false)).toBe(true);
  });

  it('opens the settings screen of this mission', () => {
    const view = render(<TheatreListSettingsRow missionId={M} />);
    fireEvent.press(view.getByTestId(ROW));
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: SETTINGS_SCREEN, params: { missionId: M } } });
  });

  it('on an organization that keeps no missions, opens the organization\'s own page for an admin', () => {
    mockUser = person('u-admin', true);
    const view = render(<TheatreListSettingsRow missionId={null} />);
    fireEvent.press(view.getByTestId(ROW));
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: SETTINGS_SCREEN, params: { missionId: null } } });
  });
});

describe("the mission's row in the admin dashboard", () => {
  it('closes the form first, then opens the settings screen on the other tab, with the way back to Admin', () => {
    const order: string[] = [];
    mockDispatch.mockImplementation(() => order.push('open'));
    const view = render(<AdminMissionSettingsRow missionId={M} line="A made-up line." beforeOpen={() => order.push('close')} />);
    expect(view.getByText(SETTINGS_PAGE_TITLE)).toBeTruthy();
    expect(view.getByText('A made-up line.')).toBeTruthy();
    fireEvent.press(view.getByTestId('mission-anesthesia-settings-row'));
    expect(order).toEqual(['close', 'open']);
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'NAVIGATE',
      payload: { name: 'Dashboard', params: { screen: SETTINGS_SCREEN, params: { missionId: M, returnTo: 'Admin' }, initial: false } },
    });
  });

  it('draws nothing with the record switched off', () => {
    mockProfile = { betaFeatures: [] };
    expect(render(<AdminMissionSettingsRow missionId={M} />).toJSON()).toBeNull();
  });
});

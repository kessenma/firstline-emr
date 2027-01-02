// The ways in to a mission's drugs sheet on the phone (DrugsRow.tsx, SettingsDrugsLink.tsx;
// drugs-on-a-mission, phase DR3): a row on the Theatre list for everyone who sees the list,
// and a button on the mission's Anesthesia settings screen. A way in is a door.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

let mockRecordOn = true;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({
    profile: { betaFeatures: mockRecordOn ? [require('@firstline/shared/beta-features').ANESTHESIA_RECORD_FEATURE] : [] },
    displayName: 'Made-up clinic',
  }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ dispatch: mockDispatch }),
  CommonActions: { navigate: (action: unknown) => ({ type: 'NAVIGATE', payload: action }) },
}));

import { DRUGS_SCREEN, TheatreListDrugsRow } from '../DrugsRow';
import { SettingsDrugsLink } from '../SettingsDrugsLink';

const M = 'made-up-mission';

beforeEach(() => {
  mockRecordOn = true;
  mockDispatch.mockClear();
});

describe("the Theatre list's row", () => {
  it('is there for everyone who sees the list, named as the sheet is named, and opens that mission\'s sheet', () => {
    const view = render(<TheatreListDrugsRow missionId={M} />);
    expect(view.getByText('Drugs on this mission')).toBeTruthy();
    fireEvent.press(view.getByTestId('theatre-drugs-sheet'));
    expect(DRUGS_SCREEN).toBe('MissionDrugs');
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'MissionDrugs', params: { missionId: M } } });
  });

  it('opens the organization\'s own sheet where there are no missions', () => {
    const view = render(<TheatreListDrugsRow missionId={null} />);
    fireEvent.press(view.getByTestId('theatre-drugs-sheet'));
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'MissionDrugs', params: { missionId: null } } });
  });

  it('is absent with the record switched off', () => {
    mockRecordOn = false;
    expect(render(<TheatreListDrugsRow missionId={M} />).toJSON()).toBeNull();
  });
});

describe("the settings screen's button", () => {
  it('says what the web page\'s link says, and takes the way the screen hands it', () => {
    const open = jest.fn();
    const view = render(<SettingsDrugsLink onOpen={open} />);
    fireEvent.press(view.getByText('Open the drugs sheet'));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('is absent with the record switched off', () => {
    mockRecordOn = false;
    expect(render(<SettingsDrugsLink onOpen={jest.fn()} />).toJSON()).toBeNull();
  });
});

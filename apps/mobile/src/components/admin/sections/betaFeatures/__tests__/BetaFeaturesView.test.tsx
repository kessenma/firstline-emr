// The phone admin's Beta features section: the list with its switch, the small Beta badge beside
// each feature's name, who switched it last, and the limit-table choice under the anesthesia record.
import React from 'react';
import { act, render, fireEvent, within } from '@testing-library/react-native';
import { NO_LIMIT_CHOICE } from '../../../../../utils/anesthesia/limitChoice';

const mockSetEnabled = jest.fn(async () => {});
let mockVm: Record<string, unknown>;
jest.mock('../../../../../viewModels/admin/useBetaFeaturesViewModel', () => ({
  useBetaFeaturesViewModel: () => mockVm,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
// The animated switch needs the native animation module; a plain pressable stands in for it.
jest.mock('../../../../ui/ToggleSwitch', () => {
  const { Pressable } = require('react-native');
  return {
    ToggleSwitch: (props: { value: boolean; onValueChange: (v: boolean) => void }) => (
      <Pressable testID="toggle" onPress={() => props.onValueChange(!props.value)} />
    ),
  };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
// The rows to the web admin read the server's address (admin parity M5b).
jest.mock('../../../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.test' }));
// The table screen has its own tests; here it only records what the section hands it.
const mockLimitsProps = jest.fn();
jest.mock('../../../../patient-chart/anesthesia/LimitsView', () => ({
  LimitsView: (props: Record<string, unknown>) => {
    mockLimitsProps(props);
    return null;
  },
}));

import BetaFeaturesView from '../BetaFeaturesView';

const KEY = 'anesthesia_record';
/** The test id of one part of the feature's card. */
const part = (name: string) => ['admin-beta-feature', KEY, name].join('-');

const feature = (enabled: boolean) => ({
  key: 'anesthesia_record',
  title: 'Anesthesia record',
  description: 'Keep the anesthesia record of an operation.',
  enabled,
  changedAt: enabled ? '2026-03-03T14:05:00.000Z' : null,
  changedById: enabled ? 'user-1' : null,
  changedByName: enabled ? 'Amira Haddad' : null,
});

const vm = (enabled: boolean, over: Record<string, unknown> = {}) => ({
  loading: false,
  loadError: null,
  features: [feature(enabled)],
  changingKey: null,
  notice: null,
  reload: jest.fn(),
  setEnabled: mockSetEnabled,
  limitChoice: NO_LIMIT_CHOICE,
  limitTable: null,
  savingLimit: false,
  limitError: null,
  saveLimit: jest.fn(),
  clearLimitError: jest.fn(),
  settingsLoading: false,
  settingsError: null,
  reloadSettings: jest.fn(),
  clearance: { rule: 'triage', applied: true },
  savingClearance: false,
  setClearance: jest.fn(),
  leadsMayChange: false,
  savingLeads: false,
  setLeadsSwitch: jest.fn(),
  settingsNotice: null,
  ...over,
});

beforeEach(() => {
  mockSetEnabled.mockClear();
});

describe('phone admin: Beta features', () => {
  it('shows the feature with its small In review badge beside its name, its state and who switched it', () => {
    mockVm = vm(true);
    const { getByText, getByTestId } = render(<BetaFeaturesView />);
    expect(getByText('Anesthesia record')).toBeTruthy();
    expect(getByTestId(part('badge')).props.children).toBe('In review');
    expect(getByText('On')).toBeTruthy();
    expect(getByText(/^Switched on by Amira Haddad on 3 Mar 2026, /)).toBeTruthy();
    // On, with no table chosen: the check is off and the admin can choose one.
    expect(getByText('Limit check off. An admin chooses the table.')).toBeTruthy();
    expect(getByText('Choose a table')).toBeTruthy();
  });

  it('the switch says what it is and what state it is in, and switches the feature', () => {
    mockVm = vm(true);
    const { getByTestId } = render(<BetaFeaturesView />);
    const sw = getByTestId(part('switch'));
    expect(sw.props.accessibilityRole).toBe('switch');
    expect(sw.props.accessibilityLabel).toBe('Anesthesia record');
    expect(sw.props.accessibilityState).toEqual({ checked: true, disabled: false });
    fireEvent.press(within(sw).getByTestId('toggle'));
    expect(mockSetEnabled).toHaveBeenCalledWith('anesthesia_record', false);
  });

  it('off: never switched on, and the table choice waits for the feature', () => {
    mockVm = vm(false);
    const { getByText, queryByText, getByTestId } = render(<BetaFeaturesView />);
    expect(getByText('Off')).toBeTruthy();
    expect(getByText('Never switched on.')).toBeTruthy();
    expect(getByTestId(part('badge'))).toBeTruthy();
    expect(queryByText('Choose a table')).toBeNull();
    expect(getByText('Switch the anesthesia record on to choose the table its limit check uses.')).toBeTruthy();
  });

  it('a list that cannot be read says so and offers another try', () => {
    mockVm = vm(false, { loadError: 'Only an admin can change this.', features: [] });
    const { getByText } = render(<BetaFeaturesView />);
    expect(getByText('Only an admin can change this.')).toBeTruthy();
    expect(getByText('Try again')).toBeTruthy();
  });

  it('on a demo: the feature shows as on, its switch is locked and says why, and nothing is switched', () => {
    mockVm = vm(true);
    const { getByText, getByTestId, queryByTestId, queryByText } = render(<BetaFeaturesView demo />);
    expect(getByText('Anesthesia record')).toBeTruthy();
    expect(getByText('On')).toBeTruthy();
    expect(getByTestId(part('demo-line')).props.children).toBe('Always on in the demo.');
    // Who switched it last is the seed's doing on a demo: not shown.
    expect(queryByTestId(part('changed'))).toBeNull();
    // The sentences about switching are left out.
    expect(getByTestId('admin-beta-features-intro').props.children).toBe('Built, and still being tried.');
    expect(queryByText(/Each one is off until an admin switches it on/)).toBeNull();
    // Locked for a tap and for a screen reader's tap.
    const sw = getByTestId(part('switch'));
    expect(sw.props.accessibilityState).toEqual({ checked: true, disabled: true });
    fireEvent.press(within(sw).getByTestId('toggle'));
    act(() => sw.props.onAccessibilityTap());
    expect(mockSetEnabled).not.toHaveBeenCalled();
  });

  it('off a demo nothing of the demo line shows', () => {
    mockVm = vm(true);
    const { queryByTestId, queryByText } = render(<BetaFeaturesView />);
    expect(queryByTestId(part('demo-line'))).toBeNull();
    expect(queryByText('Always on in the demo.')).toBeNull();
  });

  it('opening the table screen saves nothing; it gets the choice in use, so an untouched draft cannot be saved', async () => {
    const saveLimit = jest.fn(async () => true);
    const inUse = { tableId: 'statpearls' as const, ownRows: [] };
    mockVm = vm(true, { saveLimit, limitChoice: { settings: inUse, pickedByName: 'Amira Haddad', pickedAt: '2026-03-03T14:05:00.000Z' } });
    mockLimitsProps.mockClear();
    const { getByTestId } = render(<BetaFeaturesView />);
    fireEvent.press(getByTestId('admin-beta-choose-limit-table'));
    const props = mockLimitsProps.mock.calls[mockLimitsProps.mock.calls.length - 1][0];
    expect(props.settings).toEqual(inUse);
    expect(props.inUse).toEqual(inUse);
    expect(saveLimit).not.toHaveBeenCalled();
    // A choice changes the draft only; the save runs when the table screen asks for it.
    act(() => props.onChange({ tableId: 'load_calc', ownRows: [] }));
    expect(saveLimit).not.toHaveBeenCalled();
    const after = mockLimitsProps.mock.calls[mockLimitsProps.mock.calls.length - 1][0];
    expect(after.settings).toEqual({ tableId: 'load_calc', ownRows: [] });
    expect(after.inUse).toEqual(inUse);
    await act(async () => {
      after.onSave();
    });
    expect(saveLimit).toHaveBeenCalledWith({ tableId: 'load_calc', ownRows: [] });
  });
});

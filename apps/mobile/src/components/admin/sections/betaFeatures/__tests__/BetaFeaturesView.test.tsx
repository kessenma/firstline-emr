// The phone admin's Beta features section: the list with its switch, the small Beta badge beside
// each feature's name, who switched it last, and the limit-table choice under the anesthesia record.
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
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
jest.mock('../../../../patient-chart/anesthesia/LimitsView', () => ({ LimitsView: () => null }));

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
  ...over,
});

beforeEach(() => {
  mockSetEnabled.mockClear();
});

describe('phone admin: Beta features', () => {
  it('shows the feature with a small Beta badge beside its name, its state and who switched it', () => {
    mockVm = vm(true);
    const { getByText, getByTestId } = render(<BetaFeaturesView />);
    expect(getByText('Anesthesia record')).toBeTruthy();
    expect(getByTestId(part('badge')).props.children).toBe('Beta');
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
    fireEvent.press(getByTestId('toggle'));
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
});

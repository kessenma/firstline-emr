// The phone admin's Modules section: the preset with what each choice changes, the switch rows
// with who switched them, the anesthesia record's row without a switch, and the demo's lock.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

const mockSetEnabled = jest.fn(async () => {});
const mockApplyPreset = jest.fn(async () => {});
let mockVm: Record<string, unknown>;
jest.mock('../../../../../viewModels/admin/useModulesViewModel', () => ({
  useModulesViewModel: () => mockVm,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
jest.mock('../../../../ui/ToggleSwitch', () => {
  const { Pressable } = require('react-native');
  return {
    ToggleSwitch: (props: { value: boolean; onValueChange: (v: boolean) => void }) => (
      <Pressable testID="toggle" onPress={() => props.onValueChange(!props.value)} />
    ),
  };
});

import ModulesView from '../ModulesView';

const surgery = (enabled: boolean) => ({
  key: 'surgery',
  title: 'Surgery and theatre',
  description: 'My cases, the Theatre list.',
  beta: false,
  requires: [],
  defaultOn: true,
  enabled,
  on: enabled,
  changedAt: enabled ? null : '2027-01-03T14:05:00.000Z',
  changedById: enabled ? null : 'u',
  changedByName: enabled ? null : 'Amira Haddad',
});
const anesthesia = {
  key: 'anesthesia_record',
  title: 'Anesthesia record',
  description: 'Keep the anesthesia record.',
  beta: true,
  requires: ['surgery'],
  defaultOn: false,
  enabled: true,
  on: false,
  changedAt: null,
  changedById: null,
  changedByName: null,
};
const data = (surgeryOn: boolean, preset: string | null) => ({
  modules: [surgery(surgeryOn), anesthesia],
  preset,
  workStyle: surgeryOn ? 'missions' : 'programs',
  missionWord: surgeryOn ? 'mission' : 'program',
  specialtyFields: [
    { key: 'orthopedics', name: 'Orthopedics', inUse: surgeryOn },
    { key: 'mental_health', name: 'Mental health', inUse: !surgeryOn },
  ],
});
const vm = (over: Record<string, unknown> = {}) => ({
  loading: false,
  loadError: null,
  data: data(true, null),
  changingKey: null,
  applyingPreset: null,
  notice: null,
  reload: jest.fn(),
  setEnabled: mockSetEnabled,
  applyPreset: mockApplyPreset,
  ...over,
});

beforeEach(() => {
  mockSetEnabled.mockClear();
  mockApplyPreset.mockClear();
});

test('no preset yet: the line says so, and each choice lists what it would change', () => {
  mockVm = vm();
  const screen = render(<ModulesView />);
  expect(screen.getByTestId('admin-modules-preset-line').props.children).toContain('No preset chosen yet');
  expect(screen.getByText('Surgery and theatre: On → Off')).toBeTruthy();
  expect(screen.getByText('Work style: Missions (trips with dates) → Ongoing programs')).toBeTruthy();
});

test('choosing Telehealth asks first, then applies it', () => {
  mockVm = vm();
  const screen = render(<ModulesView />);
  fireEvent.press(screen.getByTestId('admin-modules-choose-telehealth'));
  expect(mockApplyPreset).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('Apply Telehealth'));
  expect(mockApplyPreset).toHaveBeenCalledWith('telehealth');
});

test('surgery off: the row says who switched it; the switch turns it back on', () => {
  mockVm = vm({ data: data(false, 'telehealth') });
  const screen = render(<ModulesView />);
  expect(screen.getByTestId('admin-modules-preset-line').props.children).toBe('This organization: Telehealth');
  expect(screen.getByTestId('admin-module-surgery-state').props.children).toBe('Off');
  expect(screen.getByTestId('admin-module-surgery-changed').props.children).toMatch(/^Switched off by Amira Haddad on /);
  fireEvent.press(screen.getAllByTestId('toggle')[0]);
  expect(mockSetEnabled).toHaveBeenCalledWith('surgery', true);
});

test('the anesthesia record has no switch here and says where it is switched', () => {
  mockVm = vm({ data: data(false, 'telehealth') });
  const screen = render(<ModulesView />);
  expect(screen.queryByTestId('admin-module-anesthesia_record-switch')).toBeNull();
  expect(screen.getByTestId('admin-module-anesthesia_record-changed').props.children).toBe(
    'Switch it in Beta features. It needs Surgery and theatre on.',
  );
  expect(screen.getByText('Counts as off while a module it needs is off.')).toBeTruthy();
});

test('on a demo: no preset buttons, the switch is locked, and the part says what it does', () => {
  mockVm = vm();
  const screen = render(<ModulesView demo />);
  expect(screen.queryByTestId('admin-modules-choose-telehealth')).toBeNull();
  expect(screen.getByText(/Pick what kind of organization this is/)).toBeTruthy();
  fireEvent.press(screen.getAllByTestId('toggle')[0]);
  expect(mockSetEnabled).not.toHaveBeenCalled();
});

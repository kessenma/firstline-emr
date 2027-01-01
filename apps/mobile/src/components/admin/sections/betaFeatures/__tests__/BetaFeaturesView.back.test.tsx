// Android's Back in the phone admin's limit-table form. The form is shown in a Modal, and a
// Modal gets Back through its `onRequestClose`, not through BackHandler. It used to close the
// form silently and drop a typed row. Now Back does there what it does on the record's forms:
// untouched it closes; with a choice tapped or a row typed it asks "Close this form?" with
// "Keep editing" and "Close without saving". Made-up drug names only.
import React from 'react';
import { Alert, Modal, type AlertButton } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NO_LIMIT_CHOICE } from '../../../../../utils/anesthesia/limitChoice';
import {
  LEAVE_FORM_LEAVE,
  LEAVE_FORM_MESSAGE,
  LEAVE_FORM_STAY,
  LEAVE_FORM_TITLE,
  formBackPressed,
} from '../../../../patient-chart/anesthesia/parts';

let mockVm: Record<string, unknown>;
jest.mock('../../../../../viewModels/admin/useBetaFeaturesViewModel', () => ({
  useBetaFeaturesViewModel: () => mockVm,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../../ui/ToggleSwitch', () => {
  const { Pressable } = require('react-native');
  return { ToggleSwitch: () => <Pressable testID="toggle" /> };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
// The rows to the web admin read the server's address (admin parity M5b).
jest.mock('../../../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.test' }));

import BetaFeaturesView from '../BetaFeaturesView';

const feature = {
  key: 'anesthesia_record',
  title: 'Anesthesia record',
  description: 'Keep the anesthesia record of an operation.',
  enabled: true,
  changedAt: '2026-03-03T14:05:00.000Z',
  changedById: 'user-1',
  changedByName: 'Amira Haddad',
};

describe('phone admin, the limit-table form: Android’s Back', () => {
  let alert: jest.SpyInstance;
  const saveLimit = jest.fn(async () => true);

  beforeEach(() => {
    saveLimit.mockClear();
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockVm = {
      loading: false,
      loadError: null,
      features: [feature],
      changingKey: null,
      notice: null,
      reload: jest.fn(),
      setEnabled: jest.fn(),
      limitChoice: NO_LIMIT_CHOICE,
      limitTable: null,
      savingLimit: false,
      limitError: null,
      saveLimit,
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
    };
  });
  afterEach(() => alert.mockRestore());

  const open = () => {
    const view = render(<BetaFeaturesView />);
    fireEvent.press(view.getByTestId('admin-beta-choose-limit-table'));
    expect(view.getByTestId('anesthesia-limits-view')).toBeTruthy();
    return view;
  };
  /** What the system does on Back while the Modal is open. */
  const pressBack = (view: ReturnType<typeof render>) =>
    act(() => {
      view.UNSAFE_getByType(Modal).props.onRequestClose();
    });
  const buttons = () => (alert.mock.calls[alert.mock.calls.length - 1]?.[2] ?? []) as AlertButton[];
  const choose = (text: string) => act(() => buttons().find((b) => b.text === text)?.onPress?.());
  /** A row of the organization's own table, typed. */
  const typeRow = (view: ReturnType<typeof render>) => {
    fireEvent.press(view.getByLabelText('Table: Our own table'));
    fireEvent.press(view.getByLabelText('Add a row'));
    fireEvent.changeText(view.getByLabelText('Row 1: drug'), 'Madeupcaine');
    fireEvent.changeText(view.getByLabelText('Row 1: mg per kg'), '4');
  };

  it('on a form nobody touched: Back closes it and asks nothing', () => {
    const view = open();
    pressBack(view);
    expect(alert).not.toHaveBeenCalled();
    expect(view.queryByTestId('anesthesia-limits-view')).toBeNull();
    expect(saveLimit).not.toHaveBeenCalled();
  });

  it('with a row typed: Back asks first, and "Keep editing" keeps the row', () => {
    const view = open();
    typeRow(view);
    pressBack(view);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe(LEAVE_FORM_TITLE);
    expect(alert.mock.calls[0][1]).toBe(LEAVE_FORM_MESSAGE);
    expect(buttons().map((b) => b.text)).toEqual([LEAVE_FORM_STAY, LEAVE_FORM_LEAVE]);
    // Still open while the question is up.
    expect(view.getByLabelText('Row 1: drug').props.value).toBe('Madeupcaine');

    choose(LEAVE_FORM_STAY);
    expect(view.getByLabelText('Row 1: drug').props.value).toBe('Madeupcaine');
    expect(view.getByLabelText('Row 1: mg per kg').props.value).toBe('4');
  });

  it('"Close without saving" closes the form, and nothing was saved', () => {
    const view = open();
    typeRow(view);
    pressBack(view);
    choose(LEAVE_FORM_LEAVE);
    expect(view.queryByTestId('anesthesia-limits-view')).toBeNull();
    expect(saveLimit).not.toHaveBeenCalled();
    // Opened again, it starts from the choice in use, not from what was dropped.
    fireEvent.press(view.getByTestId('admin-beta-choose-limit-table'));
    expect(view.queryByLabelText('Row 1: drug')).toBeNull();
  });

  it('a tap on a choice alone counts as touched', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Table: StatPearls table'));
    pressBack(view);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('anesthesia-limits-view')).toBeTruthy();
  });

  it('on the question before saving: Back only steps back to the choices; from there it asks', () => {
    const view = open();
    typeRow(view);
    fireEvent.press(view.getByTestId('anesthesia-limits-save'));
    expect(view.getByTestId('anesthesia-limits-confirm')).toBeTruthy();

    pressBack(view);
    expect(alert).not.toHaveBeenCalled();
    expect(view.queryByTestId('anesthesia-limits-confirm')).toBeNull();
    expect(view.getByLabelText('Row 1: drug').props.value).toBe('Madeupcaine');

    // The form was drawn anew; the typed row is still something to lose.
    pressBack(view);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][0]).toBe(LEAVE_FORM_TITLE);
    expect(view.getByLabelText('Row 1: drug').props.value).toBe('Madeupcaine');
    expect(saveLimit).not.toHaveBeenCalled();
  });

  it('with the form closed nothing is left listening', () => {
    const view = open();
    pressBack(view);
    expect(formBackPressed()).toBe(false);
    view.unmount();
    expect(formBackPressed()).toBe(false);
  });
});

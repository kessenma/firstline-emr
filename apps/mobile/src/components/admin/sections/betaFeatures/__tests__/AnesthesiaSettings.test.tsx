// Beta features → Anesthesia record, the two settings on the phone (admin parity M5b): the web's
// words, a choice saved at a tap, the leads' switch with its state from the server, both locked
// on a demo as on the web, and the drug list and templates as rows to the web admin.
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import {
  LEADS_SWITCH_LINES,
  LEADS_SWITCH_TITLE,
  LEADS_SWITCH_UNKNOWN,
  SURGERY_CLEARANCE_OPTIONS,
} from '@firstline/shared/anesthesia';
import { ADMIN_WEB_ONLY_PARTS, demoAdminPartDescription } from '@firstline/shared/admin';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../../ui/ToggleSwitch', () => {
  const { Pressable } = require('react-native');
  return {
    ToggleSwitch: (props: { value: boolean; disabled?: boolean; onValueChange: (v: boolean) => void }) => (
      <Pressable testID="toggle" onPress={() => props.onValueChange(!props.value)} />
    ),
  };
});
jest.mock('../../../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.test' }));

import { AnesthesiaSettings, CLEARANCE_INTRO } from '../AnesthesiaSettings';

const vm = (over: Record<string, unknown> = {}) => ({
  settingsLoading: false,
  settingsError: null,
  reloadSettings: jest.fn(async () => {}),
  clearance: { rule: 'triage' as const, applied: true },
  savingClearance: false,
  setClearance: jest.fn(async () => {}),
  leadsMayChange: false as boolean | null,
  savingLeads: false,
  setLeadsSwitch: jest.fn(async () => {}),
  settingsNotice: null,
  ...over,
});

describe('phone admin: the anesthesia record settings', () => {
  it('offers the three clearance choices with the web words and saves one at a tap', () => {
    const model = vm();
    const view = render(<AnesthesiaSettings vm={model as any} demo={false} />);
    expect(view.getByText(CLEARANCE_INTRO)).toBeTruthy();
    for (const option of SURGERY_CLEARANCE_OPTIONS) {
      const row = view.getByTestId(`admin-beta-clearance-${option.key}`);
      expect(row.props.accessibilityRole).toBe('radio');
      expect(within(row).getByText(option.label)).toBeTruthy();
      expect(within(row).getByText(option.help)).toBeTruthy();
    }
    expect(view.getByTestId('admin-beta-clearance-triage').props.accessibilityState).toEqual({ checked: true, disabled: false });
    fireEvent.press(view.getByTestId('admin-beta-clearance-both'));
    expect(model.setClearance).toHaveBeenCalledWith('both');
  });

  it('the leads switch shows its state and the five lines, and switches', () => {
    const model = vm({ leadsMayChange: true });
    const view = render(<AnesthesiaSettings vm={model as any} demo={false} />);
    expect(view.getByText(LEADS_SWITCH_TITLE)).toBeTruthy();
    for (const line of LEADS_SWITCH_LINES) expect(view.getByText(line.text)).toBeTruthy();
    const sw = view.getByTestId('admin-beta-leads-switch');
    expect(sw.props.accessibilityState).toEqual({ checked: true, disabled: false });
    expect(view.getByTestId('admin-beta-leads-state').props.children).toBe('On');
    fireEvent.press(within(sw).getByTestId('toggle'));
    expect(model.setLeadsSwitch).toHaveBeenCalledWith(false);
  });

  it('a switch whose state is unknown says so and cannot be moved', () => {
    const model = vm({ leadsMayChange: null });
    const view = render(<AnesthesiaSettings vm={model as any} demo={false} />);
    expect(view.getByTestId('admin-beta-leads-state').props.children).toBe(LEADS_SWITCH_UNKNOWN);
    const sw = view.getByTestId('admin-beta-leads-switch');
    fireEvent.press(within(sw).getByTestId('toggle'));
    act(() => sw.props.onAccessibilityTap());
    expect(model.setLeadsSwitch).not.toHaveBeenCalled();
  });

  it('on a demo both are locked, with what they do and why', () => {
    const model = vm({ leadsMayChange: false });
    const view = render(<AnesthesiaSettings vm={model as any} demo />);
    expect(view.queryByTestId('admin-beta-clearance-both')).toBeNull();
    const clearanceNote = view.getByTestId('admin-beta-clearance-demo');
    expect(within(clearanceNote).getByText(demoAdminPartDescription('beta-features/clearance-setting')!)).toBeTruthy();
    expect(within(clearanceNote).getByText(DEMO_BLOCKED_MESSAGE)).toBeTruthy();

    const sw = view.getByTestId('admin-beta-leads-switch');
    expect(sw.props.accessibilityState).toEqual({ checked: false, disabled: true });
    fireEvent.press(within(sw).getByTestId('toggle'));
    act(() => sw.props.onAccessibilityTap());
    expect(model.setLeadsSwitch).not.toHaveBeenCalled();
    expect(within(view.getByTestId('admin-beta-leads-demo')).getByText(DEMO_BLOCKED_MESSAGE)).toBeTruthy();
  });

  it('the drug list and the templates open the web admin at Beta features', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    open.mockClear();
    const view = render(<AnesthesiaSettings vm={vm() as any} demo={false} />);
    expect(view.getByText(ADMIN_WEB_ONLY_PARTS['beta-features/drug-list'].why)).toBeTruthy();
    expect(view.getByText(ADMIN_WEB_ONLY_PARTS['beta-features/templates'].why)).toBeTruthy();
    fireEvent.press(view.getByTestId('admin-beta-drug-list-web'));
    fireEvent.press(view.getByTestId('admin-beta-templates-web'));
    expect(open.mock.calls).toEqual([
      ['https://clinic.example.test/admin?section=beta-features'],
      ['https://clinic.example.test/admin?section=beta-features'],
    ]);
    open.mockRestore();
  });

  it('says when the settings cannot be read, with another try', () => {
    const model = vm({ settingsError: "Couldn't load the anesthesia settings." });
    const view = render(<AnesthesiaSettings vm={model as any} demo={false} />);
    expect(view.getByText("Couldn't load the anesthesia settings.")).toBeTruthy();
    fireEvent.press(view.getByText('Try again'));
    expect(model.reloadSettings).toHaveBeenCalled();
  });
});

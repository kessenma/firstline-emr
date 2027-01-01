// The "switched off" screen (components/modules/ModuleOffScreen.tsx): a gated stack screen draws
// its screen while the module is on and the web's title and sentence while it is off
// (docs/features/org-modules/README.md, D10; apps/web/components/modules/ModuleOffPage.tsx).
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { moduleOffMessage } from '@firstline/shared/modules';

let mockProfile: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockProfile }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});

import { MODULE_OFF_TITLE, ModuleOffRoute, moduleScreen } from '../ModuleOffScreen';

const Inside: React.FC<{ route: { params: { day: string } } }> = ({ route }) => <Text>My cases on {route.params.day}</Text>;
const Gated = moduleScreen('surgery', Inside);

function navigation(over: Record<string, unknown> = {}) {
  return {
    addListener: jest.fn(() => () => undefined),
    getParent: jest.fn(() => undefined),
    getState: jest.fn(() => ({ index: 1 })),
    goBack: jest.fn(),
    dispatch: jest.fn(),
    navigate: jest.fn(),
    canGoBack: jest.fn(() => true),
    ...over,
  };
}

beforeEach(() => {
  mockProfile = null;
});

describe('moduleScreen', () => {
  it('draws the screen, with its props, while the module is on (the defaults included)', () => {
    const view = render(<Gated {...({ navigation: navigation(), route: { params: { day: '2026-12-30' } } } as any)} />);
    expect(view.queryByText('My cases on 2026-12-30')).not.toBeNull();
    expect(view.queryByTestId('module-off')).toBeNull();
  });

  it('draws the switched-off screen while it is off: the web\'s title and sentence', () => {
    mockProfile = { displayName: 'Org', modules: [] };
    const nav = navigation();
    const view = render(<Gated {...({ navigation: nav, route: { params: { day: '2026-12-30' } } } as any)} />);
    expect(view.queryByText('My cases on 2026-12-30')).toBeNull();
    expect(view.getByText(MODULE_OFF_TITLE)).toBeTruthy();
    expect(MODULE_OFF_TITLE).toBe('Switched off');
    expect(view.getByTestId('module-off-message').props.children).toBe(moduleOffMessage('surgery'));
    expect(moduleOffMessage('surgery')).toBe(
      'Surgery and theatre is switched off for this organization. An admin can switch it on under Modules.',
    );
    fireEvent.press(view.getByTestId('module-off-back'));
    expect(nav.goBack).toHaveBeenCalledTimes(1);
  });

  it('switching the module on again brings the screen back', () => {
    mockProfile = { displayName: 'Org', modules: [] };
    const props = { navigation: navigation(), route: { params: { day: '2026-12-31' } } } as any;
    const view = render(<Gated {...props} />);
    expect(view.queryByTestId('module-off')).not.toBeNull();
    mockProfile = { displayName: 'Org', modules: ['surgery'] };
    view.rerender(<Gated {...props} />);
    expect(view.queryByText('My cases on 2026-12-31')).not.toBeNull();
  });
});

describe('ModuleOffRoute (a notice of a switched-off module)', () => {
  it('names the module the anesthesia record needs, and Back with nothing under it puts the dashboard in its place', () => {
    mockProfile = { displayName: 'Org', modules: [], betaFeatures: ['anesthesia_record'] };
    const nav = navigation({ getState: jest.fn(() => ({ index: 0 })) });
    const view = render(<ModuleOffRoute navigation={nav as any} route={{ params: { module: 'anesthesia_record' } }} />);
    expect(view.getByTestId('module-off-message').props.children).toBe(moduleOffMessage('surgery'));
    fireEvent.press(view.getByTestId('module-off-back'));
    expect(nav.dispatch).toHaveBeenCalledWith({ type: 'REPLACE', payload: { name: 'PatientDashboard' } });
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('a link opened from another tab: the stack holds only this screen though the tabs can go back', () => {
    // canGoBack() also counts the tab navigator, so it said yes here and Back went to the
    // previous tab, leaving the switched-off screen on the Patients stack.
    mockProfile = { displayName: 'Org', modules: [] };
    const nav = navigation({ getState: jest.fn(() => ({ index: 0 })), canGoBack: jest.fn(() => true) });
    const view = render(<ModuleOffRoute navigation={nav as any} route={{ params: {} }} />);
    fireEvent.press(view.getByTestId('module-off-back'));
    expect(nav.dispatch).toHaveBeenCalledWith({ type: 'REPLACE', payload: { name: 'PatientDashboard' } });
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('an unknown module in the params reads as surgery', () => {
    mockProfile = { displayName: 'Org', modules: [] };
    const view = render(<ModuleOffRoute navigation={navigation() as any} route={{ params: { module: 'nope' } }} />);
    expect(view.getByTestId('module-off-message').props.children).toBe(moduleOffMessage('surgery'));
  });
});

// The feedback sheet's content renders in the bottom-sheet portal, outside the
// NavigationContainer: the sheet must hand UserFeedbackView the screen's navigation, or the
// view's useNavigation throws and the app shows "App Crashed" (seen on the simulator).
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => {
  const { createContext } = require('react');
  return { NavigationContext: createContext(undefined), NavigationRouteContext: createContext(undefined) };
});
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
// The portal: children render where no navigator's context reaches.
jest.mock('../../BottomSheet', () => {
  const nav = require('@react-navigation/native');
  return {
    BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
      visible ? (
        <nav.NavigationContext.Provider value={undefined}>
          <nav.NavigationRouteContext.Provider value={undefined}>{children}</nav.NavigationRouteContext.Provider>
        </nav.NavigationContext.Provider>
      ) : null,
  };
});
jest.mock('../../admin/sections/userFeedback/UserFeedbackView', () => {
  const { useContext } = require('react');
  const { Text } = require('react-native');
  const nav = require('@react-navigation/native');
  return () => {
    const navigation = useContext(nav.NavigationContext);
    if (!navigation) throw new Error("Couldn't find a navigation object.");
    return <Text>{`feedback with ${navigation.name}`}</Text>;
  };
});

const { NavigationContext } = require('@react-navigation/native');
const { FeedbackAlertSheet } = require('../FeedbackAlertSheet');

it("gives the feedback list the screen's navigation inside the portal", () => {
  const screen = render(
    <NavigationContext.Provider value={{ name: 'notifications-nav' }}>
      <FeedbackAlertSheet visible onClose={() => {}} onOpenFull={() => {}} />
    </NavigationContext.Provider>,
  );
  expect(screen.getByText('feedback with notifications-nav')).toBeTruthy();
});

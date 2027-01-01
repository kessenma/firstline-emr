import React from 'react';
import { StyleSheet } from 'react-native';
import { render, within } from '@testing-library/react-native';
import { MobilePatientDashboardTable } from '../MobilePatientDashboardTable';
import { ThemeProvider } from '../../contexts/ThemeContext';
import type { PatientWithMessages } from '../../types/patient';

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: mockFontScale }),
}));

// The status set reads the cached organization profile (hooks/useStatusSet.ts); none here, so
// the defaults (surgery on, the surgical set).
jest.mock('../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ profile: null }) }));

// FlashList measures its viewport before it renders rows; jest has no layout, so render the
// rows directly.
jest.mock('@shopify/flash-list', () => {
  const { View } = require('react-native');
  return {
    FlashList: ({ data, renderItem, keyExtractor }: any) => (
      <View>
        {data.map((item: any, index: number) => (
          <View key={keyExtractor(item)}>{renderItem({ item, index })}</View>
        ))}
      </View>
    ),
  };
});

const patient = {
  id: 'p-1',
  firstName: 'Nadia',
  lastName: 'Haddad',
  city: 'Amman',
  country: 'Jordan',
  status: 'Pre-Op / Not Cleared',
  priority: 'High',
  hospital: 'Al-Bashir Hospital',
  hasTelegram: true,
  unreadMessages: 0,
} as unknown as PatientWithMessages;

const renderTable = () =>
  render(
    <ThemeProvider>
      <MobilePatientDashboardTable data={[patient]} />
    </ThemeProvider>,
  );

describe('MobilePatientDashboardTable card header', () => {
  it('keeps the badges beside the name at the default text size', () => {
    mockFontScale = 1;
    const { queryByTestId, getByText } = renderTable();
    expect(queryByTestId('patient-card-badges-side')).toBeTruthy();
    expect(queryByTestId('patient-card-badges-below')).toBeNull();
    expect(getByText('Pre-Op / Not Cleared')).toBeTruthy();
  });

  it('moves the badges below the name at the largest accessibility size', () => {
    // iOS "Accessibility Extra Extra Extra Large"
    mockFontScale = 3.571;
    const { queryByTestId, getByText, queryByText } = renderTable();
    expect(queryByTestId('patient-card-badges-side')).toBeNull();
    const below = queryByTestId('patient-card-badges-below');
    expect(below).toBeTruthy();
    // All three badges are still there, in a row that wraps.
    const inBadges = within(below!);
    expect(inBadges.getByText('Pre-Op / Not Cleared')).toBeTruthy();
    expect(inBadges.getByText('High')).toBeTruthy();
    expect(inBadges.getByText('Al-Bashir Hospital')).toBeTruthy();
    // The location stays on the card next to the initials (the list has no date of birth).
    expect(getByText(/Amman/)).toBeTruthy();
    expect(queryByText(/years/)).toBeNull();
    // A long badge is capped at the row's width and wraps inside, instead of running past
    // the card's padding.
    for (const label of ['Pre-Op / Not Cleared', 'High', 'Al-Bashir Hospital']) {
      let badge: any = inBadges.getByText(label).parent;
      while (badge && StyleSheet.flatten(badge.props.style)?.maxWidth === undefined) {
        badge = badge.parent;
      }
      expect(StyleSheet.flatten(badge.props.style).maxWidth).toBe('100%');
    }
  });

  it('keeps the initial inside its circle at any text size', () => {
    mockFontScale = 3.571;
    const { getByText } = renderTable();
    expect(getByText('H').props.maxFontSizeMultiplier).toBe(1.5);
  });
});

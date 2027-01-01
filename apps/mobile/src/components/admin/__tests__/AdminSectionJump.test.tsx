// The admin dashboard's category headings, "Jump to a section" row and its sheet (admin parity
// M7, Kyle's Q9): the sheet lists every section under its category, marks the open one, and a
// tap hands the section's id back (the dashboard then opens it and scrolls to it).
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Users, Building2 } from 'lucide-react-native';

// The sheet's own SafeAreaProvider waits for a native measure that never comes in jest.
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaProvider: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { ThemeProvider } from '../../../contexts/ThemeContext';
import { AdminCategoryHeading, AdminJumpRow, AdminJumpSheet, type JumpSection } from '../AdminSectionJump';
import { PHONE_ADMIN_SECTIONS, adminSectionGroups } from '../../../utils/adminSections';

const sections: JumpSection[] = PHONE_ADMIN_SECTIONS.map(s => ({
  ...s,
  icon: s.category === 'organization' ? Building2 : Users,
}));

const wrap = (node: React.ReactElement) => render(<ThemeProvider>{node}</ThemeProvider>);

describe('the jump sheet', () => {
  it('lists every section under its category heading', () => {
    const groups = adminSectionGroups(sections);
    const screen = wrap(
      <AdminJumpSheet visible groups={groups} openSection={null} onPick={jest.fn()} onClose={jest.fn()} />,
    );
    for (const g of groups) {
      expect(screen.getByText(g.label.toUpperCase())).toBeTruthy();
      for (const s of g.sections) expect(screen.getByTestId(`admin-jump-${s.id}`)).toBeTruthy();
    }
    expect(screen.getByText('Jump to a section')).toBeTruthy();
  });

  it('hands back the section tapped, and marks the open one', () => {
    const onPick = jest.fn();
    const screen = wrap(
      <AdminJumpSheet
        visible
        groups={adminSectionGroups(sections)}
        openSection="appearance"
        onPick={onPick}
        onClose={jest.fn()}
      />,
    );
    fireEvent.press(screen.getByTestId('admin-jump-legalDocuments'));
    expect(onPick).toHaveBeenCalledWith('legalDocuments');
    expect(screen.getByTestId('admin-jump-appearance').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('admin-jump-legalDocuments').props.accessibilityState).toEqual({ selected: false });
  });

  it('closes from its X', () => {
    const onClose = jest.fn();
    const screen = wrap(
      <AdminJumpSheet visible groups={adminSectionGroups(sections)} openSection={null} onPick={jest.fn()} onClose={onClose} />,
    );
    fireEvent.press(screen.getByTestId('admin-jump-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the jump row and the headings', () => {
  it('opens the sheet from the row', () => {
    const onPress = jest.fn();
    const screen = wrap(<AdminJumpRow onPress={onPress} />);
    fireEvent.press(screen.getByLabelText('Jump to a section'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('draws a heading as a header, in capitals', () => {
    const screen = wrap(<AdminCategoryHeading label="Analytics & Statistics" />);
    expect(screen.getByText('ANALYTICS & STATISTICS').props.accessibilityRole).toBe('header');
  });
});

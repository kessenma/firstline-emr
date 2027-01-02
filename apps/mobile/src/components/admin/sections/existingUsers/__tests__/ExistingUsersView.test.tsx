// Admin → Existing Users: the four states of the list, and Export CSV for what is listed.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CLINICIAN } from '@firstline/shared/user';

let mockVm: Record<string, unknown>;
jest.mock('../../../../../viewModels/admin/useExistingUsersViewModel', () => ({
  useExistingUsersViewModel: () => mockVm,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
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
// The sheet has its own test (UserDetailsModal.test.tsx).
jest.mock('../UserDetailsModal', () => ({ UserDetailsModal: () => null }));

import { ExistingUsersView } from '../ExistingUsersView';

const sara = {
  id: 'u-1',
  firstName: 'Sara',
  lastName: 'Haddad',
  email: 'sara@example.org',
  accountType: CLINICIAN,
  doctorSpecialty: ['Cardiology'],
  countries: ['Jordan'],
  authorized: true,
};

function vm(overrides: Record<string, unknown> = {}) {
  return {
    users: [sara],
    filteredUsers: [sara],
    isLoading: false,
    isRefreshing: false,
    error: null,
    accountTypeFilter: 'All',
    searchQuery: '',
    setAccountTypeFilter: jest.fn(),
    setSearchQuery: jest.fn(),
    loadUsers: jest.fn(),
    refreshUsers: jest.fn(),
    moveUserToDenied: jest.fn(),
    exportCsv: jest.fn(),
    isExporting: false,
    doctorCount: 1,
    triageCount: 0,
    ...overrides,
  };
}

describe('ExistingUsersView', () => {
  it('shows loading', () => {
    mockVm = vm({ isLoading: true });
    expect(render(<ExistingUsersView />).getByText('Loading existing users...')).toBeTruthy();
  });

  it('shows the error with a retry', () => {
    mockVm = vm({ error: new Error('Offline sync not available.') });
    const { getByText } = render(<ExistingUsersView />);
    expect(getByText('Failed to load existing users')).toBeTruthy();
  });

  it('shows empty, and nothing to export', () => {
    mockVm = vm({ users: [], filteredUsers: [], doctorCount: 0 });
    const { getByText, getByTestId } = render(<ExistingUsersView />);
    expect(getByText('No Users Found')).toBeTruthy();
    expect(getByText('0 listed')).toBeTruthy();
    expect(getByTestId('existing-users-export-csv').props.accessibilityState?.disabled).toBe(true);
  });

  it('lists people and exports what is listed', () => {
    mockVm = vm();
    const { getByText, getByTestId } = render(<ExistingUsersView />);
    expect(getByText('Sara Haddad')).toBeTruthy();
    expect(getByText('1 listed')).toBeTruthy();
    fireEvent.press(getByTestId('existing-users-export-csv'));
    expect(mockVm.exportCsv).toHaveBeenCalledTimes(1);
  });
});

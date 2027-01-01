// The phone admin's Profile Update Requests totals: withdrawn requests and those an admin's
// direct change closed are counted on their own, not as approved or denied.
import React from 'react';
import { render } from '@testing-library/react-native';
import { CLINICIAN, REQUEST_WITHDRAWN_NOTE, requestsByOutcome } from '@firstline/shared/user';

let mockVm: Record<string, unknown>;
jest.mock('../../../../../viewModels/admin/useProfileUpdateRequestsViewModel', () => ({
  useProfileUpdateRequestsViewModel: () => mockVm,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
// The profile log reads the session and the server: not part of these totals.
jest.mock('../PersonProfileLog', () => ({ PersonProfileLog: () => null }));

import ProfileUpdateRequestsView from '../ProfileUpdateRequestsView';

const row = (id: string, status: string, reviewNotes?: string, closedMatch?: boolean | null) => ({
  id,
  closedMatch,
  userId: 'u1',
  fieldName: 'accountType',
  currentValue: CLINICIAN,
  requestedValue: 'Triage',
  status,
  reviewNotes,
  userEmail: 'noor@example.org',
  userName: 'Noor Test',
  requestedAt: '2026-01-02T10:00:00.000Z',
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
});

function vmWith(requests: ReturnType<typeof row>[]) {
  return {
    requests,
    requestsByStatus: requestsByOutcome(requests),
    isLoading: false,
    isRefreshing: false,
    isProcessing: false,
    searchTerm: '',
    setSearchTerm: jest.fn(),
    filterStatus: 'all',
    setFilterStatus: jest.fn(),
    selectedRequest: null,
    setSelectedRequest: jest.fn(),
    handleApprove: jest.fn(),
    handleDeny: jest.fn(),
    handleDelete: jest.fn(),
    refresh: jest.fn(),
    refetch: jest.fn(),
    formatValue: (v: unknown) => String(v),
    getFieldDisplayName: (f: string) => f,
  };
}

/** How many "Closed" texts the totals and filters show by themselves (no closed row listed). */
function closedLabelsWithoutRows(): number {
  const saved = mockVm;
  mockVm = vmWith([row('x', 'pending')]);
  const { queryAllByText, unmount } = render(<ProfileUpdateRequestsView />);
  const n = queryAllByText('Closed').length;
  unmount();
  mockVm = saved;
  return n;
}

describe('ProfileUpdateRequestsView totals', () => {
  test('withdrawn and closed requests have their own totals', () => {
    mockVm = vmWith([
      row('1', 'pending'),
      row('2', 'approved'),
      row('3', 'denied', 'No licence'),
      row('4', 'withdrawn'),
      // Written by an older server: denied with the fixed note still counts as withdrawn.
      row('5', 'denied', REQUEST_WITHDRAWN_NOTE),
      row('6', 'closed'),
    ]);
    const { getByLabelText, getAllByText } = render(<ProfileUpdateRequestsView />);
    expect(getByLabelText('Pending: 1')).toBeTruthy();
    expect(getByLabelText('Approved: 1')).toBeTruthy();
    expect(getByLabelText('Denied: 1')).toBeTruthy();
    expect(getByLabelText('Withdrawn: 2')).toBeTruthy();
    expect(getByLabelText('Closed: 1')).toBeTruthy();
    // The list badges name the outcome.
    expect(getAllByText('Withdrawn').length).toBeGreaterThanOrEqual(2);
    // Not known whether the change matched: plain "Closed" (one more than the totals' own).
    expect(getAllByText('Closed').length).toBe(closedLabelsWithoutRows() + 1);
  });

  test('a closed request says whether the direct change set what was asked', () => {
    mockVm = vmWith([
      row('1', 'closed', undefined, true),
      row('2', 'closed', undefined, false),
      row('3', 'closed', undefined, null),
    ]);
    const { getAllByText, getByText, getByLabelText } = render(<ProfileUpdateRequestsView />);
    expect(getByText('Closed: changed as asked')).toBeTruthy();
    expect(getByText('Closed: changed differently')).toBeTruthy();
    expect(getAllByText('Closed').length).toBe(closedLabelsWithoutRows() + 1);
    expect(getByLabelText('Closed: 3')).toBeTruthy();
  });
});

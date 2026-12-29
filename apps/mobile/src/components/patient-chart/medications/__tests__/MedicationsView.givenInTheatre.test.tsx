// The phone's Medications tab with "Given in theatre" (MedicationsView.tsx). Held here:
// - the block is the last row of the list of prescriptions and medication orders, so it scrolls
//   with them and is never a bar fixed over them;
// - it is there when the list is empty too, under "No medications";
// - with the anesthesia record switched off the tab is as it was: no block.
// Made-up people and numbers only.
import React from 'react';
import { render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { PATIENT_ID, caseRows, doseRows } from '../../../../testing/anesthesiaCaseRows';
import { GIVEN_TITLE } from '../../../../utils/anesthesia/readOnly';

let mockBeta: string[] = ['anesthesia_record'];
jest.mock('../../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => ({
    data: /FROM surgical_cases WHERE patient_id = \?/.test(sql)
      ? require('../../../../testing/anesthesiaCaseRows').caseRows
      : /FROM case_doses WHERE patient_id = \?/.test(sql)
        ? require('../../../../testing/anesthesiaCaseRows').doseRows
        : [],
    error: null,
  }),
}));
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBeta } }),
}));
jest.mock('../../../../hooks/useChartOnPhone', () => ({ useChartOnPhone: () => 'here' }));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: require('@firstline/shared/user').CLINICIAN } }),
}));
jest.mock('../../PatientChartContext', () => ({
  usePatientChart: () => ({
    rxOrders: [],
    medOrders: [],
    loadingMedications: false,
    medicationsError: null,
    refreshMedications: jest.fn(),
    patientInfo: { id: 'patient-1' },
  }),
}));
jest.mock('../../chart-header/chartScroll', () => ({ useChartScrollHandlers: () => ({}) }));
jest.mock('../RxOrderCreationSheet', () => ({ RxOrderCreationSheet: () => null }));
jest.mock('../MedOrderCreationSheet', () => ({ MedOrderCreationSheet: () => null }));
jest.mock('../RxOrderDetailSheet', () => ({ RxOrderDetailSheet: () => null }));
jest.mock('../MedicationCard', () => ({ MedicationCard: () => null }));
// The list as a plain view that says which part is which.
jest.mock('@shopify/flash-list', () => {
  const { View } = require('react-native');
  const part = (c: unknown) => (typeof c === 'function' ? (c as () => unknown)() : c);
  return {
    FlashList: (props: { ListEmptyComponent?: unknown; ListFooterComponent?: unknown; data: unknown[] }) => (
      <View testID="medications-list">
        {props.data.length === 0 ? <View testID="medications-list-empty">{part(props.ListEmptyComponent)}</View> : null}
        <View testID="medications-list-footer">{part(props.ListFooterComponent)}</View>
      </View>
    ),
  };
});

import { MedicationsView } from '../MedicationsView';

const inside = (node: ReactTestInstance, testID: string) => {
  for (let p = node.parent; p; p = p.parent) if (p.props.testID === testID) return true;
  return false;
};

beforeEach(() => {
  mockBeta = ['anesthesia_record'];
});

describe('the Medications tab', () => {
  it('has "Given in theatre" as the last row of its list, also when there are no medications', () => {
    const view = render(<MedicationsView />);
    const block = view.getByTestId('given-in-theatre');
    expect(inside(block, 'medications-list-footer')).toBe(true);
    expect(inside(block, 'medications-list')).toBe(true);
    expect(view.getByText('No medications')).toBeTruthy();
    expect(view.getByText(GIVEN_TITLE)).toBeTruthy();
    expect(caseRows.length).toBeGreaterThan(0);
    expect(doseRows.length).toBeGreaterThan(0);
    expect(PATIENT_ID).toBe('patient-1');
  });

  it('feature off: the tab is as it was, with no block', () => {
    mockBeta = [];
    const view = render(<MedicationsView />);
    expect(view.queryByTestId('given-in-theatre')).toBeNull();
    expect(view.queryByText(GIVEN_TITLE)).toBeNull();
    expect(view.getByText('No medications')).toBeTruthy();
  });
});

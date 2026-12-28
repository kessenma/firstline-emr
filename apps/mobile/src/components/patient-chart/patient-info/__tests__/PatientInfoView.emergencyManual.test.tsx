// The Emergency manual on a patient chart (plan D19; Kyle, board Q42): one button, the first
// row of what scrolls in the Info tab, so it leaves the screen with the page. The chart's
// "Anesthesia record" bar, which stays in place under the chart's header, has no such button.
// With the organization's switch off neither place shows it and the Info tab is as it was.
// What it looks like, and that it scrolls away, was looked at on a simulator.
import React from 'react';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';

let mockBetaFeatures: string[] | undefined;
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { displayName: 'Clinic', betaFeatures: mockBetaFeatures } }),
}));
jest.mock('../../../../hooks/useAnesthesiaCase', () => ({ usePatientCaseCount: () => 0 }));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

// The chart around the Info tab: a made-up patient, nothing else.
jest.mock('../../PatientChartContext', () => ({
  usePatientChart: () => ({
    patientInfo: {
      id: 'patient-1',
      patientName: 'A.H.',
      dob: '2015-03-02',
      gender: 'Male',
      phone: { countryCode: '+962', phoneNumber: '700000000' },
    },
    patientViewModel: { getExpandedDetails: () => ({}) },
    loadingPatientInfo: false,
    fetchPatientData: jest.fn(),
  }),
}));
jest.mock('../../../../hooks/useMissions', () => ({ useMissions: () => ({ missions: [] }) }));
jest.mock('../../cases/PatientCasesBlock', () => ({ PatientCasesBlock: () => null }));
jest.mock('../../../../hooks/useUnitSystem', () => ({ useUnitSystem: () => ({ unitSystem: 'metric' }) }));
jest.mock('../../../../hooks/useBottomChrome', () => ({ useSheetMinimized: () => false }));
jest.mock('../../../BottomSheet', () => ({ useInsideBottomSheet: () => false }));
jest.mock('../../../../services/TokenStorage', () => ({ TokenStorage: {} }));
jest.mock('../../../../config', () => ({ getApiUrl: () => 'http://localhost/api' }));
jest.mock('../../clinical-lists', () => ({
  ClinicalListsProvider: ({ children }: { children: React.ReactNode }) => children,
  ClinicalListsView: () => null,
  ListItemFormSheet: () => null,
}));
jest.mock('../../visits', () => ({
  VisitsProvider: ({ children }: { children: React.ReactNode }) => children,
  VisitsView: () => null,
  VitalsFormSheet: () => null,
}));
jest.mock('../../../units/MeasureEntryField', () => ({ MeasureEntryField: () => null }));
// The fields of the edit form (not opened here) load the sheet library: stand-ins.
jest.mock('../../../form/TextInputField', () => ({ TextInputField: () => null }));
jest.mock('../../../form/SelectField', () => ({ SingleSelectField: () => null }));
jest.mock('../../../units/MeasureValue', () => ({ MeasureValue: () => null }));
// The form layout: its children are what scrolls, and its footer is what stays in place.
jest.mock('../../../form/FormLayout', () => {
  const { ScrollView, View } = require('react-native');
  return {
    FormLayout: ({ children, footer, testID }: { children: React.ReactNode; footer?: React.ReactNode; testID?: string }) => (
      <View>
        <ScrollView testID={testID}>{children}</ScrollView>
        <View testID="fixed-footer">{footer}</View>
      </View>
    ),
    FormFooter: () => null,
  };
});

// The manual's viewer and its file: stand-ins (emergencyManual.test.tsx covers the viewer).
jest.mock('../../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../../../PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-pdf', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  const Pdf = ReactLocal.forwardRef((_props: unknown, ref: unknown) => {
    ReactLocal.useImperativeHandle(ref, () => ({ setPage: jest.fn() }));
    return <View testID="manual-pdf" />;
  });
  return { __esModule: true, default: Pdf };
});
jest.mock('../../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

import { EMERGENCY_MANUAL_CREDIT } from '../../../../utils/anesthesia/emergencyManual';
import { AnesthesiaChartEntry } from '../../anesthesia/AnesthesiaChartEntry';
import { PatientInfoView } from '../PatientInfoView';

const BUTTON = 'patient-info-emergency-manual';
const bar = <AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />;

beforeEach(() => {
  mockBetaFeatures = ['anesthesia_record'];
});

describe('the Emergency manual on a patient chart', () => {
  it('anesthesia record on: one button, the first thing in what scrolls on the Info tab', () => {
    const view = render(<PatientInfoView />);
    const scrolls = view.getByTestId('patient-info-scroll');
    const button = within(scrolls).getByTestId(BUTTON);
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Emergency manual');
    expect(view.getAllByLabelText('Emergency manual')).toHaveLength(1);
    // Above the patient's own information, and not in the part that stays in place.
    const texts = within(scrolls)
      .UNSAFE_getAllByType(require('react-native').Text)
      .map((t) => (typeof t.props.children === 'string' ? t.props.children.trim() : ''));
    expect(texts.indexOf('Emergency manual')).toBeGreaterThanOrEqual(0);
    expect(texts.indexOf('Emergency manual')).toBeLessThan(texts.indexOf('Demographics'));
    expect(within(view.getByTestId('fixed-footer')).queryByLabelText('Emergency manual')).toBeNull();
    // Closed until someone taps it.
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
  });

  it('it is there in the dashboard view of the chart too, where Patient info opens as a sheet', () => {
    const view = render(<PatientInfoView showClinicalLists={false} />);
    expect(within(view.getByTestId('patient-info-scroll')).getByTestId(BUTTON)).toBeTruthy();
  });

  it('it opens the same manual, with Stanford’s credit, and closes back to the Info tab', async () => {
    const view = render(<PatientInfoView />);
    fireEvent.press(view.getByTestId(BUTTON));
    await waitFor(() => expect(view.getByTestId('manual-pdf')).toBeTruthy());
    expect(within(view.getByTestId('emergency-manual-attribution')).getByText(EMERGENCY_MANUAL_CREDIT)).toBeTruthy();
    fireEvent.press(view.getByTestId('emergency-manual-close'));
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(view.getByText('Demographics')).toBeTruthy();
  });

  it('anesthesia record off: no button, and the Info tab starts with the patient’s information', () => {
    mockBetaFeatures = [];
    const view = render(<PatientInfoView />);
    expect(view.queryByTestId(BUTTON)).toBeNull();
    expect(view.queryByLabelText('Emergency manual')).toBeNull();
    expect(view.getByText('Demographics')).toBeTruthy();
  });

  it('a server that sends no list of beta features: no button', () => {
    mockBetaFeatures = undefined;
    expect(render(<PatientInfoView />).queryByTestId(BUTTON)).toBeNull();
  });

  it('the chart’s Anesthesia record bar has no manual button: its title, Beta and the two case buttons', () => {
    const view = render(bar);
    expect(view.getByText('Anesthesia record')).toBeTruthy();
    expect(view.getByTestId('anesthesia-chart-entry-beta')).toBeTruthy();
    expect(view.getByText('Start a case')).toBeTruthy();
    expect(view.getByText('Cases')).toBeTruthy();
    expect(view.queryByLabelText('Emergency manual')).toBeNull();
    expect(view.queryByText('Emergency manual')).toBeNull();
  });
});

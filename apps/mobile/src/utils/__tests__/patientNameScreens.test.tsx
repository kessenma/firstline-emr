// Screens that list patient names hold the screen protection (FLAG_SECURE on Android, the
// screenshot reminder on iOS), like the chart: the dashboard's patient list follows focus (a
// blur lets go), and each listed screen calls the hook.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { ADMIN_SECTIONS_WITH_PATIENT_NAMES, adminSectionListsPatients } from '../patientNameScreens';

jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ goBack: () => undefined, navigate: () => undefined }),
  useRoute: () => ({ params: { patientId: 'p1' } }),
}));

const mockHolds = { count: 0 };
jest.mock('../../services/secureScreen', () => ({
  holdSecureScreen: () => {
    mockHolds.count += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      mockHolds.count -= 1;
    };
  },
}));

// The dashboard's view (list, search, filters) is not what this test is about.
jest.mock('../../screens/patient-dashboard', () => ({
  PatientDashboardScreenView: () => null,
}));

// The anesthesia case list's frame and data are not what this test is about either.
jest.mock('../../screens/anesthesia/anesthesiaScreen', () => ({
  AnesthesiaScreen: () => null,
  useHideTabBar: () => undefined,
}));
jest.mock('../../hooks/useAnesthesiaCase', () => ({}));
jest.mock('../../hooks/useAnesthesiaLimits', () => ({}));
jest.mock('../../components/patient-chart/anesthesia/parts', () => ({}));

import PatientDashboardScreen from '../../screens/PatientDashboardScreen';
import AnesthesiaCasesScreen from '../../screens/anesthesia/AnesthesiaCasesScreen';

const SRC = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

function fakeNavigation() {
  let focused = true;
  const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
  return {
    isFocused: () => focused,
    addListener: (event: 'focus' | 'blur', fn: () => void) => {
      listeners[event].push(fn);
      return () => {
        listeners[event] = listeners[event].filter(f => f !== fn);
      };
    },
    emit(event: 'focus' | 'blur') {
      focused = event === 'focus';
      listeners[event].forEach(fn => fn());
    },
  };
}

describe('patient name screens hold the screen protection', () => {
  beforeEach(() => {
    mockHolds.count = 0;
  });

  test('the dashboard patient list holds it while in view, and lets go on another tab', () => {
    const navigation = fakeNavigation();
    const { unmount } = render(
      <NavigationContext.Provider value={navigation as never}>
        <PatientDashboardScreen />
      </NavigationContext.Provider>,
    );
    expect(mockHolds.count).toBe(1);
    act(() => navigation.emit('blur'));
    expect(mockHolds.count).toBe(0);
    act(() => navigation.emit('focus'));
    expect(mockHolds.count).toBe(1);
    unmount();
    expect(mockHolds.count).toBe(0);
  });

  test('the anesthesia case list holds it while in view, and lets go under a case', () => {
    const navigation = fakeNavigation();
    const { unmount } = render(
      <NavigationContext.Provider value={navigation as never}>
        <AnesthesiaCasesScreen />
      </NavigationContext.Provider>,
    );
    expect(mockHolds.count).toBe(1);
    act(() => navigation.emit('blur'));
    expect(mockHolds.count).toBe(0);
    act(() => navigation.emit('focus'));
    expect(mockHolds.count).toBe(1);
    unmount();
    expect(mockHolds.count).toBe(0);
  });

  test.each([
    ['screens/PatientDashboardScreen.tsx', 'useSecureScreen();'],
    ['screens/messages/MessagesScreenView.tsx', 'useSecureScreen();'],
    ['screens/NotificationsScreen.tsx', 'useSecureScreen();'],
    [
      'screens/user-profile/components/SyncStatusSheet.tsx',
      'useSecureScreen(visible && (transcriptionJobs.length > 0 || refusals.some(r => !!r.patientName)));',
    ],
    ['components/create-patient/BulkPatientUpload.tsx', 'useSecureScreen(patients.length > 0 || showResults);'],
    ['components/admin/AdminDashboardView.tsx', 'useSecureScreen(adminSectionListsPatients(openSection));'],
    ['screens/anesthesia/AnesthesiaCasesScreen.tsx', 'useSecureScreen();'],
    ['screens/anesthesia/AnesthesiaStartScreen.tsx', 'useSecureScreen();'],
    ['screens/anesthesia/AnesthesiaCaseScreen.tsx', 'useSecureScreen();'],
    // Already holding it before this list existed (patient search sits inside the thread).
    ['screens/messages/threads/ThreadDetailScreenView.tsx', 'useSecureScreen();'],
    ['screens/PatientChartScreen.tsx', 'useSecureScreen();'],
  ])('%s holds it', (file, call) => {
    expect(read(file)).toContain(call);
  });

  test('admin sections that list patients by name', () => {
    expect(adminSectionListsPatients('medOrder')).toBe(true);
    expect(adminSectionListsPatients('patientMedia')).toBe(true);
    // Admin parity D11: the care team conflicts list names each patient.
    expect(adminSectionListsPatients('careTeamConflicts')).toBe(true);
    // Admin parity D11: the chart access record names the patient of every entry and look.
    expect(adminSectionListsPatients('chartAccessRecord')).toBe(true);
    // Admin parity M6e: Clear Test Data lists patients by name to delete them.
    expect(adminSectionListsPatients('clearTestData')).toBe(true);
    expect(adminSectionListsPatients('privacySettings')).toBe(false);
    expect(adminSectionListsPatients('existing')).toBe(false);
    expect(adminSectionListsPatients(null)).toBe(false);
    // The ids are the admin dashboard's own section ids, each with a view.
    const views = read('components/admin/sectionComponents.tsx');
    for (const id of ADMIN_SECTIONS_WITH_PATIENT_NAMES) {
      expect(views).toMatch(new RegExp(`^  ${id}: \\{ icon: `, 'm'));
    }
  });
});

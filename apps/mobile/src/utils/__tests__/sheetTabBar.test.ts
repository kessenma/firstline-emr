import { sheetHidesTabBar } from '../sheetTabBar';

describe('sheetHidesTabBar', () => {
  test('every sheet: hidden only at full-screen', () => {
    expect([-1, 0, 1, 2, 3].map((i) => sheetHidesTabBar(i, false))).toEqual([false, false, false, true, false]);
  });

  test('a form sheet that asks: hidden whenever open and not minimized, keyboard included', () => {
    expect([-1, 0, 1, 2, 3].map((i) => sheetHidesTabBar(i, true))).toEqual([false, false, true, true, true]);
  });
});

// P4-SHEETS (Kyle: "Yes, all form sheets"): every sheet with a form keeps the tab bar off its
// buttons. A new form sheet goes on this list.
describe('form sheets hide the tab bar while open', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs') as typeof import('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path') as typeof import('path');
  const SRC = path.join(__dirname, '..', '..');
  const FORM_SHEETS: Array<[file: string, sheets: number]> = [
    ['components/patient-chart/notes/NoteCreationSheet.tsx', 1],
    ['components/patient-chart/medications/RxOrderCreationSheet.tsx', 1],
    ['components/patient-chart/medications/MedOrderCreationSheet.tsx', 1],
    ['components/patient-chart/clinical-lists/ListItemFormSheet.tsx', 1],
    ['components/patient-chart/visits/VitalsFormSheet.tsx', 1],
    ['components/patient-chart/PatientChartDashboardView.tsx', 1], // patient info edit
    ['components/patient-chart/SendPatientSheet.tsx', 1],
    ['components/patient-chart/RequestChartAccessSheet.tsx', 1],
    ['components/PatientMobileActions.tsx', 2], // patient notes, join care team
    ['components/create-patient/CreatePatientSheet.tsx', 1],
    ['components/form/MultiSelectSheet.tsx', 1],
    ['components/admin/sections/userFeedback/UserFeedbackView.tsx', 1],
    ['screens/user-profile/components/FeedbackSheet.tsx', 1],
    ['screens/user-profile/components/TotpManagementSheet.tsx', 1],
    ['screens/user-profile/components/MissionEnrollmentSheet.tsx', 1],
    ['screens/user-profile/components/MedicalLicenseUploadSheet.tsx', 1],
    ['screens/forgot-password/ForgotPasswordSheet.tsx', 1],
  ];

  test.each(FORM_SHEETS)('%s', (file, sheets) => {
    const source = fs.readFileSync(path.join(SRC, file), 'utf8');
    expect(source.match(/\bhideTabBarWhileOpen\b/g)?.length ?? 0).toBe(sheets);
  });
});

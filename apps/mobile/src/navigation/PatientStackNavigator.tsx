// apps/mobile/src/navigation/PatientStackNavigator.tsx
import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { useThemeColors } from '../contexts/ThemeContext';
import PatientDashboardScreen from '../screens/PatientDashboardScreen';
import PatientChartScreen from '../screens/PatientChartScreen';
// The anesthesia record (a Beta feature). Reached only from the bar on the patient chart, which
// shows while the organization has the feature switched on; each screen checks the gate again.
import AnesthesiaStartScreen from '../screens/anesthesia/AnesthesiaStartScreen';
import ShortCaseScreen from '../screens/anesthesia/ShortCaseScreen';
import AnesthesiaAssessmentScreen from '../screens/anesthesia/AnesthesiaAssessmentScreen';
import AnesthesiaCaseScreen from '../screens/anesthesia/AnesthesiaCaseScreen';
import AnesthesiaCasesScreen from '../screens/anesthesia/AnesthesiaCasesScreen';
import AnesthesiaLimitsScreen from '../screens/anesthesia/AnesthesiaLimitsScreen';
import MissionAnesthesiaSettingsScreen from '../screens/anesthesia/MissionAnesthesiaSettingsScreen';
import MissionDrugsScreen from '../screens/anesthesia/MissionDrugsScreen';
// My cases (not Beta: docs/features/my-cases D15).
import MyCasesScreen from '../screens/my-cases/MyCasesScreen';
import TheatreListScreen from '../screens/my-cases/TheatreListScreen';
import { typeStyles } from '../theme/typography';
// The organization modules seam (docs/features/org-modules/README.md, D10): each screen of the
// surgery module draws only while the module is on, and the "switched off" screen otherwise, so
// a deep link, a notice or a tile left on screen can't open it. The anesthesia record needs
// surgery: its screens are gated on surgery here and check their own Beta switch inside
// (anesthesiaScreen.tsx), with the sentence they always had.
import { ModuleOffRoute, moduleScreen } from '../components/modules/ModuleOffScreen';
import { SURGERY_MODULE, type ModuleKey } from '../hooks/useModule';

const AnesthesiaStartGated = moduleScreen(SURGERY_MODULE, AnesthesiaStartScreen);
const AnesthesiaShortCaseGated = moduleScreen(SURGERY_MODULE, ShortCaseScreen);
const AnesthesiaAssessmentGated = moduleScreen(SURGERY_MODULE, AnesthesiaAssessmentScreen);
const AnesthesiaCaseGated = moduleScreen(SURGERY_MODULE, AnesthesiaCaseScreen);
const AnesthesiaCasesGated = moduleScreen(SURGERY_MODULE, AnesthesiaCasesScreen);
const AnesthesiaLimitsGated = moduleScreen(SURGERY_MODULE, AnesthesiaLimitsScreen);
const AnesthesiaSettingsGated = moduleScreen(SURGERY_MODULE, MissionAnesthesiaSettingsScreen);
const MissionDrugsGated = moduleScreen(SURGERY_MODULE, MissionDrugsScreen);
const MyCasesGated = moduleScreen(SURGERY_MODULE, MyCasesScreen);
const TheatreListGated = moduleScreen(SURGERY_MODULE, TheatreListScreen);

export type PatientStackParamList = {
  PatientDashboard: undefined;
  /**
   * `initialTab`: the chart tab to open (a notice's `?section=`); `fromNotification`: Back
   * returns to the Notifications tab (notification taps D7); `returnTo`: a tab to go to on Back.
   */
  PatientChart: { patientId: string; initialTab?: string; fromNotification?: boolean; returnTo?: string };
  AnesthesiaStart: { patientId: string };
  /** Starts a short case on one patient (anesthesia work outside an operation). It opens as AnesthesiaCase. */
  AnesthesiaShortCase: { patientId: string };
  /** The assessment before anesthesia of one patient: the marks, the newest one, the form. */
  AnesthesiaAssessment: { patientId: string };
  AnesthesiaCase: { caseId: string };
  /** One patient's cases, or every case on this phone without a patient. */
  AnesthesiaCases: { patientId?: string } | undefined;
  AnesthesiaLimits: undefined;
  /**
   * A mission's Anesthesia settings (`missionId` null: an organization that keeps no missions).
   * `fromNotification`: Back returns to the Notifications tab; `returnTo`: a tab to go to on Back.
   */
  AnesthesiaSettings: { missionId: string | null; fromNotification?: boolean; returnTo?: string };
  /** A mission's drugs sheet (`missionId` null: an organization that keeps no missions). */
  MissionDrugs: { missionId: string | null };
  /** My cases (docs/features/my-cases): today by default; `day` opens that day's view. */
  MyCases: { day?: string; fromNotification?: boolean } | undefined;
  /** A mission's Theatre list on a day (default: today, or tomorrow from the evening reminder). */
  TheatreList: { missionId: string | null; day?: string; fromNotification?: boolean };
  /** A notice of a switched-off module (utils/notifications/target.ts): the sentence and Back. */
  ModuleOff: { module: ModuleKey; fromNotification?: boolean };
};

const Stack = createStackNavigator<PatientStackParamList>();

interface PatientStackNavigatorProps {}

export function PatientStackNavigator({}: PatientStackNavigatorProps) {
  const colors = useThemeColors();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        headerTintColor: colors.text,
        headerTitleStyle: {
          fontSize: typeStyles.sectionTitle.fontSize,
          fontFamily: typeStyles.sectionTitle.fontFamily,
          fontWeight: typeStyles.sectionTitle.fontWeight,
        },
        headerLeftContainerStyle: {
          paddingLeft: 16,
        },
      }}
    >
      <Stack.Screen
        name="PatientDashboard"
        component={PatientDashboardScreen}
        options={{
          title: 'Patient Dashboard',
          headerShown: false, // Hide header for dashboard - it has its own header
        }}
      />

      <Stack.Screen
        name="PatientChart"
        component={PatientChartScreen}
        // One screen per patient. Without an id, opening patient B while A's chart is on top
        // (a notification, a push, the Sync sheet, a deep link) only swapped the params, so
        // A's open edit form, photos and drafts stayed on screen and could be saved into B.
        getId={({ params }) => params?.patientId}
        options={{
          headerShown: false,
        }}
      />

      <Stack.Screen name="AnesthesiaStart" component={AnesthesiaStartGated} options={{ headerShown: false }} />
      <Stack.Screen name="AnesthesiaShortCase" component={AnesthesiaShortCaseGated} options={{ headerShown: false }} />
      <Stack.Screen name="AnesthesiaAssessment" component={AnesthesiaAssessmentGated} options={{ headerShown: false }} />
      <Stack.Screen name="AnesthesiaCase" component={AnesthesiaCaseGated} options={{ headerShown: false }} />
      <Stack.Screen name="AnesthesiaCases" component={AnesthesiaCasesGated} options={{ headerShown: false }} />
      <Stack.Screen name="AnesthesiaLimits" component={AnesthesiaLimitsGated} options={{ headerShown: false }} />
      <Stack.Screen name="AnesthesiaSettings" component={AnesthesiaSettingsGated} options={{ headerShown: false }} />
      <Stack.Screen name="MissionDrugs" component={MissionDrugsGated} options={{ headerShown: false }} />
      <Stack.Screen name="MyCases" component={MyCasesGated} options={{ headerShown: false }} />
      <Stack.Screen name="TheatreList" component={TheatreListGated} options={{ headerShown: false }} />
      <Stack.Screen name="ModuleOff" component={ModuleOffRoute} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}

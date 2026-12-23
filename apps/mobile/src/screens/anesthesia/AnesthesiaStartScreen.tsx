// apps/mobile/src/screens/anesthesia/AnesthesiaStartScreen.tsx
// "Start a case" on one patient. Reached from the bar on the patient chart, which only shows
// while the organization has the anesthesia record switched on.
import React from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { StartCaseView } from '../../components/patient-chart/anesthesia/StartCaseView';
import { useAnesthesiaLists, useChartFacts, useStaffDirectory } from '../../hooks/useAnesthesiaCase';
import { startCase } from '../../services/anesthesiaCases';
import { AnesthesiaScreen, useHideTabBar, useNow } from './anesthesiaScreen';
import { useSecureScreen } from '../../hooks/useSecureScreen';

const StartBody: React.FC<{ patientId: string }> = ({ patientId }) => {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const nowMs = useNow(30_000);
  const facts = useChartFacts(patientId);
  const directory = useStaffDirectory();
  const lists = useAnesthesiaLists();
  return (
    <StartCaseView
      facts={facts}
      nowMs={nowMs}
      directory={directory}
      lists={lists}
      onCancel={() => navigation.goBack()}
      onStart={async (value) => {
        const caseId = await startCase(patientId, value);
        navigation.replace('AnesthesiaCase', { caseId });
      }}
    />
  );
};

export default function AnesthesiaStartScreen() {
  // Shows the patient's initials, weight and allergies, like the case list.
  useSecureScreen();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaStart'>>();
  const { patientId } = route.params;
  useHideTabBar();
  return (
    <AnesthesiaScreen onBack={() => navigation.goBack()}>{() => <StartBody patientId={patientId} />}</AnesthesiaScreen>
  );
}

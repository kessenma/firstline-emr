// apps/mobile/src/screens/anesthesia/AnesthesiaStartScreen.tsx
// "Start a case" on one patient. Reached from the bar on the patient chart, which only shows
// while the organization has the anesthesia record switched on.
import React from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { StartCaseView } from '../../components/patient-chart/anesthesia/StartCaseView';
import { useAnesthesiaLists, useCaseMissionChoice, useChartFacts, useStaffDirectory } from '../../hooks/useAnesthesiaCase';
import { startCase } from '../../services/anesthesiaCases';
import { AnesthesiaScreen, useHideTabBar, useNow } from './anesthesiaScreen';
import { useSecureScreen } from '../../hooks/useSecureScreen';

const StartBody: React.FC<{ patientId: string }> = ({ patientId }) => {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const nowMs = useNow(30_000);
  const facts = useChartFacts(patientId);
  const directory = useStaffDirectory();
  const lists = useAnesthesiaLists();
  // The mission the patient is planned on, or the person's pick, from the rows on this phone.
  const mission = useCaseMissionChoice(patientId);
  // The phone's own tables answer within a moment. Until they have, no form: a question about
  // the mission must not appear (or go) under a finger already on the form.
  if (!mission.ready) return null;
  return (
    <StartCaseView
      facts={facts}
      nowMs={nowMs}
      directory={directory}
      lists={lists}
      mission={mission.choice}
      onCancel={() => navigation.goBack()}
      onStart={async (value, missionId) => {
        const caseId = await startCase(patientId, value, missionId);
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

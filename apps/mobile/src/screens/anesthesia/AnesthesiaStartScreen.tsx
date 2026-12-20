// apps/mobile/src/screens/anesthesia/AnesthesiaStartScreen.tsx
// "Start a case" on one patient (anesthesia prototype, Phase 0). Reached from the bar on the
// patient chart, which only shows while the device setting is on.
import React from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { StartCaseView } from '../../components/patient-chart/anesthesia/StartCaseView';
import { useChartFacts, useStaffDirectory } from '../../hooks/useAnesthesiaCase';
import { startCase } from '../../services/anesthesiaCases';
import { PrototypeScreen, useHideTabBar, useNow } from './prototypeScreen';

export default function AnesthesiaStartScreen() {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaStart'>>();
  const { patientId } = route.params;
  useHideTabBar();
  const nowMs = useNow(30_000);
  const facts = useChartFacts(patientId);
  const directory = useStaffDirectory();

  return (
    <PrototypeScreen onBack={() => navigation.goBack()}>
      <StartCaseView
        facts={facts}
        nowMs={nowMs}
        directory={directory}
        onCancel={() => navigation.goBack()}
        onStart={async (value) => {
          const caseId = await startCase(patientId, value);
          navigation.replace('AnesthesiaCase', { caseId });
        }}
      />
    </PrototypeScreen>
  );
}

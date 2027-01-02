// apps/mobile/src/screens/anesthesia/AnesthesiaAssessmentScreen.tsx
// "Before: assessment" on one patient: the two marks before surgery, the newest assessment and
// the form to write or correct one. Reached from the bar on the patient chart, which only shows
// while the organization has the anesthesia record switched on. With the record off the frame
// (anesthesiaScreen.tsx) draws its one sentence and the body below is never mounted, so no
// query and no request runs.
import React, { useCallback, useState } from 'react';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { canWriteAnesthesia, chartWeightLine } from '@firstline/shared/anesthesia';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { AssessmentPage } from '../../components/patient-chart/anesthesia/assessment/AssessmentPage';
import { useAuth } from '../../contexts/AuthContext';
import { useClearanceMarks, usePatientAssessments, useTriageMark } from '../../hooks/useAnesthesiaAssessments';
import { useChartFacts } from '../../hooks/useAnesthesiaCase';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { saveAssessment, sendUnsentAgain } from '../../services/anesthesiaCases';
import { triageMarkOffered } from '../../utils/anesthesia/assessment';
import { screenReader } from '../../utils/anesthesia/reader';
import { AnesthesiaScreen, useHideTabBar } from './anesthesiaScreen';

const AssessmentBody: React.FC<{ patientId: string }> = ({ patientId }) => {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const { user } = useAuth();
  // Each time the screen comes to the front the marks are read from the server again.
  const [visit, setVisit] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setVisit((v) => v + 1);
    }, []),
  );
  const assessments = usePatientAssessments(patientId);
  const marks = useClearanceMarks(patientId, assessments, { visit });
  // After a save the box is read from the server again, like a new visit of the screen.
  const readAgain = useCallback(() => setVisit((v) => v + 1), []);
  const triage = useTriageMark(patientId, readAgain);
  const facts = useChartFacts(patientId);
  return (
    <AssessmentPage
      loading={assessments.loading}
      rows={assessments.rows}
      held={assessments.held}
      marks={marks}
      triage={{ offered: triageMarkOffered(marks, user?.accountType, user?.isAdmin), busy: triage.busy, problem: triage.problem, onMark: triage.mark }}
      mayWrite={canWriteAnesthesia(user?.accountType)}
      weightLine={chartWeightLine(facts.weight, screenReader())}
      allergyLine={facts.allergies}
      onBack={() => navigation.goBack()}
      onSave={async (draft, replaces) => {
        const saved = await saveAssessment(
          patientId,
          draft,
          replaces ? { id: replaces.id, caseId: replaces.caseId, held: assessments.held.get(replaces.id) ?? null } : null,
        );
        return saved.ok ? { ok: true } : saved;
      }}
      onSendAgain={async (change) => {
        await sendUnsentAgain([change]);
      }}
    />
  );
};

export default function AnesthesiaAssessmentScreen() {
  // Shows the patient's weight, allergies and history: no screenshots while it is in view,
  // when the organization blocks them.
  useSecureScreen();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaAssessment'>>();
  const { patientId } = route.params;
  useHideTabBar();
  return (
    <AnesthesiaScreen onBack={() => navigation.goBack()}>{() => <AssessmentBody patientId={patientId} />}</AnesthesiaScreen>
  );
}

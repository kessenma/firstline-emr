// apps/mobile/src/screens/anesthesia/AnesthesiaCaseScreen.tsx
// One case of the anesthesia prototype (Phase 0): the "now" view, the page, the summary and, in
// a surgeon-led case, the watcher's screen. The forms (round, dose, fluid, note, checklist
// pause) open as full-height panels inside this screen rather than bottom sheets, so nothing
// can be swiped away by accident and every control is a plain, large target.
//
// All reads come from the local-only tables through hooks/useAnesthesiaCase; all writes go
// through services/anesthesiaCases. Nothing here talks to a server.
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/Tabs';
import { ChecklistPanel } from '../../components/patient-chart/anesthesia/ChecklistPanel';
import { DosePanel } from '../../components/patient-chart/anesthesia/DosePanel';
import { FluidPanel, NotePanel } from '../../components/patient-chart/anesthesia/FluidNotePanels';
import { NowView } from '../../components/patient-chart/anesthesia/NowView';
import { PageView } from '../../components/patient-chart/anesthesia/PageView';
import { RoundPanel } from '../../components/patient-chart/anesthesia/RoundPanel';
import { SummaryView } from '../../components/patient-chart/anesthesia/SummaryView';
import { WatcherView } from '../../components/patient-chart/anesthesia/WatcherView';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaCase, useChartFacts } from '../../hooks/useAnesthesiaCase';
import { useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import {
  addDose,
  addEvent,
  addFluid,
  addRound,
  saveChecklistPause,
  setSkippedSteps,
  signCase,
  strikeEntry,
} from '../../services/anesthesiaCases';
import { spacing, typography } from '../../utils/theme';
import { templateByKey, TEMPLATES } from '../../utils/anesthesia/catalog';
import { isPause, withSkipped } from '../../utils/anesthesia/steps';
import type { PauseKey, StepKind } from '../../utils/anesthesia/types';
import { PrototypeScreen, useHideTabBar, useNow } from './prototypeScreen';

type View_ = 'watcher' | 'now' | 'page' | 'summary';

type OpenPanel =
  | { kind: 'round' }
  | { kind: 'dose'; drugKey: string | null; readBack: boolean }
  | { kind: 'fluid' }
  | { kind: 'note' }
  | { kind: 'checklist'; pause: PauseKey; minutesAgo: number };

export default function AnesthesiaCaseScreen() {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaCase'>>();
  const { caseId } = route.params;
  const colors = useThemeColors();
  useHideTabBar();
  const nowMs = useNow(1000);
  const { anesCase, staff, record, loading } = useAnesthesiaCase(caseId);
  const facts = useChartFacts(anesCase?.patientId);
  // The table of local anesthetic limits a clinician chose in the prototype's settings, if any.
  const { table: limitTable } = useLimitSettings();
  const [view, setView] = useState<View_ | null>(null);
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const back = () => navigation.goBack();

  if (!anesCase) {
    return (
      <PrototypeScreen onBack={back}>
        <View style={styles.center}>
          <Text style={[styles.message, { color: colors.text }]}>
            {loading ? 'Opening the case…' : 'This case is not on this phone.'}
          </Text>
        </View>
      </PrototypeScreen>
    );
  }

  const template = templateByKey(anesCase.templateKey) ?? TEMPLATES[0];
  const surgeonLed = anesCase.staffingMode === 'surgeon_led';
  const signed = anesCase.status === 'signed';
  const current: View_ = view ?? (signed ? 'summary' : surgeonLed ? 'watcher' : 'now');
  const surgeonName = staff.find((s) => s.role === 'surgeon')?.name ?? null;
  const close = () => setPanel(null);

  /** Runs a write; a failure shows as a line under the tabs instead of being lost. */
  const guard = async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    }
  };

  const onStep = (step: StepKind, happenedAtMs: number) => {
    if (isPause(step)) {
      setPanel({ kind: 'checklist', pause: step, minutesAgo: Math.max(0, Math.round((nowMs - happenedAtMs) / 60_000)) });
      return;
    }
    void guard(() => addEvent(caseId, step, happenedAtMs));
  };

  if (panel) {
    return (
      <PrototypeScreen onBack={back}>
        {panel.kind === 'round' ? (
          <RoundPanel
            anesCase={anesCase}
            record={record}
            nowMs={nowMs}
            onClose={close}
            onSave={async (values, at) => {
              await addRound(caseId, values, at);
              close();
            }}
          />
        ) : panel.kind === 'dose' ? (
          <DosePanel
            template={template}
            record={record}
            facts={facts}
            nowMs={nowMs}
            initialDrugKey={panel.drugKey}
            readBack={panel.readBack}
            calledOutBy={panel.readBack ? surgeonName : null}
            limitTable={limitTable}
            onClose={close}
            onSave={async (value, at) => {
              await addDose(caseId, value, at);
              close();
            }}
          />
        ) : panel.kind === 'fluid' ? (
          <FluidPanel
            record={record}
            nowMs={nowMs}
            onClose={close}
            onSave={async (value, at) => {
              await addFluid(caseId, value, at);
              close();
            }}
          />
        ) : panel.kind === 'note' ? (
          <NotePanel
            nowMs={nowMs}
            onClose={close}
            onSave={async (text, at) => {
              await addEvent(caseId, 'note', at, text);
              close();
            }}
          />
        ) : (
          <ChecklistPanel
            pauseKey={panel.pause}
            nowMs={nowMs}
            initialMinutesAgo={panel.minutesAgo}
            onClose={close}
            onSave={async (answers, at) => {
              await saveChecklistPause(caseId, panel.pause, answers, at);
              close();
            }}
          />
        )}
      </PrototypeScreen>
    );
  }

  const tabs: { key: View_; label: string }[] = [
    ...(surgeonLed ? [{ key: 'watcher' as const, label: 'Watcher' }] : []),
    { key: 'now', label: 'Now' },
    { key: 'page', label: 'Page' },
    { key: 'summary', label: 'Summary' },
  ];

  return (
    <PrototypeScreen onBack={back}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={28} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {`${facts.initials} · ${anesCase.operation}`}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {signed ? 'Signed on this phone' : 'During'}
          </Text>
        </View>
      </View>

      <Tabs value={current} onValueChange={(v) => setView(v as View_)} variant="underline">
        <TabsList>
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key} style={styles.tab}>
              <Text
                style={[
                  styles.tabText,
                  { color: current === t.key ? colors.text : colors.textSecondary },
                  current === t.key && styles.tabTextActive,
                ]}
                accessibilityLabel={`${t.label} tab`}
              >
                {t.label}
              </Text>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {error ? (
        <Text style={[styles.error, { color: colors.text, borderColor: colors.borderStrong }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <View style={styles.body}>
        {current === 'watcher' ? (
          <WatcherView
            anesCase={anesCase}
            template={template}
            record={record}
            facts={facts}
            nowMs={nowMs}
            readOnly={signed}
            limitTable={limitTable}
            onRound={() => setPanel({ kind: 'round' })}
            onDose={(drugKey) => setPanel({ kind: 'dose', drugKey, readBack: true })}
            onCallForHelp={() => void guard(() => addEvent(caseId, 'help_called', Date.now()))}
          />
        ) : current === 'now' ? (
          <NowView
            anesCase={anesCase}
            template={template}
            record={record}
            facts={facts}
            nowMs={nowMs}
            readOnly={signed}
            limitTable={limitTable}
            onOpenPanel={(kind) =>
              setPanel(kind === 'dose' ? { kind: 'dose', drugKey: null, readBack: false } : { kind })
            }
            onStep={onStep}
            onSkip={(step) => void guard(() => setSkippedSteps(caseId, withSkipped(anesCase.skippedSteps, step)))}
          />
        ) : current === 'page' ? (
          <PageView record={record} nowMs={nowMs} />
        ) : (
          <SummaryView
            anesCase={anesCase}
            template={template}
            staff={staff}
            record={record}
            facts={facts}
            nowMs={nowMs}
            limitTable={limitTable}
            onStrike={(line) => strikeEntry(line.table, { id: line.id, status: line.struck ? 'entered_in_error' : 'final' }, signed)}
            onSign={() => signCase(caseId)}
          />
        )}
      </View>
    </PrototypeScreen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  message: {
    fontSize: typography.fontSize.md,
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  subtitle: {
    fontSize: typography.fontSize.base,
  },
  tab: {
    minHeight: 48,
  },
  tabText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
  },
  tabTextActive: {
    fontWeight: typography.fontWeight.bold,
  },
  error: {
    fontSize: typography.fontSize.md,
    borderWidth: 1,
    margin: spacing.md,
    padding: spacing.md,
  },
  body: {
    flex: 1,
  },
});

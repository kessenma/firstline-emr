// Docs: https://docs.firstline.care/clinicians/anesthesia/short-cases/
// apps/mobile/src/screens/anesthesia/ShortCaseScreen.tsx
// The short case (round 2, plan D9): anesthesia work outside an operation (a sedation, a block,
// local only) on ONE screen. Two parts live here.
//
// - The screen "Short case", reached from the bar on a patient chart: what it is for, where, and
//   the start time the person confirms. Starting writes the case and that one time, nothing
//   else, and opens the case.
// - `ShortCaseView`: what an open short case shows instead of a full case's tabs. The case
//   screen (AnesthesiaCaseScreen) draws it for every case whose kind is short, so a short case
//   lands here from wherever a case is opened. It is the record read top to bottom with the
//   buttons to chart: the Emergency manual row first (it scrolls away with the rest, nothing
//   here is fixed), kind and place, doses, drips, an optional round, a note, the short Missing
//   list, Finish and Sign record. No template picker, no question about equipment, no checklist.
//
// Nothing here proposes a dose, a rate or a total; nothing sounds, and nothing is coloured or
// sorted by a reading. The forms are the ones a full case uses (a dose is still one tap), and a
// wrong entry is struck, never deleted. The kinds and the short Missing list are the shared
// draft, marked "Draft, not yet checked by a clinician".
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { backTimed, stepTimes, toMs, type CaseInfusionStep, type CaseRecord, type LimitTable } from '@firstline/shared/anesthesia';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { Turned } from '../../i18n/Turned';
import { scrollsUpright } from '../../i18n/neverMirrors';
import { useThemeColors } from '../../contexts/ThemeContext';
import { EmergencyManualEntry } from '../../components/patient-chart/anesthesia/EmergencyManualEntry';
import { RunningDrips } from '../../components/patient-chart/anesthesia/RunningDrips';
import { BetaBadge, BigButton, ChoiceChips, Notes, SectionLabel, TimeChoice } from '../../components/patient-chart/anesthesia/parts';
import { useChartFacts } from '../../hooks/useAnesthesiaCase';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { startShortCase } from '../../services/anesthesiaCases';
import { weightLine } from '../../utils/anesthesia/chartFacts';
import { said } from '../../utils/anesthesia/reader';
import type { PhoneCase } from '../../utils/anesthesia/rows';
import {
  SHORT_CASE_ABOUT,
  SHORT_CASE_TITLE,
  SHORT_FINISH_BUTTON,
  SHORT_FINISH_HINT,
  SHORT_KIND_FIXED,
  SHORT_KIND_QUESTION,
  SHORT_LIMIT_NOTE,
  SHORT_START_BUTTON,
  SHORT_START_HINT,
  SHORT_START_LABEL,
  SHORT_WHERE_HINT,
  SHORT_WHERE_LABEL,
  SHORT_WHERE_MAX,
  emptyShortStart,
  readShortStart,
  shortCaseModel,
  shortKindChoices,
  shortKindsDraftLine,
  type ShortCaseModel,
  type ShortStartDraft,
} from '../../utils/anesthesia/shortCase';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { AnesthesiaScreen, useHideTabBar, useNow } from './anesthesiaScreen';

// --- The open short case ---

/** What the short case hands the record's view: its facts and list, its buttons, its Finish. */
export interface ShortCaseParts {
  short: Pick<ShortCaseModel, 'facts' | 'missing'>;
  actions: React.ReactNode;
  beforeSign: React.ReactNode;
}

export const ShortCaseView: React.FC<{
  anesCase: PhoneCase;
  record: CaseRecord;
  /** Every drip entry of the case, struck ones included. */
  infusionSteps: readonly CaseInfusionStep[];
  nowMs: number;
  /** False while someone else charts, or for an account that may only read. */
  canChart: boolean;
  /** The chosen table of local anesthetic limits; null: no limit check, and no sentence about it. */
  limitTable: LimitTable | null;
  onDose: () => void;
  onDrip: () => void;
  onRound: () => void;
  onNote: () => void;
  /** Charts the end time at `happenedAtMs`. */
  onFinish: (happenedAtMs: number) => void;
  onDripRate: (infusionId: string) => void;
  onDripStop: (infusionId: string) => void;
  /** Draws the record with these parts in it (the case screen hands in its summary). */
  children: (parts: ShortCaseParts) => React.ReactNode;
}> = ({ anesCase, record, infusionSteps, nowMs, canChart, limitTable, onDose, onDrip, onRound, onNote, onFinish, onDripRate, onDripStop, children }) => {
  const colors = useThemeColors();
  const [minutesAgo, setMinutesAgo] = useState(0);
  const model = shortCaseModel(anesCase, record, infusionSteps);
  const signed = anesCase.status === 'signed';
  // Entries are added here until the record is signed; after that only a late note, below.
  const charts = canChart && !signed;
  const startMs = toMs(stepTimes(record).anesthesia_start);

  const actions = (
    <>
      <RunningDrips steps={infusionSteps} nowMs={nowMs} canChart={charts} onNewRate={onDripRate} onStop={onDripStop} />
      {charts ? (
        <View style={styles.actions} testID="anesthesia-short-actions">
          <View style={styles.actionRow}>
            <BigButton label="Dose" onPress={onDose} style={styles.action} testID="anesthesia-short-dose" />
            <BigButton label="Start a drip" variant="outline" onPress={onDrip} style={styles.action} testID="anesthesia-short-drip" />
          </View>
          <View style={styles.actionRow}>
            <BigButton label="Round" variant="outline" onPress={onRound} style={styles.action} testID="anesthesia-short-round" />
            <BigButton label="Note" variant="outline" onPress={onNote} style={styles.action} testID="anesthesia-short-note" />
          </View>
        </View>
      ) : null}
      {limitTable ? (
        <Text style={[styles.small, { color: colors.textSecondary }]} testID="anesthesia-short-limit-note">{said(SHORT_LIMIT_NOTE)}</Text>
      ) : null}
    </>
  );

  const beforeSign =
    charts && !model.finished ? (
      <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="anesthesia-short-finish-box">
        <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
        <BigButton
          label={said(SHORT_FINISH_BUTTON)}
          onPress={() => {
            // Never before the charted start.
            onFinish(backTimed(nowMs, minutesAgo, startMs));
            setMinutesAgo(0);
          }}
          testID="anesthesia-short-finish"
        />
        <Text style={[styles.small, { color: colors.textSecondary }]}>{said(SHORT_FINISH_HINT)}</Text>
      </View>
    ) : null;

  return <>{children({ short: { facts: model.facts, missing: model.missing }, actions, beforeSign })}</>;
};

// --- Starting one ---

const StartBody: React.FC<{ patientId: string }> = ({ patientId }) => {
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const colors = useThemeColors();
  const nowMs = useNow(30_000);
  const facts = useChartFacts(patientId);
  const [draft, setDraft] = useState<ShortStartDraft>(emptyShortStart);
  const [minutesAgo, setMinutesAgo] = useState(0);
  // Kept as the English constant or as the database's own words; drawn in the screen's language.
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const start = async () => {
    const read = readShortStart(draft);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    setError(null);
    setStarting(true);
    try {
      const caseId = await startShortCase(patientId, read.value, backTimed(nowMs, minutesAgo));
      navigation.replace('AnesthesiaCase', { caseId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setStarting(false);
    }
  };

  const upright = scrollsUpright();
  return (
    <>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Turned><ChevronLeft size={28} color={colors.text} /></Turned>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{said(SHORT_CASE_TITLE)}</Text>
        <BetaBadge testID="anesthesia-short-start-badge" />
      </View>
      <ScrollView
        // Right to left, a mirrored scroll view loses its content after a redraw (i18n/neverMirrors.ts).
        style={upright?.outer}
        contentContainerStyle={upright ? [styles.content, upright.inner] : styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        testID="anesthesia-short-start"
      >
        <EmergencyManualEntry row testID="anesthesia-short-start-emergency-manual" />
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.main, { color: colors.text }]}>{`${facts.initials} · ${weightLine(facts.weight, nowMs)}`}</Text>
          <Text style={[styles.text, { color: colors.text }]}>{facts.allergies}</Text>
          <Text style={[styles.small, { color: colors.textSecondary }]}>{said(SHORT_CASE_ABOUT)}</Text>
        </View>

        <SectionLabel hint={shortKindsDraftLine()}>{said(SHORT_KIND_QUESTION)}</SectionLabel>
        <ChoiceChips
          options={shortKindChoices()}
          value={draft.shortKind}
          onChange={(shortKind) => {
            setDraft((d) => ({ ...d, shortKind }));
            setError(null);
          }}
        />
        <Text style={[styles.small, { color: colors.textSecondary }]}>{said(SHORT_KIND_FIXED)}</Text>

        <SectionLabel hint={said(SHORT_WHERE_HINT)}>{said(SHORT_WHERE_LABEL)}</SectionLabel>
        <TextInput
          style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
          value={draft.where}
          onChangeText={(where) => setDraft((d) => ({ ...d, where }))}
          maxLength={SHORT_WHERE_MAX}
          accessibilityLabel={said(SHORT_WHERE_LABEL)}
          autoCorrect={false}
          testID="anesthesia-short-where"
        />

        <SectionLabel hint={said(SHORT_START_HINT)}>{said(SHORT_START_LABEL)}</SectionLabel>
        <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />

        <Notes lines={error ? [said(error)] : []} tone="error" testID="anesthesia-short-start-error" />
        <BigButton label={said(SHORT_START_BUTTON)} onPress={() => void start()} disabled={starting} testID="anesthesia-short-start-button" />
      </ScrollView>
    </>
  );
};

export default function ShortCaseScreen() {
  // Shows the patient's initials, weight and allergies, like the start of a full case.
  useSecureScreen();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaShortCase'>>();
  const { patientId } = route.params;
  useHideTabBar();
  return (
    <AnesthesiaScreen onBack={() => navigation.goBack()}>{() => <StartBody patientId={patientId} />}</AnesthesiaScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flexShrink: 1,
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  main: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.md,
    minHeight: 48,
  },
  actions: {
    gap: spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  action: {
    flex: 1,
  },
});

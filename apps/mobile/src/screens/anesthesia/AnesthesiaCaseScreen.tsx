// Docs: https://docs.firstline.care/clinicians/anesthesia/during/
// apps/mobile/src/screens/anesthesia/AnesthesiaCaseScreen.tsx
// One case of the anesthesia record: the "now" view, the page, the After tab, the summary and,
// in a surgeon-led case, the watcher's screen. The forms (round, dose, fluid, note, checklist
// pause, controlled-drug log, handover) open as full-height panels inside this screen rather
// than bottom sheets, so nothing can be swiped away by accident and every control is a plain,
// large target.
//
// Reads come from the synced tables through hooks/useAnesthesiaCase; writes go through
// services/anesthesiaCases into the local database and are uploaded from there
// (docs/features/anesthesia/contract.md). One person charts a case on one device at a time
// (plan D2): while someone else charts, this screen only reads, until "Take over charting".
import React, { useEffect, useMemo, useRef, useState } from 'react';
// `shown` is a local name in this screen: the label helper comes in under another name.
import { shown as inLanguage } from '../../i18n/words';
import { t as say } from '@firstline/shared/i18n';
import { recordWord, said } from '../../utils/anesthesia/reader';
import { Turned } from '../../i18n/Turned';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/Tabs';
import { AfterView } from '../../components/patient-chart/anesthesia/AfterView';
import { ChartingAsBar, ChartingBar, HandoverPanel, TakeOverDialog } from '../../components/patient-chart/anesthesia/ChartingParts';
import { ChecklistPanel } from '../../components/patient-chart/anesthesia/ChecklistPanel';
import { ControlledDrugPanel } from '../../components/patient-chart/anesthesia/ControlledDrugPanel';
import { DosePanel } from '../../components/patient-chart/anesthesia/DosePanel';
import { EmergencyManualPage } from '../../components/patient-chart/anesthesia/EmergencyManualEntry';
import { FluidPanel, NotePanel } from '../../components/patient-chart/anesthesia/FluidNotePanels';
import { HandoffPanel } from '../../components/patient-chart/anesthesia/HandoffPanel';
import { InfusionPanel, type DripPanelMode } from '../../components/patient-chart/anesthesia/InfusionPanel';
import { NowView } from '../../components/patient-chart/anesthesia/NowView';
import { PageView } from '../../components/patient-chart/anesthesia/PageView';
import { PaperPagePanel } from '../../components/patient-chart/anesthesia/PaperPagePanel';
import { useUnsavedBack } from '../../components/patient-chart/anesthesia/parts';
import { RoundPanel } from '../../components/patient-chart/anesthesia/RoundPanel';
import { SummaryView } from '../../components/patient-chart/anesthesia/SummaryView';
import { WatcherView } from '../../components/patient-chart/anesthesia/WatcherView';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import {
  useAnesthesiaCase,
  useAnesthesiaLists,
  useCaseMissionSettings,
  useChartFacts,
  useCurrentAuthor,
  useStaffDirectory,
} from '../../hooks/useAnesthesiaCase';
import { useKeyFactsLine } from '../../hooks/useAnesthesiaReadOnly';
import { useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import { useLeadLabels, useMissionMarkers } from '../../hooks/useLeadLabels';
import {
  addControlledDrug,
  addDose,
  addEvent,
  addFluid,
  addHandoff,
  addInfusionStep,
  addRecoveryNote,
  addRound,
  handOverCharting,
  saveChecklistPause,
  sendUnsentAgain,
  setSkippedSteps,
  signCase,
  strikeEntry,
  takeCharting,
  type Replaces,
} from '../../services/anesthesiaCases';
import { afterHandoverLine, chartingAsLine, chartingView, lastChartingChange } from '../../utils/anesthesia/charting';
import { emptyRecoveryNote, type RecoveryNoteDraft } from '../../utils/anesthesia/after';
import { controlledLog } from '../../utils/anesthesia/controlledDrugs';
import { templateFor } from '../../utils/anesthesia/lists';
import { chartingEventShown, phoneRecordLines, type PhoneLine, type ReplaceForm } from '../../utils/anesthesia/recordView';
import { toAnesCase } from '../../utils/anesthesia/rows';
import { runningNow } from '../../utils/anesthesia/running';
import { SHORT_LIMIT_NOTE, shortRoundFields } from '../../utils/anesthesia/shortCase';
import { FEATURE_OFF, unsentMark } from '../../utils/anesthesia/unsent';
import { CHROME_MAX_FONT_SCALE, stacksAtFontScale, wordFitFontScale } from '../../utils/textScale';
import { spacing, typography } from '../../utils/theme';
import {
  READ_ONLY_MESSAGE,
  afterLines,
  canWriteAnesthesia,
  formatClock,
  isPause,
  stepTimes,
  withSkipped,
  type PauseKey,
  type StepKind,
} from '@firstline/shared/anesthesia';
import { AnesthesiaScreen, useHideTabBar, useNow } from './anesthesiaScreen';
import { ShortCaseView, type ShortCaseParts } from './ShortCaseScreen';
import { useSecureScreen } from '../../hooks/useSecureScreen';

type View_ = 'watcher' | 'now' | 'page' | 'after' | 'summary';

type OpenPanel =
  | { kind: 'round'; replaces?: Replaces }
  | { kind: 'dose'; drugKey: string | null; readBack: boolean; replaces?: Replaces }
  | { kind: 'fluid'; replaces?: Replaces }
  | { kind: 'note'; replaces?: Replaces }
  | { kind: 'checklist'; pause: PauseKey; minutesAgo: number }
  | { kind: 'controlled' }
  | { kind: 'handover' }
  // A drip's start, change of rate or stop. `figureShown` is the mission's setting as it was
  // when the form opened: a change of the setting applies from the next form.
  | { kind: 'drip'; mode: DripPanelMode; figureShown: boolean }
  // Where the patient went. With an id that entry is struck and replaced.
  | { kind: 'handoff'; replacesId: string | null };

const REPLACE_HINT = 'This replaces the entry you are striking. Both stay on the record.';

/** What a short case's round offers: every field (it is not asked which equipment is in use). */
const SHORT_ROUND_FIELDS = shortRoundFields();

/** The share of the window's height the tab's content keeps, whatever the frame's lines need. */
const BODY_MIN_SHARE = 0.3;

const CaseBody: React.FC<{ caseId: string; onBack: () => void }> = ({ caseId, onBack }) => {
  const colors = useThemeColors();
  const { user } = useAuth();
  const nowMs = useNow(1000);
  const data = useAnesthesiaCase(caseId);
  const { anesCase, staff, record, afterNotes, controlledDrugs, infusionSteps, handoffs, chartingEvents, unsent, unsentRows, loading } = data;
  const facts = useChartFacts(anesCase?.patientId);
  // The assessment's key facts, read from this phone's own copy (read only; the web's words).
  const keyFacts = useKeyFactsLine(anesCase?.id, anesCase?.patientId);
  const lists = useAnesthesiaLists();
  const directory = useStaffDirectory();
  const me = useCurrentAuthor();
  // The table of local anesthetic limits the organization chose, if any (plan D22).
  const { table: limitTable } = useLimitSettings();
  // The mission's Anesthesia settings (read only here): the drip figure, the minutes between
  // rounds in recovery, the places a patient can go. No row: the shared defaults.
  const settings = useCaseMissionSettings(anesCase?.missionId, !!anesCase);
  // A lead's label after a name. A label only: nothing here decides what a person may do.
  const leads = useMissionMarkers(anesCase?.missionId, !!anesCase);
  const leadOf = useLeadLabels(anesCase?.missionId, !!anesCase);
  const [view, setView] = useState<View_ | null>(null);
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [takeOverOpen, setTakeOverOpen] = useState(false);
  // The text size the person has set, and the width the header's title came out with.
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const [titleWidth, setTitleWidth] = useState(0);
  // The note typed on the After tab, kept here so it outlives that tab: a round charted from it,
  // or a look at another tab, no longer empties it. It goes when it is saved or the case is left.
  const [recoveryNote, setRecoveryNote] = useState<RecoveryNoteDraft>(emptyRecoveryNote);
  // Android's Back asks before it leaves the case with that note unsaved, from any tab. (An open
  // form listens later, so Back still closes the form first.)
  useUnsavedBack(recoveryNote.text.trim() !== '' || recoveryNote.complication !== null, onBack);

  const canWrite = canWriteAnesthesia(user?.accountType);
  const charting = useMemo(
    () => (anesCase && me ? chartingView(anesCase, me) : null),
    [anesCase, me],
  );
  // After a handover to a person without an account: whose name new entries carry. Read from
  // the case, so the screen says it for as long as that person charts, also after a restart.
  const chartingAs = useMemo(
    () => (anesCase && me && canWrite ? chartingAsLine(me, anesCase) : null),
    [anesCase, me, canWrite],
  );

  // Opening a case nobody charts yet makes this phone the charting device (plan D2). Once per
  // case: if it fails, the bar offers "Start charting".
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!anesCase || !charting || !canWrite) return;
    if (charting.state !== 'nobody' || startedFor.current === anesCase.id) return;
    startedFor.current = anesCase.id;
    takeCharting(anesCase.id).catch(() => undefined);
  }, [anesCase, charting, canWrite]);

  const template = useMemo(() => templateFor(lists, anesCase?.templateKey), [lists, anesCase?.templateKey]);
  const lines = useMemo(
    () => phoneRecordLines({ record, afterNotes, controlledDrugs, chartingEvents, infusionSteps, handoffs, leads, unsent: unsentRows }),
    [record, afterNotes, controlledDrugs, chartingEvents, infusionSteps, handoffs, leads, unsentRows],
  );
  const controlled = useMemo(
    () => controlledLog({ doses: record.doses, log: controlledDrugs, drugs: lists.drugs, infusionSteps }),
    [record.doses, controlledDrugs, lists.drugs, infusionSteps],
  );

  if (!anesCase) {
    return (
      <View style={styles.center}>
        <Text style={[styles.message, { color: colors.text }]}>
          {loading ? 'Opening the case…' : 'This case is not on this phone.'}
        </Text>
      </View>
    );
  }

  const shown = toAnesCase(anesCase);
  // Round 2: anesthesia work outside an operation. Its one screen takes the place of the tabs
  // (ShortCaseScreen.tsx); the forms, the frame and every write are the ones below.
  const short = anesCase.kind === 'short';
  const surgeonLed = anesCase.staffingMode === 'surgeon_led';
  const signed = anesCase.status === 'signed';
  const ended = stepTimes(record).anesthesia_end !== undefined;
  const mine = charting?.state === 'mine';
  /** May add to the record now: charting here, or a late entry on a signed record. */
  const canChart = canWrite && (mine || signed);
  const readOnly = signed || !canChart;
  const current: View_ = short ? 'summary' : (view ?? (signed ? 'summary' : ended ? 'after' : surgeonLed ? 'watcher' : 'now'));
  const surgeonName = staff.find((s) => s.role === 'surgeon' && s.untilAt === null)?.name ?? null;
  const heldCase = unsentRows.get(anesCase.id) ?? null;
  const featureOff = unsent.some((u) => u.code === FEATURE_OFF);
  const takeOver = charting?.state === 'other' ? lastChartingChange(chartingEvents) : null;
  const close = () => setPanel(null);
  const openDrip = (mode: DripPanelMode) => setPanel({ kind: 'drip', mode, figureShown: settings.dripFigure });
  const onDripRate = (infusionId: string) => openDrip({ kind: 'rate', infusionId });
  const onDripStop = (infusionId: string) => openDrip({ kind: 'stop', infusionId });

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
    void guard(() => addEvent(anesCase, step, happenedAtMs));
  };

  const onReplace = (line: PhoneLine, form: ReplaceForm) => {
    if (line.table === 'charting') return;
    const replaces: Replaces = { table: line.table, id: line.id, held: unsentRows.get(line.id) ?? null };
    setPanel(form === 'dose' ? { kind: 'dose', drugKey: null, readBack: false, replaces } : { kind: form, replaces });
  };

  if (panel) {
    return panel.kind === 'round' ? (
      <RoundPanel
        anesCase={shown}
        record={record}
        nowMs={nowMs}
        fieldsOffered={short ? SHORT_ROUND_FIELDS : null}
        onClose={close}
        onSave={async (values, at) => {
          await addRound(anesCase, values, at, panel.replaces);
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
        lists={lists}
        replacesId={panel.replaces?.id ?? null}
        onDrip={() => openDrip({ kind: 'start' })}
        limitNote={short ? SHORT_LIMIT_NOTE : null}
        noTemplate={short}
        onClose={close}
        onSave={async (value, at) => {
          await addDose(anesCase, value, at, panel.replaces);
          close();
        }}
      />
    ) : panel.kind === 'fluid' ? (
      <FluidPanel
        record={record}
        nowMs={nowMs}
        onClose={close}
        onSave={async (value, at) => {
          await addFluid(anesCase, value, at, panel.replaces);
          close();
        }}
      />
    ) : panel.kind === 'note' ? (
      <NotePanel
        nowMs={nowMs}
        title={signed ? 'Late note' : 'Note'}
        hint={
          signed
            ? 'The record is signed. This note is added as a late entry, marked as entered after the signature.'
            : panel.replaces
              ? said(REPLACE_HINT)
              : undefined
        }
        onClose={close}
        onSave={async (text, at) => {
          await addEvent(anesCase, 'note', at, text, panel.replaces);
          close();
        }}
      />
    ) : panel.kind === 'checklist' ? (
      <ChecklistPanel
        pauseKey={panel.pause}
        nowMs={nowMs}
        initialMinutesAgo={panel.minutesAgo}
        onClose={close}
        onSave={async (answers, at) => {
          await saveChecklistPause(anesCase, panel.pause, answers, at);
          close();
        }}
      />
    ) : panel.kind === 'drip' ? (
      <InfusionPanel
        mode={panel.mode}
        steps={infusionSteps}
        template={template}
        lists={lists}
        figureShown={panel.figureShown}
        noTemplate={short}
        caseOver={signed || ended}
        nowMs={nowMs}
        onClose={close}
        onSave={async (value, at) => {
          await addInfusionStep(anesCase, value, at);
          close();
        }}
      />
    ) : panel.kind === 'handoff' ? (
      <HandoffPanel
        destinations={settings.destinations}
        destinationsAreDraft={!settings.ownDestinations}
        directory={directory}
        leadOf={leadOf}
        nowMs={nowMs}
        replacesText={afterLines(handoffs, leads).all.find((h) => h.id === panel.replacesId)?.text ?? null}
        signed={signed}
        onClose={close}
        onSave={async (value, at) => {
          // A signed record: nothing is struck, the new entry is a late entry.
          const replaces: Replaces | null =
            panel.replacesId && !signed
              ? { table: 'handoffs', id: panel.replacesId, held: unsentRows.get(panel.replacesId) ?? null }
              : null;
          await addHandoff(anesCase, value, at, replaces);
          close();
        }}
      />
    ) : panel.kind === 'controlled' ? (
      <ControlledDrugPanel
        lists={lists}
        lines={controlled}
        directory={directory}
        onClose={close}
        onSave={async (value) => {
          await addControlledDrug(anesCase, value, Date.now());
          close();
        }}
      />
    ) : (
      <HandoverPanel
        running={runningNow({ anesCase: shown, template, record, drugs: lists.drugMarks, infusionSteps, nowMs })}
        directory={directory}
        currentName={anesCase.chartingUserName}
        onClose={close}
        onHandOver={async (incoming) => {
          await handOverCharting(anesCase, staff, incoming);
          if (me) setNotice(afterHandoverLine(incoming, me));
          close();
        }}
      />
    );
  }

  /** The summary. A short case hands in its own facts, buttons and Finish (ShortCaseView). */
  const summary = (parts?: ShortCaseParts) => (
    <SummaryView
      anesCase={anesCase}
      template={template}
      templateIsDraft={lists.builtInTemplates}
      staff={staff}
      record={record}
      drugs={lists.drugMarks}
      afterNotes={afterNotes}
      lines={lines}
      controlled={controlled}
      controlledIsDraft={lists.builtInDrugs}
      unsent={unsent}
      facts={facts}
      nowMs={nowMs}
      limitTable={limitTable}
      canChart={canChart}
      onStrike={async (line) => {
        if (line.table === 'charting') return;
        await strikeEntry(
          line.table,
          { id: line.id, status: line.struck ? 'entered_in_error' : 'final' },
          signed,
          unsentRows.get(line.id) ?? null,
        );
      }}
      onReplace={onReplace}
      caseHeld={heldCase !== null}
      onSign={() => signCase(anesCase.id)}
      onControlledDrug={() => setPanel({ kind: 'controlled' })}
      onLateNote={() => setPanel({ kind: 'note' })}
      onSendAgain={async (changes, asLateEntry) => {
        await sendUnsentAgain(changes, { asLateEntry });
      }}
      infusionSteps={infusionSteps}
      handoffs={handoffs}
      leads={leads}
      // The button is for an account that may write to the record, charting here or not,
      // signed or not; the server checks again and its refusal is shown as it says it.
      paperPages={<PaperPagePanel patientId={anesCase.patientId} caseId={anesCase.id} signedAt={anesCase.signedAt} mayAdd={canWrite} />}
      {...parts}
    />
  );

  const tabs: { key: View_; label: string }[] = [
    ...(surgeonLed ? [{ key: 'watcher' as const, label: inLanguage('Watcher') }] : []),
    { key: 'now', label: inLanguage('Now') },
    { key: 'page', label: inLanguage('Page') },
    ...(ended ? [{ key: 'after' as const, label: inLanguage('After') }] : []),
    { key: 'summary', label: inLanguage('Summary') },
  ];

  const stage = signed ? recordWord('Signed') : inLanguage(ended ? 'After' : 'During');
  // The header and the tab names stay on screen above every tab, so their text stops growing
  // at the largest standard size, like the chart's header and tabs (utils/textScale.ts). At
  // the largest accessibility size on a small phone they otherwise took the whole screen:
  // Hand over grew to two thirds of the width and the title beside it wrapped one letter to
  // a line. What a tab shows under them keeps growing.
  const title = `${facts.initials} · ${anesCase.operation}`;
  // The title wraps between words and is never cut: its size stops where its longest word
  // still fits the width it has.
  const titleScale =
    titleWidth > 0 ? wordFitFontScale(title, typography.fontSize.lg, titleWidth, CHROME_MAX_FONT_SCALE) : CHROME_MAX_FONT_SCALE;
  // From the first accessibility size on, Hand over moves under the title, which gets its width.
  const handOverBelow = stacksAtFontScale(fontScale);
  const handOver =
    mine && canWrite && !signed && !heldCase && !short ? (
      <TouchableOpacity
        onPress={() => setPanel({ kind: 'handover' })}
        style={[styles.headerAction, { borderColor: colors.borderStrong }]}
        accessibilityRole="button"
        accessibilityLabel="Hand over charting"
        testID="anesthesia-open-handover"
      >
        <Text style={[styles.headerActionText, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
          Hand over
        </Text>
      </TouchableOpacity>
    ) : null;
  const sync = heldCase ? unsentMark(heldCase.code) : anesCase.receivedAt === null ? inLanguage('Waiting to sync') : null;

  return (
    <>
      <View style={[styles.header, { borderBottomColor: colors.border }]} testID="anesthesia-case-frame-header">
        <View style={styles.headerRow} testID="anesthesia-case-header-row">
          <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Turned><ChevronLeft size={28} color={colors.text} /></Turned>
          </TouchableOpacity>
          <View style={styles.headerText} onLayout={(e) => setTitleWidth(e.nativeEvent.layout.width)}>
            <Text
              style={[styles.title, { color: colors.text }]}
              accessibilityRole="header"
              maxFontSizeMultiplier={titleScale}
              testID="anesthesia-case-title"
            >
              {title}
            </Text>
            <Text
              style={[styles.subtitle, { color: colors.textSecondary }]}
              maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
              testID="anesthesia-case-stage"
            >
              {sync ? `${stage} · ${sync}` : stage}
            </Text>
          </View>
          {handOverBelow ? null : handOver}
        </View>
        {handOverBelow && handOver ? (
          <View style={styles.headerBelow} testID="anesthesia-case-header-below">
            {handOver}
          </View>
        ) : null}
      </View>

      {short ? null : (
      <Tabs value={current} onValueChange={(v) => setView(v as View_)} variant="underline">
        <TabsList>
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key} style={[styles.tab, tabs.length > 4 && styles.tabTight]}>
              <Text
                style={[
                  styles.tabText,
                  { color: current === t.key ? colors.text : colors.textSecondary },
                  current === t.key && styles.tabTextActive,
                ]}
                accessibilityLabel={say('{label} tab', { label: t.label })}
                maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
              >
                {t.label}
              </Text>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      )}

      {/* The frame's lines under the tab names keep the person's text size. With very large
          text they can be taller than the screen has room for (seen: the "charting on another
          device" bar hid its own Take over button and the whole tab on a small phone). So
          they share one area that gives way to the tab and scrolls by itself then. It is as
          tall as its lines, and nothing when there are none. */}
      <ScrollView style={styles.strips} testID="anesthesia-case-strips">
        {charting && !signed ? (
          <ChartingBar
            charting={charting}
            takeOverLine={takeOver?.detail ? `${formatClock(takeOver.happenedAt)}: ${chartingEventShown(takeOver.detail)}` : null}
            canTakeOver={canWrite}
            onTakeOver={() => (charting.state === 'nobody' ? void guard(() => takeCharting(anesCase.id)) : setTakeOverOpen(true))}
          />
        ) : null}

        <ChartingAsBar line={chartingAs} />

        {!canWrite ? (
          <Text style={[styles.strip, { color: colors.text, borderColor: colors.borderStrong }]} testID="anesthesia-read-only">
            {said(READ_ONLY_MESSAGE)}
          </Text>
        ) : null}

        {notice ? (
          <Text style={[styles.strip, { color: colors.text, borderColor: colors.borderStrong }]} accessibilityRole="alert" testID="anesthesia-notice">
            {notice}
          </Text>
        ) : null}

        {unsent.length > 0 && current !== 'summary' ? (
          <TouchableOpacity
            onPress={() => setView('summary')}
            style={[styles.unsent, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary }]}
            accessibilityRole="button"
            accessibilityLabel="Open the summary to see what is not on the server"
            testID="anesthesia-unsent-strip"
          >
            <Text style={[styles.unsentText, { color: colors.text }]}>
              {featureOff
                ? `Not on the server (${unsent.length}). Your organization switched the anesthesia record off. What you chart is kept on this phone.`
                : `Not on the server (${unsent.length}). Kept on this phone. See the summary.`}
            </Text>
          </TouchableOpacity>
        ) : null}

        {error ? (
          <Text style={[styles.error, { color: colors.text, borderColor: colors.borderStrong }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </ScrollView>

      <View style={[styles.body, { minHeight: Math.round(windowHeight * BODY_MIN_SHARE) }]} testID="anesthesia-case-body">
        {short ? (
          <ShortCaseView
            anesCase={anesCase}
            record={record}
            infusionSteps={infusionSteps}
            nowMs={nowMs}
            canChart={canChart}
            limitTable={limitTable}
            onDose={() => setPanel({ kind: 'dose', drugKey: null, readBack: false })}
            onDrip={() => openDrip({ kind: 'start' })}
            onRound={() => setPanel({ kind: 'round' })}
            onNote={() => setPanel({ kind: 'note' })}
            onFinish={(at) => void guard(() => addEvent(anesCase, 'anesthesia_end', at))}
            onDripRate={onDripRate}
            onDripStop={onDripStop}
          >
            {summary}
          </ShortCaseView>
        ) : current === 'watcher' ? (
          <WatcherView
            anesCase={shown}
            template={template}
            record={record}
            facts={facts}
            keyFacts={keyFacts}
            nowMs={nowMs}
            readOnly={readOnly}
            limitTable={limitTable}
            lists={lists}
            onRound={() => setPanel({ kind: 'round' })}
            onDose={(drugKey) => setPanel({ kind: 'dose', drugKey, readBack: true })}
            onCallForHelp={() => void guard(() => addEvent(anesCase, 'help_called', Date.now()))}
            infusionSteps={infusionSteps}
            onDripRate={onDripRate}
            onDripStop={onDripStop}
          />
        ) : current === 'now' ? (
          <NowView
            anesCase={shown}
            template={template}
            record={record}
            facts={facts}
            keyFacts={keyFacts}
            nowMs={nowMs}
            readOnly={readOnly}
            limitTable={limitTable}
            drugs={lists.drugMarks}
            onOpenPanel={(kind) =>
              setPanel(kind === 'dose' ? { kind: 'dose', drugKey: null, readBack: false } : { kind })
            }
            onStep={onStep}
            onSkip={(step) =>
              void guard(() => setSkippedSteps(anesCase.id, withSkipped(anesCase.skippedSteps, step), heldCase))
            }
            infusionSteps={infusionSteps}
            onDripRate={onDripRate}
            onDripStop={onDripStop}
          />
        ) : current === 'page' ? (
          <PageView record={record} nowMs={nowMs} infusionSteps={infusionSteps} />
        ) : current === 'after' ? (
          <AfterView
            anesCase={anesCase}
            record={record}
            afterNotes={afterNotes}
            nowMs={nowMs}
            canChart={canChart}
            onRound={() => setPanel({ kind: 'round' })}
            onSaveNote={(detail) => addRecoveryNote(anesCase, detail, Date.now())}
            onOpenSummary={() => setView('summary')}
            onLeave={onBack}
            noteDraft={recoveryNote}
            onNoteDraft={setRecoveryNote}
            infusionSteps={infusionSteps}
            onDripRate={onDripRate}
            onDripStop={onDripStop}
            handoffs={handoffs}
            leads={leads}
            onHandoff={(replacesId) => setPanel({ kind: 'handoff', replacesId })}
            recoveryRoundMinutes={settings.recoveryRoundMinutes}
            recoveryRoundIsMissions={settings.fromMission}
          />
        ) : (
          summary()
        )}
      </View>

      <TakeOverDialog
        open={takeOverOpen}
        holderName={charting?.holderName ?? null}
        onCancel={() => setTakeOverOpen(false)}
        onConfirm={() => {
          setTakeOverOpen(false);
          setNotice(null);
          void guard(() => takeCharting(anesCase.id));
        }}
      />
    </>
  );
};

/**
 * Keeps the page of the Emergency manual last read from this case for as long as the case is
 * open. The button is in the tab's view, and that view is gone while a form is open or another
 * tab is shown; this is not.
 */
const ManualPageKept: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const page = useRef<number | null>(null);
  return <EmergencyManualPage.Provider value={page}>{children}</EmergencyManualPage.Provider>;
};

export default function AnesthesiaCaseScreen() {
  // Android: no screenshots or recents picture of a chart (services/secureScreen.ts).
  useSecureScreen();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaCase'>>();
  const { caseId } = route.params;
  useHideTabBar();
  const back = () => navigation.goBack();
  return (
    <AnesthesiaScreen onBack={back}>
      {() => (
        <ManualPageKept>
          <CaseBody caseId={caseId} onBack={back} />
        </ManualPageKept>
      )}
    </AnesthesiaScreen>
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
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    textAlign: 'center',
  },
  header: {
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // Hand over on a row of its own under the title, at the edge it sits at beside the title.
  headerBelow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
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
  headerAction: {
    minHeight: 48,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
  },
  headerActionText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  title: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  subtitle: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  tab: {
    minHeight: 48,
  },
  // Five tabs (a surgeon-led case after anesthesia end) fit the width of a phone only with
  // less room beside each label; otherwise the last one, Summary, is cut off at the edge.
  tabTight: {
    paddingHorizontal: 10,
  },
  tabText: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
  },
  tabTextActive: {
    fontWeight: typography.fontWeight.bold,
  },
  strip: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    borderWidth: 1,
    borderRadius: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
  },
  unsent: {
    borderWidth: 1,
    borderRadius: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
    minHeight: 48,
    justifyContent: 'center',
  },
  unsentText: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  error: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    borderWidth: 1,
    margin: spacing.md,
    padding: spacing.md,
  },
  // As tall as its lines; the first part of the frame to give way when the screen is short.
  strips: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    flex: 1,
  },
});

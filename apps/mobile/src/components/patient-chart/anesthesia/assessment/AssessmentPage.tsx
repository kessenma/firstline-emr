// apps/mobile/src/components/patient-chart/anesthesia/assessment/AssessmentPage.tsx
// "Before: assessment" on the phone, opened from the chart's anesthesia bar: the two marks
// before surgery, the newest assessment as the web's card shows it, the earlier ones a
// correction replaced, and the form. The phone's twin of the web chart's section
// (AnesthesiaSectionView.tsx), in the same words.
//
// One scrolling page. Nothing here stays fixed on screen: the way back and the title scroll
// with the rest. Whether an account may write is the shared rule the record's other screens
// ask; the marks never lock or unlock anything here.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import {
  READ_ONLY_MESSAGE,
  assessmentOpenLabel,
  assessmentWords,
  showEarlierLabel,
  type AssessmentDraft,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { scrollsUpright } from '../../../../i18n/neverMirrors';
import { Turned } from '../../../../i18n/Turned';
import { said, screenReader } from '../../../../utils/anesthesia/reader';
import { spacing, typography } from '../../../../utils/theme';
import {
  ASSESSMENT_BACK,
  ASSESSMENT_LOADING,
  ASSESSMENT_SENDING,
  ASSESSMENT_SEND_AGAIN,
  assessmentSyncMark,
  assessmentsView,
  type MarksToShow,
  type PhoneAssessmentRow,
} from '../../../../utils/anesthesia/assessment';
import { canSendAgain, unsentWhy, type UnsentChange } from '../../../../utils/anesthesia/unsent';
import { BigButton } from '../parts';
import { AssessmentCardView } from './AssessmentCardView';
import { AssessmentFormView, type AssessmentSaveResult } from './AssessmentFormView';
import { ClearanceMarksBox, type TriageMarkDoor } from './ClearanceMarksBox';

export interface AssessmentPageProps {
  /** True until the phone's table has been read once. */
  loading: boolean;
  /** The patient's assessments, oldest first, struck ones included. */
  rows: readonly PhoneAssessmentRow[];
  /** Assessment id → the refusal the phone keeps for it. */
  held: ReadonlyMap<string, UnsentChange>;
  marks: MarksToShow;
  /** The triage mark's button. Left out: the box only shows the marks. */
  triage?: TriageMarkDoor;
  mayWrite: boolean;
  weightLine: string;
  allergyLine: string;
  /** Saves a first assessment, or a correction of `replaces`. */
  onSave: (draft: AssessmentDraft, replaces: PhoneAssessmentRow | null) => Promise<AssessmentSaveResult>;
  /** Sends a refused assessment again; offered only where sending again can work. */
  onSendAgain?: (change: UnsentChange) => Promise<void>;
  onBack: () => void;
}

export const AssessmentPage: React.FC<AssessmentPageProps> = ({
  loading,
  rows,
  held,
  marks,
  triage,
  mayWrite,
  weightLine,
  allergyLine,
  onSave,
  onSendAgain,
  onBack,
}) => {
  const colors = useThemeColors();
  const [formOpen, setFormOpen] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);
  const [sending, setSending] = useState(false);
  const { newest, earlier } = assessmentsView(rows);
  // The shared words, in the language of this screen.
  const reader = screenReader();
  const W = assessmentWords(reader);
  // Right to left, a scroll view is kept upright and its content set right to left again (i18n/neverMirrors.ts).
  const upright = scrollsUpright();

  if (formOpen && mayWrite) {
    return (
      <AssessmentFormView
        replaces={newest}
        weightLine={weightLine}
        allergyLine={allergyLine}
        onCancel={() => setFormOpen(false)}
        onSave={async (draft) => {
          const result = await onSave(draft, newest);
          if (result.ok) setFormOpen(false);
          return result;
        }}
      />
    );
  }

  const card = (row: PhoneAssessmentRow, heading: string) => {
    const refused = held.get(row.id) ?? null;
    return (
      <AssessmentCardView
        key={row.id}
        row={row}
        heading={heading}
        syncLabel={assessmentSyncMark(row, held)}
        syncLine={refused ? unsentWhy(refused) : null}
      />
    );
  };
  const refusedNewest = newest ? (held.get(newest.id) ?? null) : null;

  return (
    <ScrollView style={upright?.outer} contentContainerStyle={upright ? [styles.content, upright.inner] : styles.content} testID="assessment-page">
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel={said(ASSESSMENT_BACK)} testID="assessment-back">
          <Turned><ChevronLeft size={28} color={colors.text} /></Turned>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {W.section}
        </Text>
      </View>

      <ClearanceMarksBox marks={marks} triage={triage} />

      {mayWrite ? null : (
        <Text style={[styles.text, { color: colors.text }]} testID="assessment-read-only">
          {said(READ_ONLY_MESSAGE)}
        </Text>
      )}

      {loading ? (
        <Text style={[styles.text, { color: colors.textSecondary }]}>{said(ASSESSMENT_LOADING)}</Text>
      ) : newest ? (
        card(newest, W.newest)
      ) : (
        <Text style={[styles.text, { color: colors.textSecondary }]} testID="assessment-none">
          {W.none}
        </Text>
      )}

      {refusedNewest && onSendAgain && canSendAgain(refusedNewest) ? (
        <BigButton
          label={said(sending ? ASSESSMENT_SENDING : ASSESSMENT_SEND_AGAIN)}
          variant="outline"
          compact
          disabled={sending}
          onPress={async () => {
            setSending(true);
            try {
              await onSendAgain(refusedNewest);
            } finally {
              setSending(false);
            }
          }}
          testID="assessment-send-again"
        />
      ) : null}

      {/* Until the assessments are read, nobody can tell a first one from a correction: the
          button waits, so a correction is never saved as a second, separate assessment. */}
      {mayWrite && !loading ? (
        <BigButton label={assessmentOpenLabel(!!newest, reader)} onPress={() => setFormOpen(true)} testID="assessment-open-form" />
      ) : null}

      {earlier.length > 0 ? (
        <>
          <BigButton
            label={showEarlier ? W.hideEarlier : showEarlierLabel(earlier.length, reader)}
            variant="outline"
            compact
            onPress={() => setShowEarlier((v) => !v)}
            testID="assessment-earlier-toggle"
          />
          {showEarlier ? earlier.map((row) => card(row, W.earlier)) : null}
        </>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: spacing.base,
    gap: spacing.base,
    paddingBottom: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
});

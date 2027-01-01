// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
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
  ASSESSMENT_WORDS,
  READ_ONLY_MESSAGE,
  assessmentOpenLabel,
  showEarlierLabel,
  type AssessmentDraft,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../../contexts/ThemeContext';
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
import { ClearanceMarksBox } from './ClearanceMarksBox';

export interface AssessmentPageProps {
  /** True until the phone's table has been read once. */
  loading: boolean;
  /** The patient's assessments, oldest first, struck ones included. */
  rows: readonly PhoneAssessmentRow[];
  /** Assessment id → the refusal the phone keeps for it. */
  held: ReadonlyMap<string, UnsentChange>;
  marks: MarksToShow;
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
        syncMark={assessmentSyncMark(row, held)}
        syncReason={refused ? unsentWhy(refused) : null}
      />
    );
  };
  const refusedNewest = newest ? (held.get(newest.id) ?? null) : null;

  return (
    <ScrollView contentContainerStyle={styles.content} testID="assessment-page">
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel={ASSESSMENT_BACK} testID="assessment-back">
          <ChevronLeft size={28} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {ASSESSMENT_WORDS.section}
        </Text>
      </View>

      <ClearanceMarksBox marks={marks} />

      {mayWrite ? null : (
        <Text style={[styles.text, { color: colors.text }]} testID="assessment-read-only">
          {READ_ONLY_MESSAGE}
        </Text>
      )}

      {loading ? (
        <Text style={[styles.text, { color: colors.textSecondary }]}>{ASSESSMENT_LOADING}</Text>
      ) : newest ? (
        card(newest, ASSESSMENT_WORDS.newest)
      ) : (
        <Text style={[styles.text, { color: colors.textSecondary }]} testID="assessment-none">
          {ASSESSMENT_WORDS.none}
        </Text>
      )}

      {refusedNewest && onSendAgain && canSendAgain(refusedNewest) ? (
        <BigButton
          label={sending ? ASSESSMENT_SENDING : ASSESSMENT_SEND_AGAIN}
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
        <BigButton label={assessmentOpenLabel(!!newest)} onPress={() => setFormOpen(true)} testID="assessment-open-form" />
      ) : null}

      {earlier.length > 0 ? (
        <>
          <BigButton
            label={showEarlier ? ASSESSMENT_WORDS.hideEarlier : showEarlierLabel(earlier.length)}
            variant="outline"
            compact
            onPress={() => setShowEarlier((v) => !v)}
            testID="assessment-earlier-toggle"
          />
          {showEarlier ? earlier.map((row) => card(row, ASSESSMENT_WORDS.earlier)) : null}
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

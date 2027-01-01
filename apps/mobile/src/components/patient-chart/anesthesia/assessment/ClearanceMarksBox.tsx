// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
// apps/mobile/src/components/patient-chart/anesthesia/assessment/ClearanceMarksBox.tsx
// The two marks before surgery on the phone: "Triage: cleared" and "Anesthesia: ready", as the
// web chart shows them (ClearanceMarks.tsx), in the same words (webClearance.ts).
//
// The marks are the server's answer (GET /api/anesthesia/clearance). The phone works out
// neither of them. Without an answer read just now the box says why and shows no mark: a mark
// is left out, never guessed and never an old copy.
//
// They are words about a record. Nothing on the phone is locked or unlocked by them, and the
// phone gives no mark here: triage gives its mark on the web.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Circle } from 'lucide-react-native';
import {
  CLEARANCES_TITLE,
  CLEARANCE_NOT_ASKED,
  clearanceMarkViews,
  clearanceRuleLine,
  clearanceStatusLine,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { ASSESSMENT_LOADING, type MarksToShow } from '../../../../utils/anesthesia/assessment';

export const ClearanceMarksBox: React.FC<{ marks: MarksToShow }> = ({ marks }) => {
  const colors = useThemeColors();
  const ruleLine = marks.kind === 'shown' ? clearanceRuleLine(marks.clearance) : null;
  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="clearance-marks">
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {CLEARANCES_TITLE}
      </Text>
      {marks.kind === 'shown' ? (
        <>
          <Text style={[styles.small, { color: colors.textSecondary }]} testID="clearance-status">
            {clearanceStatusLine(marks.clearance.status)}
          </Text>
          {clearanceMarkViews(marks.clearance).map((m) => {
            const Icon = m.yes ? CheckCircle2 : Circle;
            return (
              <View
                key={m.mark}
                style={[styles.mark, { borderColor: colors.borderStrong, backgroundColor: colors.surfaceSecondary }]}
                accessible
                accessibilityLabel={`${m.text}. ${m.detail}${m.asked ? '' : ` ${CLEARANCE_NOT_ASKED}`}`}
                testID={`clearance-mark-${m.mark}`}
              >
                <Icon size={22} color={colors.text} />
                <View style={styles.markText}>
                  <Text style={[styles.markTitle, { color: colors.text }]}>{m.text}</Text>
                  <Text style={[styles.small, { color: colors.text }]}>{m.detail}</Text>
                  {m.asked ? null : <Text style={[styles.small, { color: colors.text }]}>{CLEARANCE_NOT_ASKED}</Text>}
                </View>
              </View>
            );
          })}
          {ruleLine !== null ? (
            <Text style={[styles.small, { color: colors.textSecondary }]} testID="clearance-rule">
              {ruleLine}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={[styles.small, { color: colors.text }]} testID="clearance-left-out">
          {marks.kind === 'left_out' ? marks.why : ASSESSMENT_LOADING}
        </Text>
      )}
    </View>
  );
};

const line = (size: number) => Math.round(size * 1.25);

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  title: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
  mark: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  markText: {
    flex: 1,
    gap: 2,
  },
  markTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
  },
});

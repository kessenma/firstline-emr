// Docs: https://docs.firstline.care/clinicians/anesthesia/limit-check/
// apps/mobile/src/components/patient-chart/anesthesia/LimitCheck.tsx
// The local anesthetic limit check as it shows on screen (plan board Q18): the block on the dose
// form, the now view and the summary, and the info sheet behind its info button.
//
// It states numbers and one fact, "over the limit in your table", calmly: plain text and one
// accent bar, the same in light and dark, no sound and nothing that moves. It never blocks. The
// arithmetic and every word of a line come from @firstline/shared/anesthesia (localAnestheticLimits.ts).
//
// A local anesthetic the chosen table has no row for is not checked. The block says so in a
// sentence (utils/anesthesia/limitGaps.ts) rather than leaving it out without a word.
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Info } from 'lucide-react-native';
import { BottomSheet } from '../../BottomSheet';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { dosesNotCheckedLines, dripsLeftOutLine } from '../../../utils/anesthesia/limitGaps';
import { t } from '@firstline/shared/i18n';
import { said, screenReader } from '../../../utils/anesthesia/reader';
import { BulletLine } from './parts';
import {
  ADDITIVE_BASIS,
  CHECK_DOES_NOT,
  CHECK_NOT_ADVICE,
  NO_WEIGHT_NOTE,
  checkCase,
  drugCheckLines,
  isOver,
  togetherLine,
  type DrugCheck,
  type LimitCheck,
  type LimitTable,
} from '@firstline/shared/anesthesia';
import type { CaseDose, CaseInfusionStep } from '@firstline/shared/anesthesia';

export const OVER_LIMIT_TEXT = 'Over the limit in your table';

export const LimitCheckBlock: React.FC<{
  check: LimitCheck | null;
  /** Only these drugs (the dose form shows the one being typed). Default: every drug charted. */
  only?: DrugCheck;
  /** "given" on the record's views, "with this dose" on the dose form. */
  wording?: 'given' | 'with this dose';
  onInfo: () => void;
  /**
   * Sentences for local anesthetics the table has no row for: "... has no row for bupivacaine.
   * ... not checked." With these the block shows even when no drug of the table is charted.
   */
  notCheckedLines?: readonly string[];
  testID?: string;
}> = ({ check, only, wording = 'given', onInfo, notCheckedLines: notChecked = [], testID = 'anesthesia-limit-check' }) => {
  const colors = useThemeColors();
  if (!check) return null;
  const drugs = only ? [only] : check.drugs;
  if (drugs.length === 0 && notChecked.length === 0) return null;
  const together = togetherLine(check, screenReader());
  const over = drugs.some((d) => isOver(d.fraction)) || isOver(check.togetherFraction);
  return (
    <View
      style={[
        styles.block,
        { borderColor: colors.border, backgroundColor: colors.surface },
        // The one accent: a bar at the side. The words say the rest.
        over && { borderLeftColor: colors.warning, borderLeftWidth: 6 },
      ]}
      testID={testID}
    >
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={[styles.title, { color: colors.textSecondary }]}>Local anesthetic limit check</Text>
          <Text style={[styles.small, { color: colors.textSecondary }]}>{t('Table: {name}', { name: check.table.name })}</Text>
        </View>
        <TouchableOpacity
          onPress={onInfo}
          style={[styles.info, { borderColor: colors.borderStrong }]}
          accessibilityRole="button"
          accessibilityLabel="About the limit check"
        >
          <Info size={22} color={colors.text} />
        </TouchableOpacity>
      </View>
      {drugs.map((drug) => (
        <View key={drug.key} style={styles.drug}>
          {drugCheckLines(check, drug, wording, screenReader()).map((line, i) => (
            <Text key={line} style={[i === 0 ? styles.lineMain : styles.line, { color: colors.text }]}>
              {line}
            </Text>
          ))}
          {isOver(drug.fraction) ? (
            <Text style={[styles.over, { color: colors.text }]}>{said(OVER_LIMIT_TEXT)}</Text>
          ) : null}
        </View>
      ))}
      {together ? (
        <Text style={[styles.lineMain, { color: colors.text }]} testID="anesthesia-limit-together">
          {together}
        </Text>
      ) : null}
      {together && isOver(check.togetherFraction) && !drugs.some((d) => isOver(d.fraction)) ? (
        <Text style={[styles.over, { color: colors.text }]}>{said(OVER_LIMIT_TEXT)}</Text>
      ) : null}
      {check.weightKg === null && drugs.length > 0 ? (
        <Text style={[styles.line, { color: colors.textSecondary }]}>{said(NO_WEIGHT_NOTE)}</Text>
      ) : null}
      {notChecked.map((line) => (
        <Text key={line} style={[styles.lineMain, { color: colors.text }]} testID="anesthesia-limit-not-checked">
          {line}
        </Text>
      ))}
    </View>
  );
};

/**
 * The check for a case, with its info sheet: on the now view, the watcher's screen and the
 * summary. Renders nothing while the check is off, or while neither a drug of the table nor a
 * local anesthetic the table has no row for has been charted.
 */
export const CaseLimitCheck: React.FC<{
  table: LimitTable | null;
  doses: readonly CaseDose[];
  weightKg: number | null;
  /** Round 2: the case's drip entries. They are not counted; the block says how many it left out. */
  infusionSteps?: readonly CaseInfusionStep[];
}> = ({ table, doses, weightKg, infusionSteps }) => {
  const [showInfo, setShowInfo] = useState(false);
  const check = useMemo(() => checkCase(table, doses, weightKg), [table, doses, weightKg]);
  const notChecked = useMemo(() => {
    const drips = dripsLeftOutLine(table, infusionSteps ?? []);
    return [...dosesNotCheckedLines(table, doses), ...(drips ? [drips] : [])];
  }, [table, doses, infusionSteps]);
  if (!check || (check.drugs.length === 0 && notChecked.length === 0)) return null;
  return (
    <>
      <LimitCheckBlock check={check} notCheckedLines={notChecked} onInfo={() => setShowInfo(true)} />
      <LimitInfoSheet visible={showInfo} onClose={() => setShowInfo(false)} table={table} />
    </>
  );
};

/** What the check does, the chosen table and its source, and what the check does not do. */
export const LimitInfoSheet: React.FC<{ visible: boolean; onClose: () => void; table: LimitTable | null }> = ({
  visible,
  onClose,
  table,
}) => {
  const colors = useThemeColors();
  const text = [styles.infoText, { color: colors.text }];
  return (
    <BottomSheet visible={visible} onClose={onClose} title="About the limit check" snapPoint={85} showHandle showCloseButton>
      <View style={styles.sheet} testID="anesthesia-limit-info">
        <Text style={[styles.infoStrong, { color: colors.text }]}>{said(CHECK_NOT_ADVICE)}</Text>
        <Text style={text}>
          It adds up the milligrams of each local anesthetic charted in this case and compares the total with the limit
          in the table your team chose: the lower of mg per kg times the weight on the chart, and the table's maximum
          in mg. It shows the percent of that limit and asks once before a dose that passes it. The dose still saves.
        </Text>

        <Text style={[styles.infoHeading, { color: colors.text }]}>The table</Text>
        {table ? (
          <>
            <Text style={text}>{table.name}</Text>
            <Text style={[styles.infoSmall, { color: colors.textSecondary }]}>{table.source}</Text>
            {table.sourceUrl ? (
              <Text style={[styles.infoSmall, { color: colors.textSecondary }]} selectable>
                {table.sourceUrl}
              </Text>
            ) : null}
            {table.notes.map((note) => (
              <Text key={note} style={text}>{note}</Text>
            ))}
          </>
        ) : (
          <Text style={text}>No table is chosen, so the check is off.</Text>
        )}

        <Text style={[styles.infoHeading, { color: colors.text }]}>What it does not do</Text>
        {CHECK_DOES_NOT.map((line) => (
          <BulletLine key={line} style={text}>{said(line)}</BulletLine>
        ))}

        <Text style={[styles.infoHeading, { color: colors.text }]}>Two local anesthetics in one case</Text>
        <Text style={text}>Each one's percent is shown, and the percentages are added.</Text>
        <Text style={[styles.quote, { color: colors.text, borderLeftColor: colors.borderStrong }]}>
          {`"${ADDITIVE_BASIS.quote}"`}
        </Text>
        <Text style={[styles.infoSmall, { color: colors.textSecondary }]}>{ADDITIVE_BASIS.source}</Text>
        <Text style={[styles.infoSmall, { color: colors.textSecondary }]} selectable>
          {ADDITIVE_BASIS.sourceUrl}
        </Text>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  block: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headText: {
    flex: 1,
  },
  title: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  small: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  info: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drug: {
    gap: 2,
  },
  lineMain: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  over: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  sheet: {
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  infoStrong: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  infoHeading: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.bold,
    marginTop: spacing.sm,
  },
  infoText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  infoSmall: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  quote: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontStyle: 'italic',
    borderLeftWidth: 3,
    paddingLeft: spacing.md,
  },
});

// apps/mobile/src/components/admin/sections/dataExchange/parts.tsx
//
// Small pieces of the phone's Data Exchange section (admin parity M6f): a part's card, a run's
// status badge, and the import report as cards (D13: the web's wide table becomes one card per
// record type, with the reasons, the types not taken and the notes under it).

import { clinicalDateOr } from '@firstline/shared/i18n';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import {
  emptyReportLine,
  notTakenLine,
  reasonLines,
  reportRowCells,
  reportRows,
  type JobReport,
  type JobStatusView,
  type JobTone,
} from '../../../../utils/admin/dataExchange';

export function Part({
  title,
  description,
  actions,
  children,
  testID,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.part, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={testID}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {description ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{description}</Text> : null}
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      {children}
    </View>
  );
}

export function useToneColor(): (tone: JobTone) => string {
  const colors = useThemeColors();
  return tone =>
    tone === 'good'
      ? colors.successText
      : tone === 'bad'
        ? colors.errorText
        : tone === 'attention'
          ? colors.warningText
          : tone === 'working'
            ? colors.text
            : colors.textSecondary;
}

export function StatusBadge({ status, spinning = false }: { status: JobStatusView; spinning?: boolean }) {
  const color = useToneColor()(status.tone);
  return (
    <View style={[styles.badge, { borderColor: color }]} accessibilityLabel={`Status: ${status.label}`}>
      {spinning && status.tone === 'working' ? <ActivityIndicator size="small" color={color} /> : null}
      <Text style={[styles.badgeText, { color }]}>{status.label}</Text>
    </View>
  );
}

/** A time as the person's phone shows it, or "" when there is none. */
export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return clinicalDateOr(
    `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`,
    d,
    'dateTime',
  );
}

export function ReportCards({ report, mode }: { report: JobReport | null; mode: 'preview' | 'result' }) {
  const colors = useThemeColors();
  const rows = reportRows(report);
  const notTaken = notTakenLine(report);
  const reasons = reasonLines(report);
  const notes = report?.notes ?? [];

  if (rows.length === 0 && !notTaken) {
    return <Text style={[styles.body, { color: colors.textSecondary }]}>{emptyReportLine(report)}</Text>;
  }

  return (
    <View style={styles.stack}>
      {rows.map(row => (
        <View
          key={row.resourceType}
          style={[styles.reportCard, { borderColor: colors.border, backgroundColor: colors.backgroundSecondary }]}
          testID={`dx-report-${row.resourceType}`}
        >
          <Text style={[styles.label, { color: colors.text }]}>
            {row.label}
            {row.label !== row.resourceType ? (
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{`  ${row.resourceType}`}</Text>
            ) : null}
          </Text>
          <View style={styles.cells}>
            {reportRowCells(row, mode)
              .filter(cell => cell.value > 0 || cell.label === 'New' || cell.label === 'Added')
              .map(cell => {
                const strong =
                  (cell.label === 'Possible duplicate' || cell.label === 'Failed') && cell.value > 0;
                const color =
                  strong && cell.label === 'Failed' ? colors.errorText : strong ? colors.warningText : colors.textSecondary;
                return (
                  <Text key={cell.label} style={[styles.caption, { color }]}>{`${cell.label} ${cell.value}`}</Text>
                );
              })}
          </View>
        </View>
      ))}

      {reasons.length > 0 ? (
        <View style={styles.stackTight}>
          <Text style={[styles.label, { color: colors.text }]}>Why some records were skipped or failed</Text>
          {reasons.map((line, i) => (
            <Text key={`${i}-${line}`} style={[styles.caption, { color: colors.textSecondary }]}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}

      {notTaken ? (
        <View style={styles.stackTight}>
          <Text style={[styles.label, { color: colors.text }]}>In the file but not taken</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Firstline has no place for these yet. A later import can pick them up.
          </Text>
          <Text style={[styles.caption, { color: colors.text }]}>{notTaken}</Text>
        </View>
      ) : null}

      {notes.map((note, i) => (
        <Text key={`note-${i}`} style={[styles.caption, { color: colors.textSecondary }]}>
          {note}
        </Text>
      ))}
    </View>
  );
}

export const partStyles = StyleSheet.create({
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  label: { ...typeStyles.label },
  caption: { ...typeStyles.caption },
});

const styles = StyleSheet.create({
  part: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  title: { ...typeStyles.cardTitle },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: { ...typeStyles.caption },
  stack: { gap: spacing.sm },
  stackTight: { gap: spacing.xs },
  reportCard: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: spacing.xs },
  cells: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 2 },
  body: { ...typeStyles.body },
  label: { ...typeStyles.label },
  caption: { ...typeStyles.caption },
});

// apps/mobile/src/components/patient-chart/visits/VisitCard.tsx
// One visit: date and time, in person / video, status, reason, who; folded, a vitals line and
// counts; open, its vitals (edit, remove), the BMI worked out from height and weight, its lab
// results (read-only on the phone, Q80) and its notes.
import React from 'react';
import { VISIT_KIND, VISIT_STATUS, shown, shownInSentence } from '../../../i18n/words';
import { t } from '@firstline/shared/i18n';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { ChevronDown, ChevronRight, CloudOff, Pencil, Plus, Trash2 } from 'lucide-react-native';
import type { ObservationRow, UnitSystem } from '@firstline/shared/visits';
import { getNotePreview } from '@firstline/shared/patient-utils';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../utils/theme';
import { NOTE_TYPE_LABELS, type Note } from '../../../types/notes';
import { MeasureValue } from '../../units/MeasureValue';
import {
  CLASS_LABELS,
  STATUS_LABELS,
  formatNumber,
  formatObservationValue,
  isWaitingToSync,
  observationMeasure,
  vitalKeyOf,
  vitalsLine,
  type VisitView,
} from './visitsLogic';
import { formatDay, formatTime } from './useVisitsViewModel';
import { typeStyles, tabularNums } from '../../../theme/typography';
import { Button } from '../../ui/Button';

type Colors = ReturnType<typeof useThemeColors>;

interface Props {
  visit: VisitView;
  expanded: boolean;
  onToggle: () => void;
  /** The viewer's units (Q74): heights, weights and temperatures show in them. */
  unitSystem?: UnitSystem;
  notesById: Record<string, Note>;
  busyId: string | null;
  onAddVitals: (encounterId: string) => void;
  onEditVital: (o: ObservationRow) => void;
  onRemoveVital: (o: ObservationRow) => void;
  /** Remove the whole visit (Q95: undo for about 20 minutes). */
  onRemoveVisit?: (e: VisitView['encounter']) => void;
}

const SubTitle: React.FC<{ title: string; colors: Colors }> = ({ title, colors }) => (
  <Text style={[styles.subTitle, { color: colors.textSecondary }]} accessibilityRole="header">
    {title}
  </Text>
);

const WaitingChip: React.FC<{ colors: Colors }> = ({ colors }) => (
  <View
    style={[styles.chip, { backgroundColor: colors.surfaceTertiary }]}
    accessible
    accessibilityLabel="Saved on this phone, waiting to sync"
  >
    <CloudOff size={12} color={colors.textSecondary} />
    <Text style={[styles.chipText, { color: colors.textSecondary }]}>Waiting to sync</Text>
  </View>
);

export const VisitCard: React.FC<Props> = ({
  visit,
  expanded,
  onToggle,
  unitSystem = 'metric',
  notesById,
  busyId,
  onAddVitals,
  onEditVital,
  onRemoveVital,
  onRemoveVisit,
}) => {
  const colors = useThemeColors();
  const { encounter: e, vitals, labs, noteIds, bmi } = visit;
  const notes = noteIds.map((id) => notesById[id]).filter((n): n is Note => !!n);
  const day = formatDay(e.startAt);
  const time = formatTime(e.startAt);
  const showStatus = e.status !== 'finished';
  const line = vitalsLine(vitals, 4, unitSystem);
  const counts = [
    labs.length ? t('Labs {count}', { count: labs.length }) : null,
    notes.length ? t('Notes {count}', { count: notes.length }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const canAdd = e.status !== 'cancelled';

  return (
    <View
      style={[styles.card, { backgroundColor: colors.background, borderColor: colors.border }]}
      testID={`visit-${e.id}`}
    >
      <TouchableOpacity
        onPress={onToggle}
        style={styles.header}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={
          showStatus
            ? t('{kind} visit, {day}, {status}', { kind: shown(CLASS_LABELS[e.class], VISIT_KIND), day, status: shown(STATUS_LABELS[e.status], VISIT_STATUS) })
            : t('{kind} visit, {day}', { kind: shown(CLASS_LABELS[e.class], VISIT_KIND), day })
        }
      >
        {expanded ? (
          <ChevronDown size={18} color={colors.textSecondary} />
        ) : (
          <ChevronRight size={18} color={colors.textSecondary} />
        )}
        <View style={styles.headerText}>
          <View style={styles.titleLine}>
            <Text style={[styles.date, { color: colors.text }]}>{time ? `${day}, ${time}` : day}</Text>
            <View style={[styles.chip, { borderColor: colors.border, borderWidth: 1 }]}>
              <Text style={[styles.chipText, { color: colors.text }]}>{shown(CLASS_LABELS[e.class], VISIT_KIND)}</Text>
            </View>
            {showStatus && (
              <View style={[styles.chip, { backgroundColor: colors.surfaceTertiary }]}>
                <Text style={[styles.chipText, { color: colors.textSecondary }]}>{shown(STATUS_LABELS[e.status], VISIT_STATUS)}</Text>
              </View>
            )}
            {!e.recordedById && e.source === 'clinician' && <WaitingChip colors={colors} />}
          </View>
          {e.reasonText ? (
            <Text style={[styles.secondary, { color: colors.text }]} numberOfLines={expanded ? undefined : 2}>
              {e.reasonText}
            </Text>
          ) : null}
          {e.recordedByName ? (
            <Text style={[styles.secondary, { color: colors.textSecondary }]}>{e.recordedByName}</Text>
          ) : null}
          {!expanded && (line || counts) ? (
            <Text style={[styles.secondary, { color: colors.textSecondary }]} numberOfLines={3}>
              {[line, counts].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {!expanded && !line && !counts ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>No vitals, labs or notes</Text>
          ) : null}
        </View>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          <SubTitle title="Vitals" colors={colors} />
          {vitals.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>No vitals in this visit.</Text>
          ) : (
            vitals.map((o) => {
              const editable = vitalKeyOf(o) !== null;
              const busy = busyId === o.id;
              return (
                <View key={o.id} style={[styles.row, { borderColor: colors.border }]} testID={`vital-${o.id}`}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{shown(o.text)}</Text>
                    {observationMeasure(o, unitSystem) && o.valueNum !== null ? (
                      // In the viewer's units; tap for the value as entered (Q74).
                      <MeasureValue
                        value={o.valueNum}
                        unit={o.unit}
                        system={unitSystem}
                        style={[styles.rowValue, { color: colors.text }]}
                        testID={`vital-value-${o.id}`}
                      />
                    ) : (
                      <Text style={[styles.rowValue, { color: colors.text }]}>{formatObservationValue(o)}</Text>
                    )}
                    <View style={styles.rowMeta}>
                      {formatTime(o.effectiveAt) !== time || formatDay(o.effectiveAt) !== day ? (
                        <Text style={[styles.meta, { color: colors.textSecondary }]}>
                          {formatDay(o.effectiveAt) !== day
                            ? `${formatDay(o.effectiveAt)}, ${formatTime(o.effectiveAt)}`
                            : formatTime(o.effectiveAt)}
                        </Text>
                      ) : null}
                      {o.status === 'amended' && (
                        <Text style={[styles.meta, { color: colors.textSecondary }]}>Changed</Text>
                      )}
                      {isWaitingToSync(o) && <WaitingChip colors={colors} />}
                    </View>
                  </View>
                  {editable && (
                    <View style={styles.actions}>
                      {busy ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <>
                          <Button
                            variant="outline"
                            size="icon"
                            icon={Pencil}
                            onPress={() => onEditVital(o)}
                            accessibilityLabel={t('Edit {name}', { name: shownInSentence(o.text) })}
                          />
                          <Button
                            variant="outline"
                            size="icon"
                            icon={<Trash2 size={16} color={colors.errorText} />}
                            onPress={() => onRemoveVital(o)}
                            accessibilityLabel={t('Remove {name}', { name: shownInSentence(o.text) })}
                          />
                        </>
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
          {bmi !== null && (
            <View style={[styles.row, { borderColor: colors.border }]}>
              <View style={styles.rowText}>
                <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>BMI</Text>
                <Text style={[styles.rowValue, { color: colors.text }]}>{`${formatNumber(bmi)} kg/m²`}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>Worked out from height and weight</Text>
              </View>
            </View>
          )}
          {canAdd && (
            <Button
              variant="outline"
              leftIcon={Plus}
              onPress={() => onAddVitals(e.id)}
              style={styles.addButton}
              accessibilityLabel={`Add vitals to the visit of ${day}`}
            >
              Add vitals to this visit
            </Button>
          )}

          {labs.length > 0 && (
            <>
              <SubTitle title="Lab results" colors={colors} />
              {labs.map((o) => (
                <View key={o.id} style={[styles.row, { borderColor: colors.border }]} testID={`lab-${o.id}`}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{shown(o.text)}</Text>
                    <Text style={[styles.rowValue, { color: colors.text }]}>{formatObservationValue(o)}</Text>
                    {o.referenceRangeText ? (
                      <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Range ${o.referenceRangeText}`}</Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </>
          )}

          {notes.length > 0 && (
            <>
              <SubTitle title="Notes" colors={colors} />
              {notes.map((n) => (
                <View key={n.id} style={[styles.row, { borderColor: colors.border }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowValue, { color: colors.text }]}>
                      {NOTE_TYPE_LABELS[n.noteType] || n.noteType}
                      {n.draft ? ' (draft)' : ''}
                    </Text>
                    <Text style={[styles.secondary, { color: colors.textSecondary }]} numberOfLines={3}>
                      {getNotePreview(n)}
                    </Text>
                  </View>
                </View>
              ))}
            </>
          )}

          {onRemoveVisit && (
            <Button
              variant="destructive-quiet"
              leftIcon={Trash2}
              onPress={() => onRemoveVisit(e)}
              loading={busyId === e.id}
              style={styles.addButton}
              accessibilityLabel={`Remove the visit of ${day}`}
              testID={`remove-visit-${e.id}`}
            >
              Remove visit
            </Button>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    minHeight: 44,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  date: {
    ...typeStyles.bodyStrong,
    ...tabularNums,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: borderRadius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  chipText: {
    ...typeStyles.caption,
  },
  secondary: {
    ...typeStyles.caption,
  },
  empty: {
    ...typeStyles.caption,
    fontStyle: 'italic',
  },
  body: {
    gap: spacing.sm,
    paddingLeft: spacing.lg,
  },
  subTitle: {
    ...typeStyles.overline,
    marginTop: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.xs,
  },
  rowText: {
    flex: 1,
    minWidth: 160,
    gap: 2,
  },
  rowLabel: {
    ...typeStyles.caption,
  },
  // Vitals and lab values: the value role (16 pt, tabular figures), so numbers line up.
  rowValue: {
    ...typeStyles.value,
  },
  rowMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  meta: {
    ...typeStyles.caption,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  addButton: {
    alignSelf: 'flex-start',
    // Stays inside the card at the largest text sizes: the label wraps instead.
    maxWidth: '100%',
  },
});

// apps/mobile/src/components/patient-chart/medications/MedicationCard.tsx

import React from 'react';
import { plural, t } from '@firstline/shared/i18n';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import {
  AlertTriangle,
  Ban,
  ChevronDown,
  ChevronUp,
  FileText,
  Pill,
  Share2,
} from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { typeStyles, tabularNums } from '../../../theme/typography';
import { RxDetailField as DetailField } from './RxDetailField';
import {
  isRxOrder,
  formatMedicationDate,
  formatMedicationDateOnly,
  getMedicationDate,
  getMedicationItemCount,
  type AnyMedication,
} from './medicationUtils';
import {
  describePrescriptionCancellation,
  describePrescriptionDelivery,
} from '@firstline/shared/medications';
import { Button } from '../../ui/Button';

interface MedicationCardProps {
  item: AnyMedication;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  onShare?: (item: AnyMedication) => void;
}

export const MedicationCard: React.FC<MedicationCardProps> = ({
  item,
  isExpanded,
  onToggle,
  onShare,
}) => {
  const colors = useThemeColors();
  const isRx = isRxOrder(item);
  const delivery = isRx ? describePrescriptionDelivery(item) : null;
  const cancellation = isRx ? describePrescriptionCancellation(item) : null;
  const date = getMedicationDate(item);
  const itemCount = getMedicationItemCount(item);
  const doctorName = isRx ? item.prescribingDr : item.prescribingDr;
  const { fontScale } = useWindowDimensions();

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {/* Header */}
      <TouchableOpacity
        style={styles.header}
        onPress={() => onToggle(item.id)}
        activeOpacity={0.7}
      >
        <View style={styles.headerLeft}>
          {isRx ? (
            <FileText size={18} color={colors.primary} />
          ) : (
            <Pill size={18} color={colors.warning} />
          )}
          <View style={styles.headerText}>
            <Text style={[styles.typeLabel, { color: colors.text }]}>
              {isRx ? 'RX Prescription' : 'Med Request'}
            </Text>
            <Text style={[styles.countLabel, { color: colors.textSecondary }]}>
              {isRx
                ? plural(itemCount, { one: '# prescription', other: '# prescriptions' })
                : plural(itemCount, { one: '# medication', other: '# medications' })}
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          {isRx && onShare && (
            <Button
              variant="ghost"
              size="icon-sm"
              icon={<Share2 size={16} color={colors.primaryText} />}
              onPress={() => onShare(item)}
              accessibilityLabel="Send or share this prescription"
            />
          )}
          {isExpanded ? (
            <ChevronUp size={18} color={colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={colors.textSecondary} />
          )}
        </View>
      </TouchableOpacity>

      {/* Meta info */}
      <View style={styles.metaRow}>
        {doctorName ? (
          <Text style={[styles.doctorName, { color: colors.textSecondary }]}>
            Dr. {doctorName}
          </Text>
        ) : null}
        {isRx && item.doctorSpecialty ? (
          <Text style={[styles.specialty, { color: colors.textSecondary }]}>
            {item.doctorSpecialty}
          </Text>
        ) : null}
      </View>

      {/* Date */}
      <Text style={[styles.date, { color: colors.textSecondary }]}>
        {formatMedicationDate(date)}
      </Text>

      {/* Delivery status — worded by the shared helper so web says the same.
          On the card rather than only in the sheet, so staff can see at a
          glance which scripts never reached their patient. */}
      {isRx && delivery && (
        <View style={styles.deliveryRow}>
          {/* Cancelled leads: "Sent · opened" on its own reads as a live
              script, which is the opposite of what happened. */}
          {cancellation && (
            <View style={styles.deliveryWarningRow}>
              <Ban size={12} color={colors.error} />
              <Text style={[styles.deliveryWarning, { color: colors.error }]}>
                {cancellation.headline}
                {cancellation.reason ? ` — ${cancellation.reason}` : ''}
              </Text>
            </View>
          )}
          <Text style={[styles.deliveryText, { color: colors.textSecondary }]}>
            {delivery.summary}
          </Text>
          {delivery.warning && (
            <View style={styles.deliveryWarningRow}>
              <AlertTriangle size={12} color={colors.error} />
              <Text style={[styles.deliveryWarning, { color: colors.error }]}>
                {delivery.warning}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Expanded content */}
      {isExpanded && (
        <View style={[styles.expandedContent, { borderTopColor: colors.border }]}>
          {isRx && item.city ? (
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>City:</Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>{item.city}</Text>
            </View>
          ) : null}
          {isRx && item.validTill ? (
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Valid Till:</Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>
                {formatMedicationDateOnly(item.validTill)}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {isRx ? 'Prescriptions' : 'Medications'}
          </Text>

          {isRx
            ? (item.prescriptions || []).map((med: any, idx: number) => (
                <View
                  key={`rx-${idx}`}
                  style={[styles.medItem, { backgroundColor: colors.surfaceSecondary }]}
                >
                  <DetailField label="Diagnosis" value={med.diagnosis} colors={colors} fontScale={fontScale} />
                  <DetailField label="Medication" value={med.medication} colors={colors} fontScale={fontScale} strong />
                  <DetailField label="Dosage" value={med.dosage} colors={colors} fontScale={fontScale} strong tabular />
                  <DetailField label="Frequency" value={med.frequency} colors={colors} fontScale={fontScale} />
                </View>
              ))
            : (item.medications || []).map((med, idx) => (
                <View
                  key={`med-${idx}`}
                  style={[styles.medItem, { backgroundColor: colors.surfaceSecondary }]}
                >
                  <DetailField label="Diagnosis" value={med.diagnosis} colors={colors} fontScale={fontScale} />
                  <DetailField label="Medication" value={med.medication} colors={colors} fontScale={fontScale} strong />
                  <DetailField label="Dosage" value={med.dosage} colors={colors} fontScale={fontScale} strong tabular />
                  <DetailField label="Frequency" value={med.frequency} colors={colors} fontScale={fontScale} />
                  <DetailField label="Quantity" value={med.quantity} colors={colors} fontScale={fontScale} tabular />
                </View>
              ))}

          {itemCount === 0 && (
            <Text style={[styles.emptyMeds, { color: colors.textSecondary }]}>
              {isRx ? t('No prescriptions listed.') : t('No medications listed.')}
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerText: {
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  typeLabel: {
    ...typeStyles.cardTitle,
  },
  countLabel: {
    ...typeStyles.caption,
    ...tabularNums,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    marginTop: 8,
  },
  doctorName: {
    ...typeStyles.label,
  },
  specialty: {
    ...typeStyles.caption,
    fontStyle: 'italic',
  },
  date: {
    ...typeStyles.caption,
    ...tabularNums,
    marginTop: 4,
  },
  deliveryRow: {
    marginTop: 4,
    gap: 3,
  },
  deliveryText: {
    ...typeStyles.caption,
  },
  deliveryWarningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deliveryWarning: {
    ...typeStyles.caption,
    flex: 1,
  },
  expandedContent: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  detailRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    marginBottom: 6,
    gap: 6,
  },
  detailLabel: {
    ...typeStyles.label,
  },
  detailValue: {
    ...typeStyles.body,
    flex: 1,
  },
  sectionTitle: {
    ...typeStyles.bodyStrong,
    marginTop: 8,
    marginBottom: 8,
  },
  medItem: {
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  emptyMeds: {
    ...typeStyles.body,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 12,
  },
});

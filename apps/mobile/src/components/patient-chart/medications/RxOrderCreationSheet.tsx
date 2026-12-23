// apps/mobile/src/components/patient-chart/medications/RxOrderCreationSheet.tsx

import React, { useCallback } from 'react';
import { clinicalDateOr, t } from '@firstline/shared/i18n';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Plus, Trash2, UserCheck } from 'lucide-react-native';
import { BottomSheet } from '../../BottomSheet';
import { FormFooter, FormLayout } from '../../form/FormLayout';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing } from '../../../utils/theme';
import { useRxOrderForm } from './useRxOrderForm';
import { usePatientChart } from '../PatientChartContext';
import { usePatientEncounters } from '../../../hooks/usePatientEncounters';
import { VisitPickerField } from '../visits/VisitPickerField';

interface RxOrderCreationSheetProps {
  visible: boolean;
  onClose: () => void;
  patientId: string;
}

export const RxOrderCreationSheet: React.FC<RxOrderCreationSheetProps> = ({
  visible,
  onClose,
  patientId,
}) => {
  const colors = useThemeColors();
  const { patientInfo } = usePatientChart();
  // The prescription's visit (Q110): the patient's visits on this phone, offline ones included.
  const { encounters } = usePatientEncounters(patientId);
  const vm = useRxOrderForm(patientId, encounters);

  const handleSubmit = useCallback(async () => {
    const success = await vm.submit();
    if (success) onClose();
  }, [vm, onClose]);


  return (
    <BottomSheet
      hideTabBarWhileOpen
      visible={visible}
      onClose={onClose}
      title="New RX Prescription"
      snapPoint={90}
      startExpanded
      showHandle
      showCloseButton
      rawContent
    >
      <View style={styles.sheetContent}>
        {/* Doctor & Patient Info */}
        <View style={[styles.infoBar, { borderBottomColor: colors.border }]}>
          <View style={styles.infoRow}>
            <UserCheck size={14} color={colors.textTertiary} />
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              Dr. {vm.form.prescribingDr} ({vm.form.doctorSpecialty})
            </Text>
          </View>
          <Text style={[styles.infoText, { color: colors.textTertiary }]}>
            {t('Patient: {name} | City: {city}', {
              name: patientInfo?.patientName || t('Unknown'),
              city: vm.form.city || t('N/A'),
            })}
          </Text>
          <Text style={[styles.infoText, { color: colors.textTertiary }]}>
            {t('Valid Till: {date}', {
              date: clinicalDateOr(
                vm.form.validTill.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
                vm.form.validTill,
              ),
            })}
          </Text>
        </View>

        {/* The shared form layout: the submit button stays in the footer above the keyboard
            while the list of items grows (UI-10). */}
        <FormLayout
          contentContainerStyle={styles.scrollContent}
          footer={
            <FormFooter
              onSubmit={() => void handleSubmit()}
              submitLabel="Create RX Prescription"
              submitting={vm.isLoading}
              submitDisabled={!vm.isFormComplete}
              submitTestID="rx-submit"
            />
          }
        >
          <VisitPickerField encounters={encounters} value={vm.rxVisitId} onChange={vm.setRxVisit} />
          {/* Prescriptions */}
          {vm.form.prescriptions.map((prescription, index) => (
            <View key={index} style={[styles.prescriptionCard, { backgroundColor: colors.surfaceSecondary }]}>
              <View style={styles.prescriptionHeader}>
                <Text style={[styles.prescriptionTitle, { color: colors.text }]}>
                  {t('Prescription {number}', { number: index + 1 })}
                </Text>
                {vm.form.prescriptions.length > 1 && (
                  <TouchableOpacity
                    onPress={() => vm.removePrescription(index)}
                    hitSlop={{ top: 13, bottom: 13, left: 13, right: 13 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove item ${index + 1}`}
                  >
                    <Trash2 size={18} color={colors.error} />
                  </TouchableOpacity>
                )}
              </View>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Diagnosis</Text>
              <TextInput
                style={[styles.input, styles.multilineInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                value={prescription.diagnosis}
                onChangeText={v => vm.updatePrescription(index, 'diagnosis', v)}
                placeholder="Diagnosis"
                placeholderTextColor={colors.textTertiary}
                multiline
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Medication</Text>
              <TextInput
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                value={prescription.medication}
                onChangeText={v => vm.updatePrescription(index, 'medication', v)}
                placeholder="Medication name"
                placeholderTextColor={colors.textTertiary}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Dosage</Text>
              <TextInput
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                value={prescription.dosage}
                onChangeText={v => vm.updatePrescription(index, 'dosage', v)}
                placeholder="Dosage"
                placeholderTextColor={colors.textTertiary}
              />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Frequency</Text>
              <TextInput
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                value={prescription.frequency}
                onChangeText={v => vm.updatePrescription(index, 'frequency', v)}
                placeholder="Frequency"
                placeholderTextColor={colors.textTertiary}
              />
            </View>
          ))}

          {/* Add Prescription Button */}
          <TouchableOpacity
            style={[styles.addPrescriptionButton, { borderColor: colors.primary }]}
            onPress={vm.addPrescription}
          >
            <Plus size={18} color={colors.primary} />
            <Text style={[styles.addPrescriptionText, { color: colors.primary }]}>
              Add Prescription
            </Text>
          </TouchableOpacity>

        </FormLayout>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  sheetContent: {
    flex: 1,
  },
  infoBar: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    gap: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoText: {
    fontSize: 12,
    fontWeight: '500',
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  prescriptionCard: {
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  prescriptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  prescriptionTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 60,
    textAlignVertical: 'top',
  },
  addPrescriptionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    marginBottom: 16,
  },
  addPrescriptionText: {
    fontSize: 14,
    fontWeight: '500',
  },
});

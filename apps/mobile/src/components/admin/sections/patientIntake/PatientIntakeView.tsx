// apps/mobile/src/components/admin/sections/patientIntake/PatientIntakeView.tsx
// Admin → Telegram Intake Messages: the texts the patient bot sends to a new patient, the
// same setting as the web admin's Patient Intake section.
import React from 'react';
import { clinicalDateOr } from '@firstline/shared/i18n';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { usePatientIntakeViewModel } from '../../../../viewModels/admin/usePatientIntakeViewModel';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { Button } from '../../../ui';
import { ErrorState, LoadingState } from '../../shared';

const lineHeight = (size: number) => Math.round(size * 1.25);

export const PatientIntakeView: React.FC = () => {
  const colors = useThemeColors();
  const vm = usePatientIntakeViewModel();

  if (vm.isLoading) return <LoadingState message="Loading intake messages..." />;
  if (vm.loadError) return <ErrorState message={vm.loadError} onRetry={() => void vm.load()} />;

  const handleSave = async () => {
    const result = await vm.save();
    if (result.ok) {
      Alert.alert('Saved', 'The patient bot uses these messages from now on.');
    } else {
      Alert.alert("Couldn't save", result.message);
    }
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.backgroundSecondary, color: colors.text, borderColor: colors.border },
  ];

  return (
    <View style={styles.container}>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        What the patient bot sends on Telegram when a new patient starts a chat, and after they
        finish the intake form.
      </Text>

      <Text style={[styles.label, { color: colors.text }]}>Intake message *</Text>
      <TextInput
        style={inputStyle}
        value={vm.draft.intakeMessage}
        onChangeText={vm.setIntakeMessage}
        placeholder="Welcome! Please complete your registration."
        placeholderTextColor={colors.textSecondary}
        multiline
        editable={!vm.isSaving}
        accessibilityLabel="Intake message"
      />

      <Text style={[styles.label, { color: colors.text }]}>Confirmation message</Text>
      <TextInput
        style={inputStyle}
        value={vm.draft.confirmationMessage}
        onChangeText={vm.setConfirmationMessage}
        placeholder="Thank you for joining! We'll guide you through the next steps."
        placeholderTextColor={colors.textSecondary}
        multiline
        editable={!vm.isSaving}
        accessibilityLabel="Confirmation message"
      />

      {vm.saved.updatedBy || vm.saved.updatedAt ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Last saved
          {vm.saved.updatedBy ? ` by ${vm.saved.updatedBy}` : ''}
          {vm.saved.updatedAt ? ` on ${clinicalDateOr(new Date(vm.saved.updatedAt).toLocaleDateString(), new Date(vm.saved.updatedAt))}` : ''}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          variant="outline"
          disabled={!vm.hasUnsavedChanges || vm.isSaving}
          onPress={vm.discardChanges}
          style={styles.action}
        >
          Discard
        </Button>
        <Button
          disabled={!vm.hasUnsavedChanges || vm.isSaving}
          onPress={() => void handleSave()}
          style={styles.action}
        >
          {vm.isSaving ? 'Saving…' : 'Save'}
        </Button>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: spacing.base,
    gap: spacing.sm,
  },
  intro: {
    fontSize: typography.fontSize.sm,
    lineHeight: lineHeight(typography.fontSize.sm),
    marginBottom: spacing.sm,
  },
  label: {
    fontSize: typography.fontSize.sm,
    lineHeight: lineHeight(typography.fontSize.sm),
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.sm,
  },
  input: {
    minHeight: 88,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.base,
    lineHeight: lineHeight(typography.fontSize.base),
    textAlignVertical: 'top',
  },
  meta: {
    fontSize: typography.fontSize.xs,
    lineHeight: lineHeight(typography.fontSize.xs),
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  action: {
    flex: 1,
  },
});

export default PatientIntakeView;

// apps/mobile/src/components/admin/sections/patientIntake/PatientIntakeView.tsx
// Admin → Telegram Intake Messages: the texts the patient bot sends to a new patient, the
// same setting and choices as the web admin's Patient Intake section: use the default
// message (with a language), send a custom confirmation, a plain preview, and the previous
// settings. Rules: utils/patientIntakeMessages.ts.
import React from 'react';
import { clinicalDateOr } from '@firstline/shared/i18n';
import { Alert, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { usePatientIntakeViewModel } from '../../../../viewModels/admin/usePatientIntakeViewModel';
import {
  BUILT_IN_CONFIRMATION_NOTE,
  INTAKE_PROMPT_LANGUAGES,
} from '../../../../utils/patientIntakeMessages';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { Button } from '../../../ui/Button';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { ErrorState, LoadingState } from '../../shared';

const lineHeight = (size: number) => Math.round(size * 1.25);

/** A switch row: the whole row is one switch for touch and VoiceOver. */
function SwitchRow({
  label,
  help,
  value,
  disabled,
  onChange,
}: {
  label: string;
  help: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      style={styles.switchRow}
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={help}
      accessibilityState={{ checked: value, disabled }}
    >
      <View style={styles.flex}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.help, { color: colors.textSecondary }]}>{help}</Text>
      </View>
      <View pointerEvents="none">
        <ToggleSwitch value={value} onValueChange={onChange} disabled={disabled} />
      </View>
    </Pressable>
  );
}

function formatWhen(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : '';
}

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

  const { draft, preview } = vm;
  const useDefault = draft.mode === 'default';
  const inputStyle = [
    styles.input,
    { backgroundColor: colors.backgroundSecondary, color: colors.text, borderColor: colors.border },
  ];
  const lockedInputStyle = { color: colors.textSecondary, backgroundColor: colors.surfaceSecondary };

  return (
    <View style={styles.container}>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        What the patient bot sends on Telegram when a new patient starts a chat, and after they
        finish the intake form. Every patient gets the same intake message.
      </Text>

      <SwitchRow
        label="Use the default intake message"
        help="A stock message in the language you pick. Turn it off to write your own."
        value={useDefault}
        disabled={vm.isSaving}
        onChange={vm.setDefaultMessage}
      />

      {useDefault ? (
        <View style={styles.gap}>
          <Text style={[styles.label, { color: colors.text }]}>Language</Text>
          <View style={styles.choices} accessibilityRole="radiogroup">
            {INTAKE_PROMPT_LANGUAGES.map(language => {
              const on = language === draft.language;
              return (
                <TouchableOpacity
                  key={language}
                  disabled={vm.isSaving}
                  onPress={() => vm.setLanguage(language)}
                  accessibilityRole="radio"
                  accessibilityLabel={language}
                  accessibilityState={{ selected: on, disabled: vm.isSaving }}
                  style={[
                    styles.choice,
                    {
                      borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.primary : colors.surface,
                    },
                  ]}
                >
                  <Text style={[styles.choiceText, { color: on ? colors.textInverse : colors.text }]}>
                    {language}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      <Text style={[styles.label, { color: colors.text }]}>Intake message *</Text>
      <TextInput
        style={[inputStyle, useDefault && lockedInputStyle]}
        value={draft.intakeMessage}
        onChangeText={vm.setIntakeMessage}
        placeholder="Enter patient intake message..."
        placeholderTextColor={colors.placeholder}
        multiline
        editable={!vm.isSaving && !useDefault}
        accessibilityLabel="Intake message"
        accessibilityHint={useDefault ? 'Turn off the default message to write your own.' : undefined}
      />

      <SwitchRow
        label="Send a custom confirmation message"
        help="Sent after the patient finishes the form. Off: the built-in thank-you in the patient's language."
        value={draft.customConfirmation}
        disabled={vm.isSaving}
        onChange={vm.setCustomConfirmation}
      />

      {draft.customConfirmation ? (
        <TextInput
          style={inputStyle}
          value={draft.confirmationMessage}
          onChangeText={vm.setConfirmationMessage}
          placeholder="Enter confirmation message..."
          placeholderTextColor={colors.placeholder}
          multiline
          editable={!vm.isSaving}
          accessibilityLabel="Confirmation message"
        />
      ) : null}

      {vm.saved.updatedBy || vm.saved.updatedAt ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {`Last saved${vm.saved.updatedBy ? ` by ${vm.saved.updatedBy}` : ''}${
            vm.saved.updatedAt ? ` on ${clinicalDateOr(new Date(vm.saved.updatedAt).toLocaleDateString(), new Date(vm.saved.updatedAt))}` : ''
          }`}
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

      {/* Preview */}
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
          Telegram preview
        </Text>
        <View
          style={[styles.bubble, { backgroundColor: colors.surfaceSecondary }]}
          accessibilityLabel={`Bot: ${preview.intake}`}
        >
          <Text style={[styles.bubbleFrom, { color: colors.textSecondary }]}>Patient bot</Text>
          <Text
            style={[
              styles.bubbleText,
              { color: preview.hasIntake ? colors.text : colors.textSecondary },
            ]}
          >
            {preview.intake}
          </Text>
        </View>
        <View style={[styles.bubble, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.bubbleFrom, { color: colors.textSecondary }]}>Patient bot</Text>
          <Text style={[styles.bubbleText, { color: colors.text }]}>
            A link to the patient's own intake form.
          </Text>
        </View>
        {preview.confirmation ? (
          <View
            style={[styles.bubble, { backgroundColor: colors.surfaceSecondary }]}
            accessibilityLabel={`Bot, after the form: ${preview.confirmation}`}
          >
            <Text style={[styles.bubbleFrom, { color: colors.textSecondary }]}>
              Patient bot, after the form
            </Text>
            <Text style={[styles.bubbleText, { color: colors.text }]}>{preview.confirmation}</Text>
          </View>
        ) : (
          <Text style={[styles.help, { color: colors.textSecondary }]}>
            {BUILT_IN_CONFIRMATION_NOTE}
          </Text>
        )}
      </View>

      {/* Previous settings */}
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
          Previous settings
        </Text>
        {vm.history.length === 0 ? (
          <Text style={[styles.help, { color: colors.textSecondary }]}>Nothing saved yet.</Text>
        ) : (
          vm.history.map(row => (
            <View key={row.id} style={[styles.historyRow, { borderColor: colors.border }]}>
              <Text style={[styles.historyText, { color: colors.text }]} numberOfLines={3}>
                {row.intakeMessage}
              </Text>
              {row.confirmationMessage ? (
                <Text
                  style={[styles.help, { color: colors.textSecondary }]}
                  numberOfLines={2}
                >
                  {`Confirmation: ${row.confirmationMessage}`}
                </Text>
              ) : null}
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {`${row.modeLabel} · ${row.updatedBy}${row.updatedAt ? ` · ${formatWhen(row.updatedAt)}` : ''}`}
              </Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: spacing.base,
    gap: spacing.sm,
  },
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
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
  help: {
    fontSize: typography.fontSize.sm,
    lineHeight: lineHeight(typography.fontSize.sm),
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  choiceText: {
    fontSize: typography.fontSize.sm,
    lineHeight: lineHeight(typography.fontSize.sm),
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
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  cardTitle: {
    fontSize: typography.fontSize.base,
    lineHeight: lineHeight(typography.fontSize.base),
    fontWeight: typography.fontWeight.semibold,
  },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '90%',
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  bubbleFrom: {
    fontSize: typography.fontSize.xs,
    lineHeight: lineHeight(typography.fontSize.xs),
  },
  bubbleText: {
    fontSize: typography.fontSize.base,
    lineHeight: lineHeight(typography.fontSize.base),
  },
  historyRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    gap: 2,
  },
  historyText: {
    fontSize: typography.fontSize.sm,
    lineHeight: lineHeight(typography.fontSize.sm),
  },
});

export default PatientIntakeView;

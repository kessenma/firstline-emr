// apps/mobile/src/components/admin/sections/organizationProfile/OrgDetailsSheet.tsx
//
// Organization Profile → Edit details on the phone (admin parity M6c, plan D13): the web's
// details form in a sheet of its own instead of a long form inside the list. Same fields, hints
// and route; a refused save stays in the sheet with each field's error under it and the
// server's sentence above the buttons.

import React from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { FormFooter, FormLayout } from '../../../form/FormLayout';
import { DETAIL_FIELDS, type DetailKey, type DetailsForm } from '../../../../utils/admin/orgProfileAdmin';

interface Props {
  visible: boolean;
  details: DetailsForm;
  fieldErrors: Record<string, string>;
  saving: boolean;
  /** The server's sentence for a refused save. */
  error: string | null;
  onChange: (key: DetailKey, value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}

export function OrgDetailsSheet(props: Props) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onCancel}>
      <SafeAreaProvider>
        <SheetBody {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function SheetBody({ details, fieldErrors, saving, error, onChange, onCancel, onSave }: Props) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.sheet, { backgroundColor: colors.background }]} testID="org-details-sheet">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Organization details
        </Text>
        <TouchableOpacity onPress={onCancel} accessibilityRole="button" accessibilityLabel="Close">
          <X size={24} color={colors.text} />
        </TouchableOpacity>
      </View>
      <FormLayout
        contentContainerStyle={styles.body}
        bottomInset={insets.bottom}
        error={error}
        footer={
          <FormFooter
            onCancel={onCancel}
            onSubmit={onSave}
            submitLabel="Save details"
            submitting={saving}
            submitTestID="org-details-save"
          />
        }
      >
        {DETAIL_FIELDS.map(field => {
          const fieldError = fieldErrors[field.key];
          return (
            <View key={field.key} style={styles.field}>
              <Text style={[styles.label, { color: colors.text }]}>{field.label}</Text>
              <TextInput
                value={details[field.key]}
                onChangeText={v => onChange(field.key, v)}
                accessibilityLabel={field.label}
                accessibilityHint={fieldError ?? field.hint}
                testID={`org-field-${field.key}`}
                editable={!saving}
                multiline={field.multiline}
                numberOfLines={field.multiline ? 3 : 1}
                keyboardType={field.keyboard ?? 'default'}
                autoCapitalize={field.keyboard ? 'none' : field.multiline ? 'sentences' : 'words'}
                autoCorrect={!field.keyboard}
                style={[
                  styles.input,
                  field.multiline && styles.multiline,
                  {
                    color: colors.text,
                    backgroundColor: colors.surface,
                    borderColor: fieldError ? colors.error : colors.border,
                  },
                ]}
              />
              {fieldError ? (
                <Text style={[styles.caption, { color: colors.error }]} accessibilityRole="alert">
                  {fieldError}
                </Text>
              ) : field.hint ? (
                <Text style={[styles.caption, { color: colors.textSecondary }]}>{field.hint}</Text>
              ) : null}
            </View>
          );
        })}
      </FormLayout>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  title: { ...typeStyles.sectionTitle, flex: 1 },
  body: { paddingHorizontal: spacing.base, gap: spacing.md, paddingBottom: spacing.lg },
  field: { gap: spacing.xs },
  label: { ...typeStyles.label },
  caption: { ...typeStyles.caption },
  input: {
    ...typeStyles.body,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
});

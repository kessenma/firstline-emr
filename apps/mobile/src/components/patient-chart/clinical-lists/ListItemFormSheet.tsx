// apps/mobile/src/components/patient-chart/clinical-lists/ListItemFormSheet.tsx
// Add / edit one clinical list item in a bottom sheet. Fields depend on the kind (dates,
// relation, reaction and severity, dose). Problems get an ICD-10 code search that works offline
// (Q42, CodePickerField). Other codes (imported, or on other kinds) are shown read-only and
// kept: an edit writes only the fields that changed.
//
// Hooks run in this component's body (outside the sheet's Portal) and plain values go into
// the sheet's children: the Portal detaches React context (chart CLAUDE.md, BottomSheet).
// Mount it next to ClinicalListsView, never inside another sheet.
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, ActivityIndicator } from 'react-native';
import {
  ALLERGY_SEVERITIES,
  KIND_COPY,
  SEVERITY_LABELS,
  displayCode,
  todayISO,
  type ListItemDraft,
} from '@firstline/shared/clinical';
import { BottomSheet, BottomSheetTextInput } from '../../BottomSheet';
import { useIsDarkMode, useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { useClinicalLists } from './ClinicalListsContext';
import { canPickCode, draftWithCode, formatDateTyping } from './clinicalListsLogic';
import { CodePickerField } from './CodePickerField';
import { useProblemCodeSearch } from './useProblemCodeSearch';
import { useOrgProfile } from '../../../hooks/useOrgProfile';
import { phoneCodeListOr } from '@firstline/shared/org';

type Colors = ReturnType<typeof useThemeColors>;

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  colors: Colors;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
  autoFocus?: boolean;
  testID?: string;
}> = ({ label, value, onChange, colors, placeholder, maxLength, multiline, autoFocus, testID }) => (
  <View style={styles.field}>
    <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
    <BottomSheetTextInput
      style={[
        styles.input,
        multiline && styles.multiline,
        { color: colors.text, borderColor: colors.border, backgroundColor: colors.background },
      ]}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      maxLength={maxLength}
      multiline={multiline}
      autoFocus={autoFocus}
      accessibilityLabel={label}
      testID={testID}
    />
  </View>
);

const DateField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  colors: Colors;
}> = ({ label, value, onChange, colors }) => (
  <View style={styles.field}>
    <Text style={[styles.label, { color: colors.textSecondary }]}>{`${label} (optional)`}</Text>
    <View style={styles.dateRow}>
      <BottomSheetTextInput
        style={[
          styles.input,
          styles.dateInput,
          { color: colors.text, borderColor: colors.border, backgroundColor: colors.background },
        ]}
        value={value}
        onChangeText={(t) => onChange(formatDateTyping(t))}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.textTertiary}
        keyboardType="number-pad"
        maxLength={10}
        accessibilityLabel={`${label}, year month day`}
      />
      <TouchableOpacity
        style={[styles.smallButton, { borderColor: colors.border }]}
        onPress={() => onChange(todayISO())}
        accessibilityRole="button"
        accessibilityLabel={`${label}: today`}
      >
        <Text style={[styles.smallButtonText, { color: colors.primary }]}>Today</Text>
      </TouchableOpacity>
      {value !== '' && (
        <TouchableOpacity
          style={[styles.smallButton, { borderColor: colors.border }]}
          onPress={() => onChange('')}
          accessibilityRole="button"
          accessibilityLabel={`Clear ${label}`}
        >
          <Text style={[styles.smallButtonText, { color: colors.textSecondary }]}>Clear</Text>
        </TouchableOpacity>
      )}
    </View>
  </View>
);

export const ListItemFormSheet: React.FC = () => {
  const colors = useThemeColors();
  const isDark = useIsDarkMode();
  const vm = useClinicalLists();
  const { form } = vm;
  const copy = KIND_COPY[form.kind];
  const draft = form.draft;
  const set = <K extends keyof ListItemDraft>(key: K, value: ListItemDraft[K]) =>
    vm.setDraft({ ...draft, [key]: value });
  const pickCode = canPickCode(form.kind, form.mode === 'edit' ? form.item : null);
  // The organization's offline code list (Q93), cached per server with its profile.
  const { profile: orgProfile } = useOrgProfile();
  const codeSearch = useProblemCodeSearch(form.visible && pickCode, {}, phoneCodeListOr(orgProfile?.phoneCodeList));
  // Read-only: a code the phone doesn't edit (imported, or on another kind).
  const code = !pickCode && form.mode === 'edit' && form.item ? displayCode(form.item) : null;
  const showEnd =
    !!copy.endDateLabel && (form.mode === 'edit' || (form.kind === 'medication' && draft.inactive));
  const title = form.mode === 'add' ? `Add ${copy.noun}` : `Edit ${copy.noun}`;

  return (
    <BottomSheet
      hideTabBarWhileOpen
      visible={form.visible}
      onClose={vm.closeForm}
      title={title}
      // Opens at 90%, not startExpanded. (Closing a full-screen sheet used to show the app's tab
      // bar over the chart's bottom bar; tab bar holds per key in TabBarVisibilityContext fix that.)
      snapPoint={90}
      showHandle
      showCloseButton
    >
      <View style={styles.body}>
        <Field
          label={copy.textLabel}
          value={draft.text}
          onChange={(v) => set('text', v)}
          colors={colors}
          placeholder={copy.textPlaceholder}
          maxLength={2000}
          autoFocus={form.mode === 'add'}
          testID="list-item-text"
        />

        {code && form.item && (
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Code</Text>
            <View style={[styles.codeBox, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}>
              <Text style={[styles.codeValue, { color: colors.text }]}>
                {form.item.codeDisplay ? `${code} · ${form.item.codeDisplay}` : code}
              </Text>
            </View>
            <Text style={[styles.help, { color: colors.textSecondary }]}>
              Not editable on the phone. It stays when you save here.
            </Text>
          </View>
        )}

        {pickCode && (
          <CodePickerField
            code={draft.code}
            search={codeSearch}
            onPick={(entry) => {
              vm.setDraft(draftWithCode(draft, entry));
              codeSearch.clear();
            }}
            onRemove={() => vm.setDraft(draftWithCode(draft, null))}
            colors={colors}
          />
        )}

        {form.kind === 'family_history' && (
          <Field
            label="Relation"
            value={draft.relation}
            onChange={(v) => set('relation', v)}
            colors={colors}
            placeholder="e.g. Mother"
            maxLength={255}
          />
        )}

        {form.kind === 'allergy' && (
          <>
            <Field
              label="Reaction"
              value={draft.reaction}
              onChange={(v) => set('reaction', v)}
              colors={colors}
              placeholder="e.g. Rash"
              maxLength={255}
            />
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Severity</Text>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {(['', ...ALLERGY_SEVERITIES] as const).map((s) => {
                  const selected = draft.severity === s;
                  return (
                    <TouchableOpacity
                      key={s || 'none'}
                      style={[
                        styles.chip,
                        { borderColor: selected ? colors.primary : colors.border },
                        selected && { backgroundColor: colors.primary },
                      ]}
                      onPress={() => set('severity', s)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: selected ? colors.textInverse : colors.text },
                        ]}
                      >
                        {s === '' ? 'Not recorded' : SEVERITY_LABELS[s]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        )}

        {form.kind === 'medication' && (
          <Field
            label="Dose and how often"
            value={draft.doseText}
            onChange={(v) => set('doseText', v)}
            colors={colors}
            placeholder="e.g. 500 mg twice daily"
            maxLength={255}
          />
        )}

        {form.kind === 'medication' && form.mode === 'add' && (
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.text }]}>
              The patient no longer takes this (previous medicine)
            </Text>
            <Switch
              value={draft.inactive}
              onValueChange={(v) => set('inactive', v)}
              accessibilityLabel="The patient no longer takes this (previous medicine)"
            />
          </View>
        )}

        {copy.startDateLabel && (
          <DateField
            label={copy.startDateLabel}
            value={draft.startDate}
            onChange={(v) => set('startDate', v)}
            colors={colors}
          />
        )}
        {showEnd && copy.endDateLabel && (
          <DateField
            label={copy.endDateLabel}
            value={draft.endDate}
            onChange={(v) => set('endDate', v)}
            colors={colors}
          />
        )}

        <Field
          label="Note (optional)"
          value={draft.note}
          onChange={(v) => set('note', v)}
          colors={colors}
          maxLength={4000}
          multiline
        />

        {form.error && (
          <Text style={[styles.error, { color: isDark ? colors.error : colors.errorDark }]} accessibilityRole="alert">
            {form.error}
          </Text>
        )}

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.footerButton, styles.outline, { borderColor: colors.border }]}
            onPress={vm.closeForm}
            disabled={form.saving}
            accessibilityRole="button"
          >
            <Text style={[styles.footerText, { color: colors.text }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.footerButton, { backgroundColor: colors.primary }]}
            onPress={() => void vm.submitForm()}
            disabled={form.saving}
            accessibilityRole="button"
            testID="list-item-save"
          >
            {form.saving ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Text style={[styles.footerText, { color: colors.textInverse }]}>
                {form.mode === 'add' ? `Add ${copy.noun}` : 'Save'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
        <Text style={[styles.help, { color: colors.textSecondary }]}>
          Saved on this phone first; it reaches the server when the phone is online.
        </Text>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: typography.fontSize.md,
    minHeight: 44,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dateInput: {
    flex: 1,
  },
  smallButton: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  smallButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  codeBox: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  codeValue: {
    fontSize: typography.fontSize.base,
  },
  help: {
    fontSize: typography.fontSize.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: typography.fontSize.base,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchLabel: {
    flex: 1,
    fontSize: typography.fontSize.base,
  },
  error: {
    fontSize: typography.fontSize.base,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'flex-end',
  },
  footerButton: {
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: {
    borderWidth: 1,
  },
  footerText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
});

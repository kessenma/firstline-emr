// apps/mobile/src/components/admin/sections/existingUsers/UserEditPage.tsx
// The person sheet's edit page: the fields the web's admin edit changes (names, account type,
// specialties, languages, countries, gender, date of birth). Long lists open as a page of
// their own (OptionPickerPage); the date opens the shared date picker. The route's refusal
// shows under the form, word for word.
import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ChevronRight, Mail } from 'lucide-react-native';
import { accountTypeWord } from '@firstline/shared/patient';
import { MAX_DOCTOR_SPECIALTIES, STORED_ACCOUNT_TYPES, isClinician } from '@firstline/shared/user';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { DatePickerField } from '../../../form/DatePickerField';
import { Button } from '../../../ui/Button';
import { LanguageLevelRows } from '../../../profile/LanguageLevelRows';
import { withLanguageLevel } from '../../../../utils/knownLanguages';
import { languageChipLabel } from '@firstline/shared/constants/knownLanguages';
import {
  ADMIN_GENDER_CHOICES,
  dayOfLocalDate,
  localDateOfDay,
  type AdminUserForm,
} from '../../../../utils/adminUserEdit';

export type PickerField = 'doctorSpecialty' | 'languages' | 'countries';

interface UserEditPageProps {
  form: AdminUserForm;
  email: string;
  onChange: (next: AdminUserForm) => void;
  onOpenPicker: (field: PickerField) => void;
  error: string | null;
}

function Chip({
  label,
  active,
  onPress,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      testID={testID}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.backgroundSecondary,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Text style={[typeStyles.label, { color: active ? colors.primaryForeground : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ListRow({
  label,
  values,
  hint,
  onPress,
  testID,
}: {
  label: string;
  values: readonly string[];
  hint?: string;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${values.length ? values.join(', ') : 'none'}`}
      testID={testID}
      style={[styles.listRow, { borderColor: colors.border, backgroundColor: colors.backgroundSecondary }]}
    >
      <View style={styles.listRowText}>
        <Text style={[typeStyles.label, { color: colors.textSecondary }]}>{label}</Text>
        <Text style={[typeStyles.body, { color: values.length ? colors.text : colors.textSecondary }]}>
          {values.length ? values.join(', ') : 'None'}
        </Text>
        {hint ? <Text style={[typeStyles.caption, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
      <ChevronRight size={18} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

export function UserEditPage({ form, email, onChange, onOpenPicker, error }: UserEditPageProps) {
  const colors = useThemeColors();
  const set = <K extends keyof AdminUserForm>(key: K, value: AdminUserForm[K]) => onChange({ ...form, [key]: value });
  const inputStyle = [
    typeStyles.body,
    styles.input,
    { backgroundColor: colors.backgroundSecondary, color: colors.text, borderColor: colors.border },
  ];
  const dob = localDateOfDay(form.dob ?? null);

  return (
    <View style={styles.page} testID="user-edit-page">
      <Text style={[typeStyles.label, styles.label, { color: colors.textSecondary }]}>First name *</Text>
      <TextInput
        style={inputStyle}
        value={form.firstName}
        onChangeText={(v) => set('firstName', v)}
        placeholder="First name"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="First name"
      />
      <Text style={[typeStyles.label, styles.label, { color: colors.textSecondary }]}>Last name *</Text>
      <TextInput
        style={inputStyle}
        value={form.lastName}
        onChangeText={(v) => set('lastName', v)}
        placeholder="Last name"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Last name"
      />
      <Text style={[typeStyles.label, styles.label, { color: colors.textSecondary }]}>Email</Text>
      <View style={[styles.readOnly, { borderColor: colors.border }]}>
        <Mail size={16} color={colors.textSecondary} />
        <Text style={[typeStyles.body, { color: colors.textSecondary }]} numberOfLines={1}>
          {email}
        </Text>
      </View>
      <Text style={[typeStyles.caption, styles.hint, { color: colors.textSecondary }]}>
        The email address can't be changed here.
      </Text>

      <Text style={[typeStyles.label, styles.label, { color: colors.textSecondary }]}>Account type</Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {STORED_ACCOUNT_TYPES.map((t) => (
          <Chip
            key={t}
            label={accountTypeWord(t)}
            active={form.accountType === t}
            onPress={() => set('accountType', t)}
            testID={`account-type-${accountTypeWord(t).toLowerCase()}`}
          />
        ))}
      </View>

      <View style={styles.spacer} />
      <ListRow
        label="Specialties"
        values={form.doctorSpecialty ?? []}
        hint={
          isClinician(form.accountType)
            ? `At least one, at most ${MAX_DOCTOR_SPECIALTIES}.`
            : `At most ${MAX_DOCTOR_SPECIALTIES}.`
        }
        onPress={() => onOpenPicker('doctorSpecialty')}
        testID="edit-specialties"
      />
      <ListRow
        label="Languages"
        values={(form.languages ?? []).map((name) => languageChipLabel(name, form.languageLevels?.[name]))}
        onPress={() => onOpenPicker('languages')}
        testID="edit-languages"
      />
      {(form.languages?.length ?? 0) > 0 ? (
        <View style={styles.levelRows}>
          <LanguageLevelRows
            languages={form.languages ?? []}
            levels={form.languageLevels}
            onChangeLevel={(language, level) =>
              set('languageLevels', withLanguageLevel(form.languageLevels, language, level))
            }
          />
        </View>
      ) : null}
      <ListRow
        label="Countries"
        values={form.countries ?? []}
        onPress={() => onOpenPicker('countries')}
        testID="edit-countries"
      />

      <Text style={[typeStyles.label, styles.label, { color: colors.textSecondary }]}>Gender</Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {ADMIN_GENDER_CHOICES.map((g) => (
          <Chip key={g} label={g} active={form.gender === g} onPress={() => set('gender', g)} testID={`gender-${g}`} />
        ))}
        <Chip label="Not set" active={!form.gender} onPress={() => set('gender', null)} testID="gender-none" />
      </View>

      <View style={styles.spacer} />
      <DatePickerField
        label="Date of birth"
        value={dob}
        onChange={(d) => set('dob', dayOfLocalDate(d))}
        maximumDate={new Date()}
        type="past"
      />
      {form.dob ? (
        <View style={styles.clearRow}>
          <Button variant="ghost" size="sm" onPress={() => set('dob', null)}>
            Clear the date of birth
          </Button>
        </View>
      ) : null}

      {error ? (
        <Text
          style={[typeStyles.label, styles.error, { color: colors.error }]}
          accessibilityRole="alert"
          testID="user-edit-error"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  label: {
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  levelRows: {
    marginBottom: spacing.sm,
  },
  hint: {
    marginTop: spacing.xs,
  },
  input: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  readOnly: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
  },
  spacer: {
    height: spacing.md,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  listRowText: {
    flex: 1,
    gap: 2,
  },
  clearRow: {
    alignItems: 'flex-start',
  },
  error: {
    marginTop: spacing.md,
  },
});

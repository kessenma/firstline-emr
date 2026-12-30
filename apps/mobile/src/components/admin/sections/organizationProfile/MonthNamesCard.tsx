// apps/mobile/src/components/admin/sections/organizationProfile/MonthNamesCard.tsx
//
// Organization Profile → "Month names in date fields" on the phone (admin parity M6c), as the
// web's MonthNamesCard.tsx: per form, which month names its date field shows first. The web's
// selects become rows that open a list of the choices (plan D13); each choice shows the names
// patients will see, and saves as soon as it is picked. On a demo the rows are shown and
// locked: a change would apply to every visitor.

import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, X } from 'lucide-react-native';
import {
  DATE_FORMS,
  DATE_FORM_TEXT,
  FORM_MONTH_NAME_CHOICES,
  type DateForm,
  type FormMonthNames,
} from '@firstline/shared/patient-utils';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { CardNote, RadioRows, SettingsCard } from '../../shared/SettingsParts';
import { MONTH_PART_LABEL, monthChoiceText, monthPartsFor } from '../../../../utils/admin/orgProfileAdmin';
import { useMonthNamesViewModel } from '../../../../viewModels/admin/useMonthNamesViewModel';

type Part = keyof FormMonthNames;

export function MonthNamesCard({ demo = false }: { demo?: boolean }) {
  const colors = useThemeColors();
  const vm = useMonthNamesViewModel();
  const [open, setOpen] = useState<{ form: DateForm; part: Part } | null>(null);
  const locked = demo || vm.saving;

  const choose = (form: DateForm, part: Part, value: string) => {
    setOpen(null);
    if (vm.settings[form][part] !== value) void vm.save({ [form]: { [part]: value } });
  };

  return (
    <SettingsCard
      title="Month names in date fields"
      caption="Date fields ask for the day, the month and the year. Pick which month names each form shows first. The month's number always stays next to its name. Whoever fills in the form can switch to the other names, or to numbers only, under the field. Stored dates don't change."
      testID="org-month-names"
    >
      {demo ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`${DEMO_BLOCKED_MESSAGE}: the settings are shown, not changed.`}
        </Text>
      ) : null}
      {vm.loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : vm.loadError ? (
        <View style={styles.gap}>
          <Text style={[styles.body, { color: colors.error }]} accessibilityRole="alert">
            {vm.loadError}
          </Text>
          <Button variant="outline" size="sm" onPress={() => void vm.reload()}>
            Try again
          </Button>
        </View>
      ) : (
        DATE_FORMS.map((form, i) => {
          const s = vm.settings[form];
          return (
            <View
              key={form}
              style={[styles.form, i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}
              testID={`month-names-${form}`}
            >
              <Text style={[styles.bodyStrong, { color: colors.text }]}>{DATE_FORM_TEXT[form].label}</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{DATE_FORM_TEXT[form].help}</Text>
              {monthPartsFor(form).map(part => {
                const rowLocked = locked || (part !== 'show' && s.show === 'numbers');
                const value = monthChoiceText(part, s[part], FORM_MONTH_NAME_CHOICES[part]);
                return (
                  <Pressable
                    key={part}
                    onPress={() => setOpen({ form, part })}
                    disabled={rowLocked}
                    accessibilityRole="button"
                    accessibilityLabel={`${DATE_FORM_TEXT[form].label}, ${MONTH_PART_LABEL[part]}: ${value}`}
                    accessibilityState={{ disabled: rowLocked }}
                    testID={`month-names-${form}-${part}`}
                    style={[styles.pickRow, { borderColor: colors.border }, rowLocked && styles.dim]}
                  >
                    <View style={styles.flex}>
                      <Text style={[styles.caption, { color: colors.textSecondary }]}>{MONTH_PART_LABEL[part]}</Text>
                      <Text style={[styles.body, { color: colors.text }]}>{value}</Text>
                    </View>
                    <ChevronRight size={18} color={colors.textSecondary} />
                  </Pressable>
                );
              })}
            </View>
          );
        })
      )}
      <CardNote note={vm.saving ? { kind: 'saved', text: 'Saving…' } : vm.notice} testID="month-names-note" />

      <ChoiceSheet
        open={open}
        settings={vm.settings}
        onClose={() => setOpen(null)}
        onChoose={choose}
      />
    </SettingsCard>
  );
}

function ChoiceSheet({
  open,
  settings,
  onClose,
  onChoose,
}: {
  open: { form: DateForm; part: Part } | null;
  settings: ReturnType<typeof useMonthNamesViewModel>['settings'];
  onClose: () => void;
  onChoose: (form: DateForm, part: Part, value: string) => void;
}) {
  return (
    <Modal visible={!!open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>{open ? <ChoiceBody {...open} settings={settings} onClose={onClose} onChoose={onChoose} /> : null}</SafeAreaProvider>
    </Modal>
  );
}

function ChoiceBody({
  form,
  part,
  settings,
  onClose,
  onChoose,
}: {
  form: DateForm;
  part: Part;
  settings: ReturnType<typeof useMonthNamesViewModel>['settings'];
  onClose: () => void;
  onChoose: (form: DateForm, part: Part, value: string) => void;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const sets = FORM_MONTH_NAME_CHOICES[part] as readonly string[];
  return (
    <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + spacing.base }]} testID="month-names-choices">
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {MONTH_PART_LABEL[part]}
          </Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{DATE_FORM_TEXT[form].label}</Text>
        </View>
        <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
          <X size={24} color={colors.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.choices}>
        <RadioRows
          choices={sets.map(set => ({
            value: set,
            label: monthChoiceText(part, set as never, FORM_MONTH_NAME_CHOICES[part] as never),
          }))}
          value={settings[form][part]}
          locked={false}
          onChoose={value => onChoose(form, part, value)}
          groupLabel={`${DATE_FORM_TEXT[form].label}: ${MONTH_PART_LABEL[part]}`}
          testIDPrefix={`month-choice-${form}-${part}`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  title: { ...typeStyles.sectionTitle },
  gap: { gap: spacing.sm },
  form: { gap: spacing.xs, paddingTop: spacing.sm },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginTop: spacing.xs,
  },
  dim: { opacity: 0.6 },
  flex: { flex: 1 },
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  choices: { paddingHorizontal: spacing.base },
});
